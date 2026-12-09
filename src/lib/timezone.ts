export const BUSINESS_TIMEZONE = 'America/New_York';

export interface NYDateTimeNow {
  dateStr: string; // YYYY-MM-DD
  minutesSinceMidnight: number;
  dayOfWeek: number; // 0..6
  timestampMs: number;
}

export function getNowInNY(nowDate = new Date(), timeZone = BUSINESS_TIMEZONE): NYDateTimeNow {
  let resolvedZone = BUSINESS_TIMEZONE;
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
    resolvedZone = timeZone;
  } catch {
    resolvedZone = BUSINESS_TIMEZONE;
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: resolvedZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });

  const parts = formatter.formatToParts(nowDate);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';

  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = parseInt(get('hour'), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(get('minute'), 10);
  const weekdayStr = get('weekday');

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    dateStr: `${year}-${month}-${day}`,
    minutesSinceMidnight: hour * 60 + minute,
    dayOfWeek: weekdayMap[weekdayStr] ?? 0,
    timestampMs: nowDate.getTime(),
  };
}

export function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const [h, m] = timeStr.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatMinutesTo24Hour(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatMinutesTo12Hour(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(totalMinutes)));
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatTimeStr12Hour(timeStr: string): string {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return '';
  return formatMinutesTo12Hour(mins);
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffDaysDateStr(dateA: string, dateB: string): number {
  const [yA, mA, dA] = dateA.split('-').map(Number);
  const [yB, mB, dB] = dateB.split('-').map(Number);
  const tA = Date.UTC(yA, mA - 1, dA, 12, 0, 0);
  const tB = Date.UTC(yB, mB - 1, dB, 12, 0, 0);
  return Math.round((tA - tB) / 86400000);
}

export function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dt);
}

export function formatCents(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'Price upon inspection';
  const dollars = cents / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: dollars % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} hr${h > 1 ? 's' : ''}` : `${h} hr ${m} min`;
}

export function generateBookingRef(dateStr: string): string {
  const compact = dateStr.replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `DDC-${compact}-${suffix}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100) || 'service';
}

export function normalizeCustomerId(email: string): string {
  const cleaned = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .slice(0, 80);
  return `cust_${cleaned || 'guest'}`;
}

export function getBucketMinutes(startMinute: number, endMinute: number): number[] {
  const startBucket = Math.floor(startMinute / 15) * 15;
  const endBucket = Math.ceil(endMinute / 15) * 15;
  const buckets: number[] = [];
  for (let b = startBucket; b < endBucket; b += 15) {
    if (b >= 0 && b <= 1425) {
      buckets.push(b);
    }
  }
  return buckets;
}
