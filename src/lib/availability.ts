import type {
  BlockedDateRecord,
  BookingSlotRecord,
  BusinessHourRecord,
  BusinessSettingsRecord,
  StaffMemberRecord,
} from '../types';
import {
  diffDaysDateStr,
  formatMinutesTo12Hour,
  formatMinutesTo24Hour,
  getDayOfWeekFromDateStr,
  getNowInNY,
  parseTimeToMinutes,
} from './timezone';

export interface TimeWindow {
  start: number;
  end: number;
}

export interface AvailableTimeSlot {
  startMinute: number;
  endMinute: number; // Service duration end (displayed to customer)
  blockedEndMinute: number; // Includes buffer period
  startTime: string;
  endTime: string;
  label: string;
}

export type DateAvailabilityStatus =
  | 'available'
  | 'past'
  | 'beyond_horizon'
  | 'unconfigured'
  | 'closed'
  | 'blocked'
  | 'fully_booked';

function isSlotStillBlocking(slot: BookingSlotRecord, nowMs: number): boolean {
  if (slot.status === 'cancelled' || slot.status === 'rejected') return false;
  if (slot.status === 'pending' && slot.expiresAtMs !== null && slot.expiresAtMs < nowMs) {
    return false;
  }
  return true;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function isHoursConfigured(hours: BusinessHourRecord[]): boolean {
  return hours.some((h) => h.isConfigured);
}

export function getOperatingWindowsForDate(
  dateStr: string,
  hours: BusinessHourRecord[],
  blockedDates: BlockedDateRecord[]
): { windows: TimeWindow[]; closedReason?: string } {
  // Check full-day blocks or holidays first
  for (const block of blockedDates) {
    if (dateStr >= block.startDate && dateStr <= block.endDate) {
      if (block.type === 'single_date' || block.type === 'date_range' || block.type === 'holiday') {
        return {
          windows: [],
          closedReason: block.reason || (block.isHoliday ? 'Holiday closure' : 'Date unavailable'),
        };
      }
    }
  }

  // Check special_hours override for this exact date
  const special = blockedDates.find(
    (b) => b.type === 'special_hours' && dateStr >= b.startDate && dateStr <= b.endDate
  );
  if (special) {
    const sStart = parseTimeToMinutes(special.startTime);
    const sEnd = parseTimeToMinutes(special.endTime);
    if (sStart !== null && sEnd !== null && sEnd > sStart) {
      return { windows: [{ start: sStart, end: sEnd }] };
    }
    return { windows: [], closedReason: special.reason || 'Closed for special schedule' };
  }

  const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
  const dayRule = hours.find((h) => h.dayOfWeek === dayOfWeek);
  if (!dayRule || !dayRule.isConfigured || !dayRule.isOpen) {
    return { windows: [], closedReason: 'Closed' };
  }

  const openMin = parseTimeToMinutes(dayRule.openTime);
  const closeMin = parseTimeToMinutes(dayRule.closeTime);
  if (openMin === null || closeMin === null || closeMin <= openMin) {
    return { windows: [], closedReason: 'Hours not set' };
  }

  const windows: TimeWindow[] = [];
  const breakStart = parseTimeToMinutes(dayRule.breakStart);
  const breakEnd = parseTimeToMinutes(dayRule.breakEnd);

  if (
    breakStart !== null &&
    breakEnd !== null &&
    breakStart > openMin &&
    breakEnd < closeMin &&
    breakEnd > breakStart
  ) {
    windows.push({ start: openMin, end: breakStart });
    windows.push({ start: breakEnd, end: closeMin });
  } else {
    windows.push({ start: openMin, end: closeMin });
  }

  // Optional second working period
  const secondOpen = parseTimeToMinutes(dayRule.secondOpenTime);
  const secondClose = parseTimeToMinutes(dayRule.secondCloseTime);
  if (secondOpen !== null && secondClose !== null && secondClose > secondOpen) {
    windows.push({ start: secondOpen, end: secondClose });
  }

  return { windows };
}

export function getAvailableSlotsForDate(params: {
  dateStr: string;
  serviceDurationMinutes: number;
  serviceBufferMinutes: number;
  hours: BusinessHourRecord[];
  blockedDates: BlockedDateRecord[];
  existingSlots: BookingSlotRecord[];
  settings: BusinessSettingsRecord;
  staff?: StaffMemberRecord[];
  ignoreBookingId?: string;
}): AvailableTimeSlot[] {
  const {
    dateStr,
    serviceDurationMinutes,
    serviceBufferMinutes,
    hours,
    blockedDates,
    existingSlots,
    settings,
    staff = [],
    ignoreBookingId,
  } = params;

  if (!isHoursConfigured(hours)) return [];

  const nowNY = getNowInNY(new Date(), settings.timezone);
  const dayDiff = diffDaysDateStr(dateStr, nowNY.dateStr);
  if (dayDiff < 0 || dayDiff > settings.maxHorizonDays) return [];

  // Optional staff availability filter: if active staff exist, at least one must work this weekday
  const activeStaff = staff.filter((s) => s.isActive);
  if (activeStaff.length > 0) {
    const dow = getDayOfWeekFromDateStr(dateStr);
    const hasStaff = activeStaff.some((s) => s.workingDays.includes(dow));
    if (!hasStaff) return [];
  }

  const { windows } = getOperatingWindowsForDate(dateStr, hours, blockedDates);
  if (windows.length === 0) return [];

  // Collect time_slot blocks for this date
  const timeBlocks: TimeWindow[] = [];
  for (const block of blockedDates) {
    if (block.type === 'time_slot' && dateStr >= block.startDate && dateStr <= block.endDate) {
      const bStart = parseTimeToMinutes(block.startTime);
      const bEnd = parseTimeToMinutes(block.endTime);
      if (bStart !== null && bEnd !== null && bEnd > bStart) {
        timeBlocks.push({ start: bStart, end: bEnd });
      }
    }
  }

  // Collect active bookings for this date
  const busyWindows: TimeWindow[] = existingSlots
    .filter(
      (s) =>
        s.appointmentDate === dateStr &&
        s.bookingId !== ignoreBookingId &&
        isSlotStillBlocking(s, nowNY.timestampMs)
    )
    .map((s) => ({ start: s.startMinute, end: s.endMinute }));

  const interval = Math.max(15, settings.slotIntervalMinutes || 30);
  const buffer = Math.max(0, serviceBufferMinutes);
  const minNoticeMinutes = Math.max(0, settings.minNoticeHours || 0) * 60;
  const results: AvailableTimeSlot[] = [];

  for (const win of windows) {
    for (
      let cursor = win.start;
      cursor + serviceDurationMinutes <= win.end;
      cursor += interval
    ) {
      const serviceEnd = cursor + serviceDurationMinutes;
      const blockedEnd = Math.min(1440, serviceEnd + buffer);

      // Minimum advance notice check in America/New_York
      const minutesFromNow = dayDiff * 1440 + (cursor - nowNY.minutesSinceMidnight);
      if (minutesFromNow < minNoticeMinutes) {
        continue;
      }

      // Check blocked time windows
      if (timeBlocks.some((tb) => overlaps(cursor, serviceEnd, tb.start, tb.end))) {
        continue;
      }

      // Check existing appointments (respecting both this appointment's buffer and existing buffers)
      if (busyWindows.some((bw) => overlaps(cursor, blockedEnd, bw.start, bw.end))) {
        continue;
      }

      results.push({
        startMinute: cursor,
        endMinute: serviceEnd,
        blockedEndMinute: blockedEnd,
        startTime: formatMinutesTo24Hour(cursor),
        endTime: formatMinutesTo24Hour(serviceEnd),
        label: formatMinutesTo12Hour(cursor),
      });
    }
  }

  return results;
}

export function getDateAvailabilityStatus(params: {
  dateStr: string;
  serviceDurationMinutes: number;
  serviceBufferMinutes: number;
  hours: BusinessHourRecord[];
  blockedDates: BlockedDateRecord[];
  existingSlots: BookingSlotRecord[];
  settings: BusinessSettingsRecord;
  staff?: StaffMemberRecord[];
  ignoreBookingId?: string;
}): { status: DateAvailabilityStatus; slotCount: number; reason?: string } {
  const { dateStr, hours, blockedDates, settings } = params;

  if (!isHoursConfigured(hours)) {
    return { status: 'unconfigured', slotCount: 0, reason: 'Hours pending owner configuration' };
  }

  const nowNY = getNowInNY(new Date(), settings.timezone);
  const dayDiff = diffDaysDateStr(dateStr, nowNY.dateStr);
  if (dayDiff < 0) return { status: 'past', slotCount: 0, reason: 'Past date' };
  if (dayDiff > settings.maxHorizonDays) {
    return { status: 'beyond_horizon', slotCount: 0, reason: 'Outside booking window' };
  }

  // Check full-day block specifically to label as 'blocked'
  const fullBlock = blockedDates.find(
    (b) =>
      dateStr >= b.startDate &&
      dateStr <= b.endDate &&
      (b.type === 'single_date' || b.type === 'date_range' || b.type === 'holiday')
  );
  if (fullBlock) {
    return {
      status: 'blocked',
      slotCount: 0,
      reason: fullBlock.reason || (fullBlock.isHoliday ? 'Holiday' : 'Blocked'),
    };
  }

  const { windows, closedReason } = getOperatingWindowsForDate(dateStr, hours, blockedDates);
  if (windows.length === 0) {
    return { status: 'closed', slotCount: 0, reason: closedReason || 'Closed' };
  }

  const slots = getAvailableSlotsForDate(params);
  if (slots.length === 0) {
    return { status: 'fully_booked', slotCount: 0, reason: 'Fully booked' };
  }

  return { status: 'available', slotCount: slots.length };
}
