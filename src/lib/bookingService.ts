import {
  BUSINESS_TIMEZONE,
  formatCents,
  formatMinutesTo12Hour,
  formatMinutesTo24Hour,
  generateBookingRef,
  normalizeCustomerId,
} from './timezone';
import type {
  BlockedDateRecord,
  BookingRecord,
  BookingSlotRecord,
  BookingStatus,
  BusinessHourRecord,
  BusinessSettingsRecord,
  PaymentStatus,
  ServiceAddonRecord,
  ServiceRecord,
  VehicleCondition,
  VehicleType,
} from '../types';

export class SlotConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SlotConflictError';
  }
}

export interface EmailDispatchResult {
  sent: boolean;
  configured: boolean;
  status: 'sent' | 'skipped_unconfigured' | 'failed';
  message: string;
}

export interface SupabaseSyncResult {
  synced: boolean;
  configured: boolean;
  status: 'synced' | 'conflict' | 'skipped_unconfigured' | 'table_missing' | 'failed';
  bookingId?: string;
  bookingRef?: string;
  bookingStatus?: BookingStatus;
  inquiryId?: string;
  message: string;
}

export async function syncBookingToSupabase(booking: BookingRecord): Promise<{
  httpStatus: number;
  result: SupabaseSyncResult;
}> {
  try {
    const resp = await fetch('/api/supabase/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: booking.id,
        bookingRef: booking.bookingRef,
        status: booking.status,
        serviceId: booking.serviceId,
        serviceName: booking.serviceName,
        selectedAddons: booking.selectedAddons,
        addonTotalCents: booking.addonTotalCents,
        basePriceCents: booking.basePriceCents,
        totalPriceCents: booking.totalPriceCents,
        durationMinutes: booking.durationMinutes,
        bufferMinutes: booking.bufferMinutes,
        appointmentDate: booking.appointmentDate,
        startTime: booking.startTime,
        endTime: booking.endTime,
        timezone: booking.timezone,
        customerName: booking.customerName,
        customerEmail: booking.customerEmail,
        customerPhone: booking.customerPhone,
        vehicleType: booking.vehicleType,
        vehicleMake: booking.vehicleMake,
        vehicleModel: booking.vehicleModel,
        vehicleYear: booking.vehicleYear,
        vehicleColor: booking.vehicleColor || '',
        vehicleCondition: booking.vehicleCondition,
        vehicleNotes: booking.vehicleNotes,
        specialInstructions: booking.specialInstructions,
        referencePhotoUrl: booking.referencePhotoUrl,
        communicationConsent: booking.communicationConsent,
      }),
    });
    const result = (await resp.json().catch(() => ({}))) as SupabaseSyncResult;
    return {
      httpStatus: resp.status,
      result: {
        synced: Boolean(result.synced),
        configured: result.configured !== false,
        status: result.status || (resp.ok ? 'synced' : resp.status === 409 ? 'conflict' : 'failed'),
        bookingId: result.bookingId,
        bookingRef: result.bookingRef,
        bookingStatus: result.bookingStatus,
        message: result.message || 'Unable to save booking to Supabase.',
      },
    };
  } catch {
    return {
      httpStatus: 0,
      result: {
        synced: false,
        configured: false,
        status: 'failed',
        message: 'Unable to reach the booking server. Please check your connection and try again.',
      },
    };
  }
}

export async function syncContactInquiryToSupabase(params: {
  inquiryId?: string;
  name: string;
  email: string;
  phone: string;
  vehicleInfo: string;
  message: string;
}): Promise<SupabaseSyncResult> {
  try {
    const resp = await fetch('/api/supabase/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const result = (await resp.json().catch(() => ({}))) as SupabaseSyncResult;
    return {
      synced: resp.ok && Boolean(result.synced),
      configured: result.configured !== false,
      status: result.status || (resp.ok ? 'synced' : 'failed'),
      inquiryId: result.inquiryId,
      message: result.message || 'Unable to save inquiry to Supabase.',
    };
  } catch {
    return {
      synced: false,
      configured: false,
      status: 'failed',
      message: 'Unable to reach the inquiry endpoint.',
    };
  }
}

export async function dispatchEmailNotification(params: {
  template: string;
  to: string;
  data: Record<string, unknown>;
  logToFirestore?: boolean;
  bookingId?: string;
}): Promise<EmailDispatchResult> {
  try {
    const resp = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template: params.template,
        to: params.to,
        data: params.data,
      }),
    });
    const json = (await resp.json()) as EmailDispatchResult;
    return json;
  } catch {
    return {
      sent: false,
      configured: false,
      status: 'failed',
      message: 'Unable to reach notification service.',
    };
  }
}

export async function uploadImageFile(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/uploads', {
    method: 'POST',
    body: formData,
  });
  const payload = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !payload.url) {
    throw new Error(payload.error || 'Image upload failed.');
  }
  return payload.url;
}

export interface CreateBookingInput {
  service: ServiceRecord;
  addons: ServiceAddonRecord[];
  appointmentDate: string;
  startMinute: number;
  settings: BusinessSettingsRecord;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  vehicleType: VehicleType;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleColor?: string;
  vehicleCondition: VehicleCondition;
  vehicleNotes: string;
  specialInstructions: string;
  referencePhotoUrl: string;
  communicationConsent: boolean;
  hours?: BusinessHourRecord[];
  blockedDates?: BlockedDateRecord[];
  existingSlots?: BookingSlotRecord[];
}

export async function createBookingTransactional(
  input: CreateBookingInput
): Promise<{
  booking: BookingRecord;
  emailStatus: EmailDispatchResult;
  supabaseStatus: SupabaseSyncResult;
}> {
  const addonDuration = input.addons.reduce((sum, a) => sum + a.durationMinutes, 0);
  const addonTotalCents = input.addons.reduce((sum, a) => sum + a.priceCents, 0);
  const totalDuration = input.service.durationMinutes + addonDuration;
  const bufferMinutes = Math.max(0, input.service.bufferMinutes ?? input.settings.defaultBufferMinutes);
  const serviceEndMinute = Math.min(1440, input.startMinute + totalDuration);
  const blockedEndMinute = Math.min(1440, serviceEndMinute + bufferMinutes);

  // Server-side validation against authoritative server clock, hours, blocks, and existing slots
  if (input.hours && input.blockedDates && input.existingSlots) {
    const valResp = await fetch('/api/bookings/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appointmentDate: input.appointmentDate,
        startMinute: input.startMinute,
        durationMinutes: totalDuration,
        bufferMinutes,
        minNoticeHours: input.settings.minNoticeHours,
        maxHorizonDays: input.settings.maxHorizonDays,
        timezone: input.settings.timezone || BUSINESS_TIMEZONE,
        hours: input.hours,
        blockedDates: input.blockedDates,
        existingSlots: input.existingSlots,
      }),
    });
    const valJson = (await valResp.json().catch(() => ({}))) as { valid?: boolean; reason?: string };
    if (!valResp.ok || !valJson.valid) {
      throw new SlotConflictError(
        valJson.reason || 'Selected appointment slot is no longer available.'
      );
    }
  }

  const basePriceCents = input.service.startingPriceCents;
  const totalPriceCents =
    basePriceCents !== null ? basePriceCents + addonTotalCents : addonTotalCents > 0 ? addonTotalCents : null;

  const initialStatus: BookingStatus = input.settings.autoConfirmBookings ? 'confirmed' : 'pending';
  const expiresAtMs =
    initialStatus === 'pending' && input.settings.pendingHoldMinutes > 0
      ? Date.now() + input.settings.pendingHoldMinutes * 60 * 1000
      : null;

  const bookingRefCode = generateBookingRef(input.appointmentDate);
  const bookingId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const customerId = normalizeCustomerId(input.customerEmail);

  const draftBooking: BookingRecord = {
    id: bookingId,
    bookingRef: bookingRefCode,
    status: initialStatus,
    serviceId: input.service.id,
    serviceName: input.service.name.slice(0, 120),
    selectedAddons: input.addons.map((a) => a.name.slice(0, 80)).slice(0, 15),
    addonTotalCents,
    basePriceCents,
    totalPriceCents,
    paidAmountCents: 0,
    paymentStatus: 'unpaid' as PaymentStatus,
    durationMinutes: totalDuration,
    bufferMinutes,
    appointmentDate: input.appointmentDate,
    startTime: formatMinutesTo24Hour(input.startMinute),
    endTime: formatMinutesTo24Hour(serviceEndMinute),
    startMinute: input.startMinute,
    endMinute: blockedEndMinute,
    timezone: input.settings.timezone || BUSINESS_TIMEZONE,
    customerId,
    customerName: input.customerName.trim().slice(0, 120),
    customerEmail: input.customerEmail.trim().toLowerCase().slice(0, 200),
    customerPhone: input.customerPhone.trim().slice(0, 32),
    vehicleType: input.vehicleType,
    vehicleMake: input.vehicleMake.trim().slice(0, 60),
    vehicleModel: input.vehicleModel.trim().slice(0, 60),
    vehicleYear: input.vehicleYear.trim().slice(0, 10),
    vehicleColor: (input.vehicleColor || '').trim().slice(0, 40),
    vehicleCondition: input.vehicleCondition,
    vehicleNotes: input.vehicleNotes.trim().slice(0, 600),
    specialInstructions: input.specialInstructions.trim().slice(0, 1000),
    referencePhotoUrl: input.referencePhotoUrl.trim().slice(0, 1000),
    communicationConsent: input.communicationConsent,
    internalNotes: '',
    expiresAtMs,
  };

  // Authoritative persistence to Supabase public.bookings (with server-side + DB overlap checks)
  const { httpStatus, result: supabaseStatus } = await syncBookingToSupabase(draftBooking);

  if (httpStatus === 409 || supabaseStatus.status === 'conflict') {
    throw new SlotConflictError(
      supabaseStatus.message ||
        'This time slot was just reserved by another customer. Please choose another available time.'
    );
  }

  if (!supabaseStatus.synced) {
    throw new Error(
      supabaseStatus.message || 'Unable to save appointment to Supabase. Please try again or call us directly.'
    );
  }

  const createdBooking: BookingRecord = {
    ...draftBooking,
    id: supabaseStatus.bookingId || draftBooking.id,
    bookingRef: supabaseStatus.bookingRef || draftBooking.bookingRef,
    status: supabaseStatus.bookingStatus || draftBooking.status,
  };

  const vehicleSummary = `${createdBooking.vehicleYear} ${createdBooking.vehicleMake} ${createdBooking.vehicleModel} (${createdBooking.vehicleType})`;
  const emailData = {
    bookingRef: createdBooking.bookingRef,
    customerName: createdBooking.customerName,
    serviceName: createdBooking.serviceName,
    appointmentDate: createdBooking.appointmentDate,
    startTime: formatMinutesTo12Hour(createdBooking.startMinute),
    vehicleSummary,
    priceDisplay:
      createdBooking.totalPriceCents !== null
        ? formatCents(createdBooking.totalPriceCents)
        : 'Confirmed upon inspection',
    businessPhone: input.settings.phone,
  };

  const emailStatus = await dispatchEmailNotification({
    template: createdBooking.status === 'confirmed' ? 'booking_confirmed' : 'booking_received',
    to: createdBooking.customerEmail,
    data: emailData,
  });

  // Notify admin if configured (non-blocking)
  void dispatchEmailNotification({
    template: 'admin_new_booking',
    to: input.settings.email || '',
    data: emailData,
  });

  return { booking: createdBooking, emailStatus, supabaseStatus };
}
