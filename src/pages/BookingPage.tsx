import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Phone,
  Upload,
  X,
  AlertCircle,
  Info,
  Mail,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  getAvailableSlotsForDate,
  getDateAvailabilityStatus,
  type AvailableTimeSlot,
} from '../lib/availability';
import {
  createBookingTransactional,
  SlotConflictError,
  uploadImageFile,
  type EmailDispatchResult,
} from '../lib/bookingService';
import {
  formatCents,
  formatDuration,
  formatMinutesTo12Hour,
  formatReadableDate,
  getNowInNY,
} from '../lib/timezone';
import {
  STUDIO_MEDIA,
  VEHICLE_CONDITIONS,
  VEHICLE_TYPES,
  type BookingRecord,
  type ServiceAddonRecord,
  type ServiceRecord,
  type VehicleCondition,
  type VehicleType,
} from '../types';
import { SmartImage } from '../components/SmartImage';

const STEPS = [
  { id: 1, label: 'Service' },
  { id: 2, label: 'Vehicle' },
  { id: 3, label: 'Date' },
  { id: 4, label: 'Time' },
  { id: 5, label: 'Details' },
  { id: 6, label: 'Confirmed' },
];

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function BookingPage() {
  const [searchParams] = useSearchParams();
  const {
    effectiveServices,
    serviceAddons: allServiceAddons,
    effectiveHours,
    usingStarterServices,
    usingFallbackHours,
    blockedDates,
    bookingSlots,
    settings,
    staff,
    loading,
    error: storeError,
    retry,
  } = useStore();

  const bookableServices = useMemo(
    () => effectiveServices.filter((s) => s.isActive && s.isPublished && s.onlineBookingEnabled),
    [effectiveServices]
  );

  const [step, setStep] = useState(1);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  // Step 2: Vehicle
  const [vehicleType, setVehicleType] = useState<VehicleType>('Sedan');
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehicleCondition, setVehicleCondition] = useState<VehicleCondition>('Moderate');
  const [vehicleNotes, setVehicleNotes] = useState('');

  // Step 3 & 4: Date & Time
  const nowNY = useMemo(() => getNowInNY(new Date(), settings.timezone), [settings.timezone]);
  const [calYear, setCalYear] = useState(() => Number(nowNY.dateStr.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(nowNY.dateStr.slice(5, 7)) - 1); // 0..11
  const [autoAdvancedMonth, setAutoAdvancedMonth] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<AvailableTimeSlot | null>(null);

  // Step 5: Customer Info
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [referencePhotoUrl, setReferencePhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [communicationConsent, setCommunicationConsent] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [emailResult, setEmailResult] = useState<EmailDispatchResult | null>(null);

  // Pre-select service from query param
  useEffect(() => {
    const paramService = searchParams.get('service');
    if (paramService && bookableServices.some((s) => s.id === paramService)) {
      setSelectedServiceId(paramService);
    }
  }, [searchParams, bookableServices]);

  const selectedService: ServiceRecord | undefined = useMemo(
    () => bookableServices.find((s) => s.id === selectedServiceId),
    [bookableServices, selectedServiceId]
  );

  // Filter published Supabase add-ons for chosen service
  const serviceAddons = useMemo<ServiceAddonRecord[]>(() => {
    if (!selectedServiceId || selectedServiceId.startsWith('starter-')) return [];
    return allServiceAddons.filter(
      (a) => a.serviceId === selectedServiceId && a.isActive && a.isPublished
    );
  }, [allServiceAddons, selectedServiceId]);

  useEffect(() => {
    setSelectedAddonIds([]);
  }, [selectedServiceId]);

  const selectedAddons = useMemo(
    () => serviceAddons.filter((a) => selectedAddonIds.includes(a.id)),
    [serviceAddons, selectedAddonIds]
  );

  const totalDurationMinutes = useMemo(() => {
    if (!selectedService) return 60;
    return (
      selectedService.durationMinutes +
      selectedAddons.reduce((sum, a) => sum + a.durationMinutes, 0)
    );
  }, [selectedService, selectedAddons]);

  const effectiveBufferMinutes = selectedService?.bufferMinutes ?? settings.defaultBufferMinutes;

  const estimatedTotalCents = useMemo(() => {
    if (!selectedService) return null;
    const addonTotal = selectedAddons.reduce((sum, a) => sum + a.priceCents, 0);
    if (selectedService.startingPriceCents === null) {
      return addonTotal > 0 ? addonTotal : null;
    }
    return selectedService.startingPriceCents + addonTotal;
  }, [selectedService, selectedAddons]);

  // Calendar days for current month
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(calYear, calMonth, 1, 12, 0, 0));
    const startWeekday = firstDayOfMonth.getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0, 12, 0, 0)).getUTCDate();

    const cells: Array<{
      dateStr: string | null;
      dayNum?: number;
      status?: ReturnType<typeof getDateAvailabilityStatus>;
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(calMonth + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const dateStr = `${calYear}-${mm}-${dd}`;
      const status = getDateAvailabilityStatus({
        dateStr,
        serviceDurationMinutes: totalDurationMinutes,
        serviceBufferMinutes: effectiveBufferMinutes,
        hours: effectiveHours,
        blockedDates,
        existingSlots: bookingSlots,
        settings,
        staff,
      });
      cells.push({ dateStr, dayNum: day, status });
    }

    return cells;
  }, [
    calYear,
    calMonth,
    totalDurationMinutes,
    effectiveBufferMinutes,
    effectiveHours,
    blockedDates,
    bookingSlots,
    settings,
    staff,
  ]);

  // If the current month has no remaining bookable dates (e.g. last day of the month), auto-advance once to next month
  useEffect(() => {
    if (step !== 3 || autoAdvancedMonth || selectedDate) return;
    const hasOpenDay = calendarDays.some((c) => c.status?.status === 'available');
    if (!hasOpenDay) {
      setAutoAdvancedMonth(true);
      if (calMonth === 11) {
        setCalYear((y) => y + 1);
        setCalMonth(0);
      } else {
        setCalMonth((m) => m + 1);
      }
    }
  }, [step, autoAdvancedMonth, selectedDate, calendarDays, calMonth]);

  const availableSlotsForSelectedDate = useMemo(() => {
    if (!selectedDate || !selectedService) return [];
    return getAvailableSlotsForDate({
      dateStr: selectedDate,
      serviceDurationMinutes: totalDurationMinutes,
      serviceBufferMinutes: effectiveBufferMinutes,
      hours: effectiveHours,
      blockedDates,
      existingSlots: bookingSlots,
      settings,
      staff,
    });
  }, [
    selectedDate,
    selectedService,
    totalDurationMinutes,
    effectiveBufferMinutes,
    effectiveHours,
    blockedDates,
    bookingSlots,
    settings,
    staff,
  ]);

  // Clear chosen slot if live availability changed and it is no longer available
  useEffect(() => {
    if (
      selectedSlot &&
      !availableSlotsForSelectedDate.some((s) => s.startMinute === selectedSlot.startMinute)
    ) {
      setSelectedSlot(null);
    }
  }, [availableSlotsForSelectedDate, selectedSlot]);

  const monthHeading = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(calYear, calMonth, 1, 12, 0, 0)));

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setSelectedSlot(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingPhoto(true);
    try {
      const url = await uploadImageFile(file);
      setReferencePhotoUrl(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const validateAndAdvance = (nextStep: number) => {
    setErrorMsg(null);

    if (step === 1 && nextStep > 1) {
      if (!selectedService) {
        setErrorMsg('Please select a detailing service to continue.');
        return;
      }
      if (
        selectedService.eligibleVehicleTypes.length > 0 &&
        !selectedService.eligibleVehicleTypes.includes(vehicleType)
      ) {
        setVehicleType(selectedService.eligibleVehicleTypes[0]);
      }
    }

    if (step === 2 && nextStep > 2) {
      if (!vehicleYear.trim() || !/^\d{4}$/.test(vehicleYear.trim())) {
        setErrorMsg('Please enter a valid 4-digit vehicle year (e.g. 2022).');
        return;
      }
      if (vehicleMake.trim().length < 2) {
        setErrorMsg('Please enter your vehicle make (e.g. Ford, Chevrolet, BMW).');
        return;
      }
      if (vehicleModel.trim().length < 1) {
        setErrorMsg('Please enter your vehicle model.');
        return;
      }
    }

    if (step === 3 && nextStep > 3) {
      if (!selectedDate) {
        setErrorMsg('Please choose an available appointment date.');
        return;
      }
    }

    if (step === 4 && nextStep > 4) {
      if (!selectedSlot) {
        setErrorMsg('Please select an available time slot.');
        return;
      }
    }

    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedService || !selectedDate || !selectedSlot) {
      setErrorMsg('Missing service, date, or time selection.');
      return;
    }
    if (customerName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Please enter a valid phone number.');
      return;
    }
    if (!communicationConsent) {
      setErrorMsg('Please confirm consent for appointment-related updates.');
      return;
    }

    // Re-verify live slot validity before initiating transaction
    const currentSlots = getAvailableSlotsForDate({
      dateStr: selectedDate,
      serviceDurationMinutes: totalDurationMinutes,
      serviceBufferMinutes: effectiveBufferMinutes,
      hours: effectiveHours,
      blockedDates,
      existingSlots: bookingSlots,
      settings,
      staff,
    });

    if (!currentSlots.some((s) => s.startMinute === selectedSlot.startMinute)) {
      setSelectedSlot(null);
      setStep(4);
      setErrorMsg('That time slot is no longer available. Please pick another time.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createBookingTransactional({
        service: selectedService,
        addons: selectedAddons,
        appointmentDate: selectedDate,
        startMinute: selectedSlot.startMinute,
        settings,
        customerName,
        customerEmail,
        customerPhone,
        vehicleType,
        vehicleMake,
        vehicleModel,
        vehicleYear,
        vehicleColor,
        vehicleCondition,
        vehicleNotes,
        specialInstructions,
        referencePhotoUrl,
        communicationConsent,
        hours: effectiveHours,
        blockedDates,
        existingSlots: bookingSlots,
      });

      setConfirmedBooking(result.booking);
      setEmailResult(result.emailStatus);
      setStep(6);
      retry();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof SlotConflictError) {
        setSelectedSlot(null);
        setStep(4);
        retry();
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to complete booking right now. Please try again or call us directly.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const cleanPhoneHref = `tel:${settings.phone.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="bg-[#050505] text-white min-h-[85vh]">
      {/* Header + Progress Stepper */}
      <section className="bg-[#101114] border-b border-[#292C34] py-10 md:py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#176BFF]">Online Scheduling</p>
              <h1 className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white">
                Book Your Detailing Appointment
              </h1>
            </div>
            <a
              href={cleanPhoneHref}
              className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-white font-mono tabular-nums"
            >
              <Phone className="w-4 h-4 text-[#0755FF]" />
              Need help? {settings.phone}
            </a>
          </div>

          {/* 6-Step Progress Indicator */}
          <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2" aria-label="Booking progress">
            {STEPS.map((s) => {
              const isCompleted = step > s.id;
              const isActive = step === s.id;
              const canJumpBack = isCompleted && step < 6;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={!canJumpBack}
                    onClick={() => {
                      if (canJumpBack) {
                        setErrorMsg(null);
                        setStep(s.id);
                      }
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-[#0755FF]/15 border-[#0755FF] text-white'
                        : isCompleted
                          ? 'bg-[#17191E] border-[#292C34] text-white hover:border-[#0755FF]/60 cursor-pointer'
                          : 'bg-[#050505] border-[#292C34]/70 text-[#A1A1AA] cursor-default'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] shrink-0 ${
                        isActive
                          ? 'bg-[#0755FF] text-white'
                          : isCompleted
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#17191E] text-[#A1A1AA]'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3 h-3" /> : s.id}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Main Booking Content */}
      <section className="py-10 md:py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          {storeError && (
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-amber-950/40 border border-amber-500/40 rounded-xl text-sm text-amber-100">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
                <span>{storeError}</span>
              </div>
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-xs font-semibold text-white rounded-lg cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Connection
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-6 flex items-start gap-3 p-4 bg-red-950/50 border border-red-500/50 rounded-xl text-sm text-red-200">
              <AlertCircle className="w-5 h-5 shrink-0 text-red-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-8 bg-[#17191E] border border-[#292C34] rounded-2xl p-6 sm:p-8 space-y-4">
                <div className="h-7 w-72 bg-[#292C34] rounded animate-pulse" />
                <div className="h-4 w-96 max-w-full bg-[#292C34]/70 rounded animate-pulse" />
                <div className="space-y-4 pt-2">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="p-4 sm:p-5 bg-[#101114] border border-[#292C34] rounded-xl flex flex-col sm:flex-row gap-4 animate-pulse"
                    >
                      <div className="w-full sm:w-28 h-28 sm:h-24 rounded-lg bg-[#292C34]" />
                      <div className="flex-1 space-y-3">
                        <div className="flex justify-between gap-4">
                          <div className="h-5 w-48 bg-[#292C34] rounded" />
                          <div className="h-5 w-24 bg-[#292C34] rounded" />
                        </div>
                        <div className="h-4 w-full bg-[#292C34]/70 rounded" />
                        <div className="h-8 w-32 bg-[#292C34] rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-4 h-72 bg-[#101114] border border-[#292C34] rounded-2xl animate-pulse" />
            </div>
          ) : step === 6 && confirmedBooking ? (
            /* STEP 6: BOOKING CONFIRMATION SCREEN */
            <div className="max-w-3xl mx-auto bg-[#17191E] border border-[#292C34] rounded-2xl p-6 sm:p-10 space-y-8">
              <div className="text-center space-y-3 pb-6 border-b border-[#292C34]">
                <div className="w-14 h-14 rounded-full bg-[#0755FF]/15 border border-[#0755FF] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 text-[#176BFF]" />
                </div>
                <p className="font-mono text-xs tracking-wider uppercase text-[#176BFF]">
                  Reference: {confirmedBooking.bookingRef}
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase text-white">
                  {confirmedBooking.status === 'confirmed'
                    ? 'Appointment Confirmed'
                    : 'Booking Request Submitted'}
                </h2>
                <p className="text-sm text-[#A1A1AA] max-w-lg mx-auto">
                  {confirmedBooking.status === 'confirmed'
                    ? 'Your time slot is locked in. We look forward to detailing your vehicle.'
                    : 'Your time slot has been reserved while our team reviews your appointment details.'}
                </p>
              </div>

              {/* Booking Summary Grid */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-4 bg-[#101114] border border-[#292C34] rounded-lg">
                  <dt className="text-xs text-[#A1A1AA] mb-1">Customer</dt>
                  <dd className="font-semibold text-white">{confirmedBooking.customerName}</dd>
                  <dd className="text-xs text-[#A1A1AA] mt-0.5">{confirmedBooking.customerEmail}</dd>
                  <dd className="text-xs text-[#A1A1AA] font-mono">{confirmedBooking.customerPhone}</dd>
                </div>

                <div className="p-4 bg-[#101114] border border-[#292C34] rounded-lg">
                  <dt className="text-xs text-[#A1A1AA] mb-1">Appointment Date &amp; Time</dt>
                  <dd className="font-semibold text-white">
                    {formatReadableDate(confirmedBooking.appointmentDate)}
                  </dd>
                  <dd className="font-mono text-sm text-[#176BFF] mt-0.5 tabular-nums">
                    {formatMinutesTo12Hour(confirmedBooking.startMinute)} (Eastern Time)
                  </dd>
                  <dd className="text-xs text-[#A1A1AA] mt-0.5">
                    Est. Duration: {formatDuration(confirmedBooking.durationMinutes)}
                  </dd>
                </div>

                <div className="p-4 bg-[#101114] border border-[#292C34] rounded-lg">
                  <dt className="text-xs text-[#A1A1AA] mb-1">Selected Service</dt>
                  <dd className="font-semibold text-white">{confirmedBooking.serviceName}</dd>
                  {confirmedBooking.selectedAddons.length > 0 && (
                    <dd className="text-xs text-[#A1A1AA] mt-1">
                      Add-ons: {confirmedBooking.selectedAddons.join(', ')}
                    </dd>
                  )}
                  <dd className="font-mono text-sm text-white mt-1.5 tabular-nums">
                    {confirmedBooking.totalPriceCents !== null
                      ? `Est. ${formatCents(confirmedBooking.totalPriceCents)}`
                      : 'Final price confirmed on inspection'}
                  </dd>
                </div>

                <div className="p-4 bg-[#101114] border border-[#292C34] rounded-lg">
                  <dt className="text-xs text-[#A1A1AA] mb-1">Vehicle</dt>
                  <dd className="font-semibold text-white">
                    {confirmedBooking.vehicleYear} {confirmedBooking.vehicleMake}{' '}
                    {confirmedBooking.vehicleModel}
                    {confirmedBooking.vehicleColor ? ` (${confirmedBooking.vehicleColor})` : ''}
                  </dd>
                  <dd className="text-xs text-[#A1A1AA] mt-0.5">
                    {confirmedBooking.vehicleType} &middot; {confirmedBooking.vehicleCondition} Condition
                  </dd>
                </div>
              </dl>

              {/* Honest Email Notification Status */}
              {emailResult && (
                <div className="flex items-start gap-3 p-4 bg-[#101114] border border-[#292C34] rounded-lg text-xs text-[#A1A1AA]">
                  <Mail className="w-4 h-4 text-[#0755FF] shrink-0 mt-0.5" />
                  <div>
                    {emailResult.sent ? (
                      <span className="text-white">
                        A confirmation email has been sent to {confirmedBooking.customerEmail}.
                      </span>
                    ) : (
                      <span>
                        Your appointment is saved in our database with reference{' '}
                        <strong className="text-white font-mono">{confirmedBooking.bookingRef}</strong>.
                        Automated email delivery is currently offline; please save your reference number or call us with any questions.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Business Contact & Policy */}
              <div className="p-4 bg-[#101114] border border-[#292C34] rounded-lg text-xs text-[#A1A1AA] space-y-1.5">
                <p className="text-white font-semibold">Need to adjust your booking?</p>
                <p>{settings.cancellationPolicy}</p>
                <p className="pt-1">
                  {settings.businessName} &middot;{' '}
                  {settings.addressConfirmed ? settings.address : settings.cityState} &middot;{' '}
                  <a href={cleanPhoneHref} className="text-[#176BFF] font-mono hover:underline">
                    {settings.phone}
                  </a>
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                <a
                  href={cleanPhoneHref}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  <Phone className="w-4 h-4" />
                  Call {settings.phone}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedBooking(null);
                    setEmailResult(null);
                    setSelectedServiceId('');
                    setSelectedAddonIds([]);
                    setSelectedDate('');
                    setSelectedSlot(null);
                    setVehicleMake('');
                    setVehicleModel('');
                    setVehicleYear('');
                    setVehicleColor('');
                    setVehicleNotes('');
                    setSpecialInstructions('');
                    setReferencePhotoUrl('');
                    setCommunicationConsent(false);
                    setErrorMsg(null);
                    setStep(1);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Book Another Appointment
                </button>
                <Link
                  to="/"
                  className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  Return To Homepage
                </Link>
              </div>
            </div>
          ) : (
            /* ACTIVE MULTI-STEP BOOKING WORKSPACE (Steps 1-5) */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Step Panel */}
              <div className="lg:col-span-8 bg-[#17191E] border border-[#292C34] rounded-2xl p-6 sm:p-8">
                {/* STEP 1: SELECT SERVICE & ADD-ONS */}
                {step === 1 && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                        Step 1. Select Your Detailing Service
                      </h2>
                      <p className="text-sm text-[#A1A1AA] mt-1">
                        Choose a detailing package for your vehicle below, then continue to vehicle details.
                      </p>
                    </div>

                    {usingStarterServices && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#101114] border border-[#292C34] rounded-xl text-xs text-[#A1A1AA]">
                        <div className="flex items-start gap-2.5">
                          <Info className="w-4 h-4 text-[#176BFF] shrink-0 mt-0.5" />
                          <span>
                            Select any core detailing service below to request your appointment. Final pricing is confirmed upon vehicle inspection until custom package rates are published by the owner.
                          </span>
                        </div>
                        <Link
                          to="/admin"
                          className="inline-flex items-center gap-1.5 text-[#176BFF] hover:text-white font-medium whitespace-nowrap shrink-0"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          Owner Setup
                        </Link>
                      </div>
                    )}

                    {bookableServices.length === 0 ? (
                      <div className="p-8 bg-[#101114] border border-[#292C34] rounded-xl text-center space-y-4">
                        <h3 className="font-display text-xl font-bold uppercase text-white">
                          No Online-Bookable Services Active
                        </h3>
                        <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                          All published services currently have online booking paused. Enable online booking in the Admin Dashboard or call us directly to reserve your slot.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                          <a
                            href={cleanPhoneHref}
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            Call {settings.phone}
                          </a>
                          <Link
                            to="/admin"
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg"
                          >
                            <Settings className="w-3.5 h-3.5 text-[#0755FF]" />
                            Manage Services in Admin
                          </Link>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4">
                        {bookableServices.map((service) => {
                          const isSelected = service.id === selectedServiceId;
                          const selectThisService = () => {
                            setSelectedServiceId(service.id);
                            setSelectedDate('');
                            setSelectedSlot(null);
                            setAutoAdvancedMonth(false);
                            setErrorMsg(null);
                          };
                          return (
                            <div
                              key={service.id}
                              role="button"
                              tabIndex={0}
                              aria-pressed={isSelected}
                              onClick={selectThisService}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  selectThisService();
                                }
                              }}
                              className={`w-full text-left p-4 sm:p-5 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row gap-4 ${
                                isSelected
                                  ? 'bg-[#0755FF]/12 border-[#0755FF] ring-1 ring-[#0755FF]'
                                  : 'bg-[#101114] border-[#292C34] hover:border-[#0755FF]/60'
                              }`}
                            >
                              <div className="w-full sm:w-32 h-36 sm:h-28 rounded-lg overflow-hidden shrink-0 bg-[#050505]">
                                <SmartImage
                                  src={service.imageUrl || STUDIO_MEDIA.exteriorPaint}
                                  alt={service.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                                <div className="space-y-1.5">
                                  <div className="flex items-start justify-between gap-3">
                                    <div>
                                      <span className="text-xs font-medium text-[#176BFF]">{service.category}</span>
                                      <h3 className="font-display text-xl font-bold uppercase text-white">
                                        {service.name}
                                      </h3>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <div className="font-mono text-sm sm:text-base font-bold text-white tabular-nums">
                                        {service.startingPriceCents !== null
                                          ? formatCents(service.startingPriceCents)
                                          : service.priceNote || 'Price upon inspection'}
                                      </div>
                                      <div className="text-xs text-[#A1A1AA] font-mono tabular-nums inline-flex items-center gap-1 justify-end">
                                        <Clock className="w-3 h-3" />
                                        {formatDuration(service.durationMinutes)}
                                      </div>
                                    </div>
                                  </div>
                                  <p className="text-xs sm:text-sm text-[#A1A1AA] line-clamp-2">
                                    {service.shortDescription || service.description}
                                  </p>
                                </div>

                                <div className="flex items-center justify-between gap-3 pt-1">
                                  <span className="text-[11px] text-[#A1A1AA] truncate">
                                    {service.eligibleVehicleTypes.join(' · ')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      selectThisService();
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                                      isSelected
                                        ? 'bg-[#0755FF] text-white'
                                        : 'bg-[#17191E] border border-[#292C34] text-white hover:border-[#0755FF]'
                                    }`}
                                  >
                                    {isSelected ? (
                                      <>
                                        <Check className="w-3.5 h-3.5" />
                                        Selected
                                      </>
                                    ) : (
                                      'Select Service'
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Optional Add-ons for Selected Service */}
                    {selectedService && serviceAddons.length > 0 && (
                      <div className="pt-6 border-t border-[#292C34] space-y-3">
                        <h3 className="font-display text-lg font-semibold uppercase text-white">
                          Optional Add-Ons
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {serviceAddons.map((addon) => {
                            const checked = selectedAddonIds.includes(addon.id);
                            return (
                              <button
                                key={addon.id}
                                type="button"
                                onClick={() => toggleAddon(addon.id)}
                                className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                                  checked
                                    ? 'bg-[#0755FF]/15 border-[#0755FF]'
                                    : 'bg-[#101114] border-[#292C34] hover:border-[#3F4452]'
                                }`}
                              >
                                <div className="space-y-0.5">
                                  <div className="text-sm font-medium text-white">{addon.name}</div>
                                  {addon.description && (
                                    <div className="text-xs text-[#A1A1AA]">{addon.description}</div>
                                  )}
                                  {addon.durationMinutes > 0 && (
                                    <div className="text-[11px] font-mono text-[#A1A1AA]">
                                      +{addon.durationMinutes} min
                                    </div>
                                  )}
                                </div>
                                <span className="font-mono text-xs font-semibold text-white tabular-nums shrink-0">
                                  +{formatCents(addon.priceCents)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="pt-4 flex justify-end">
                      <button
                        type="button"
                        disabled={!selectedService}
                        onClick={() => validateAndAdvance(2)}
                        className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        Continue To Vehicle
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2: SELECT VEHICLE */}
                {step === 2 && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                        Step 2. Tell Us About Your Vehicle
                      </h2>
                      <p className="text-sm text-[#A1A1AA] mt-1">
                        Accurate vehicle size and condition help us prepare the right products and time.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#A1A1AA]">
                        Vehicle Type *
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {VEHICLE_TYPES.map((vt) => {
                          const isEligible =
                            !selectedService ||
                            selectedService.eligibleVehicleTypes.length === 0 ||
                            selectedService.eligibleVehicleTypes.includes(vt);
                          const isSelected = vehicleType === vt;
                          return (
                            <button
                              key={vt}
                              type="button"
                              disabled={!isEligible}
                              onClick={() => setVehicleType(vt)}
                              className={`px-3 py-3 rounded-lg border text-sm font-medium transition-colors ${
                                !isEligible
                                  ? 'bg-[#050505] border-[#292C34]/40 text-zinc-600 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-[#0755FF] border-[#0755FF] text-white cursor-pointer'
                                    : 'bg-[#101114] border-[#292C34] text-[#A1A1AA] hover:text-white cursor-pointer'
                              }`}
                            >
                              {vt}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <label htmlFor="bk-year" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Year *
                        </label>
                        <input
                          id="bk-year"
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={vehicleYear}
                          onChange={(e) => setVehicleYear(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="2023"
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="bk-make" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Make *
                        </label>
                        <input
                          id="bk-make"
                          type="text"
                          maxLength={60}
                          value={vehicleMake}
                          onChange={(e) => setVehicleMake(e.target.value)}
                          placeholder="Ford, Dodge, Toyota..."
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="bk-model" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Model *
                        </label>
                        <input
                          id="bk-model"
                          type="text"
                          maxLength={60}
                          value={vehicleModel}
                          onChange={(e) => setVehicleModel(e.target.value)}
                          placeholder="F-150, Challenger, RAV4..."
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="bk-color" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Color (Optional)
                        </label>
                        <input
                          id="bk-color"
                          type="text"
                          maxLength={40}
                          value={vehicleColor}
                          onChange={(e) => setVehicleColor(e.target.value)}
                          placeholder="Black, White, Blue..."
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#A1A1AA]">
                        Current Vehicle Condition *
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {VEHICLE_CONDITIONS.map((cond) => (
                          <button
                            key={cond}
                            type="button"
                            onClick={() => setVehicleCondition(cond)}
                            className={`px-3 py-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                              vehicleCondition === cond
                                ? 'bg-[#0755FF] border-[#0755FF] text-white'
                                : 'bg-[#101114] border-[#292C34] text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            {cond}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="bk-vnotes" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                        Additional Vehicle Details (Optional)
                      </label>
                      <textarea
                        id="bk-vnotes"
                        rows={3}
                        maxLength={600}
                        value={vehicleNotes}
                        onChange={(e) => setVehicleNotes(e.target.value)}
                        placeholder="Mention pet hair, heavy stains, exterior mud, chrome trim, RV length, or mobile detailing address..."
                        className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white resize-y"
                      />
                    </div>

                    <div className="pt-4 flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => validateAndAdvance(1)}
                        className="inline-flex items-center gap-2 px-5 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => validateAndAdvance(3)}
                        className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        Choose Date
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: SELECT DATE */}
                {step === 3 && (
                  <div className="space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                          Step 3. Select Appointment Date
                        </h2>
                        <p className="text-sm text-[#A1A1AA] mt-1">
                          All dates reflect live availability in Eastern Time (America/New_York).
                        </p>
                      </div>
                    </div>

                    {usingFallbackHours && (
                      <div className="flex items-start gap-2.5 p-3.5 bg-[#101114] border border-[#292C34] rounded-xl text-xs text-[#A1A1AA]">
                        <Info className="w-4 h-4 text-[#176BFF] shrink-0 mt-0.5" />
                        <span>
                          Showing standard Mon–Sat 8:00 AM – 5:00 PM scheduling availability. Exact appointment confirmation will be verified by our team.
                        </span>
                      </div>
                    )}

                    <div className="bg-[#101114] border border-[#292C34] rounded-xl p-4 sm:p-6 space-y-5">
                      {/* Month Navigation */}
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={handlePrevMonth}
                          aria-label="Previous month"
                          className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#292C34] hover:border-[#0755FF] text-white transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <h3 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                          {monthHeading}
                        </h3>
                        <button
                          type="button"
                          onClick={handleNextMonth}
                          aria-label="Next month"
                          className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#292C34] hover:border-[#0755FF] text-white transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>

                      {/* Weekday Headers */}
                      <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-[#A1A1AA]">
                        {WEEKDAY_LABELS.map((d) => (
                          <div key={d} className="py-1.5">
                            {d}
                          </div>
                        ))}
                      </div>

                      {/* Day Cells */}
                      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                        {calendarDays.map((cell, idx) => {
                          if (!cell.dateStr || !cell.status) {
                            return <div key={`empty-${idx}`} className="h-14 sm:h-16" />;
                          }
                          const isAvailable = cell.status.status === 'available';
                          const isSelected = selectedDate === cell.dateStr;
                          const isBlocked = cell.status.status === 'blocked';
                          const isFull = cell.status.status === 'fully_booked';

                          return (
                            <button
                              key={cell.dateStr}
                              type="button"
                              disabled={!isAvailable}
                              title={cell.status.reason || `${cell.status.slotCount} slots open`}
                              onClick={() => {
                                setSelectedDate(cell.dateStr!);
                                setSelectedSlot(null);
                                setErrorMsg(null);
                              }}
                              className={`h-14 sm:h-16 rounded-lg border flex flex-col items-center justify-center transition-colors tabular-nums ${
                                isSelected
                                  ? 'bg-[#0755FF] border-[#0755FF] text-white cursor-pointer'
                                  : isAvailable
                                    ? 'bg-[#17191E] border-[#292C34] hover:border-[#0755FF] text-white cursor-pointer'
                                    : isBlocked
                                      ? 'bg-red-950/20 border-[#292C34]/50 text-zinc-600 cursor-not-allowed line-through'
                                      : 'bg-[#050505] border-transparent text-zinc-700 cursor-not-allowed'
                              }`}
                            >
                              <span className="font-mono text-sm font-semibold">
                                {cell.dayNum}
                              </span>
                              <span className="text-[10px] leading-tight mt-0.5">
                                {isAvailable
                                  ? `${cell.status.slotCount} open`
                                  : isFull
                                    ? 'Full'
                                    : isBlocked
                                      ? 'Blocked'
                                      : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Legend */}
                      <div className="pt-3 border-t border-[#292C34] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#A1A1AA]">
                        <span>Available dates show open slot count</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Min notice: {settings.minNoticeHours} hrs</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Horizon: {settings.maxHorizonDays} days</span>
                      </div>
                    </div>

                    <div className="pt-4 flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => validateAndAdvance(2)}
                        className="inline-flex items-center gap-2 px-5 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={!selectedDate}
                        onClick={() => validateAndAdvance(4)}
                        className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-40 text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        Select Time Slot
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 4: SELECT TIME SLOT */}
                {step === 4 && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                        Step 4. Select Start Time
                      </h2>
                      <p className="text-sm text-[#A1A1AA] mt-1">
                        Showing open slots for{' '}
                        <span className="text-white font-medium">
                          {selectedDate ? formatReadableDate(selectedDate) : ''}
                        </span>{' '}
                        ({formatDuration(totalDurationMinutes)} estimated duration, Eastern Time).
                      </p>
                    </div>

                    {availableSlotsForSelectedDate.length === 0 ? (
                      <div className="p-6 bg-[#101114] border border-[#292C34] rounded-xl space-y-3 text-center">
                        <p className="text-sm text-white font-medium">
                          No open time slots remain for this date.
                        </p>
                        <p className="text-xs text-[#A1A1AA]">
                          Please return to the calendar and choose another available day.
                        </p>
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0755FF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Choose Another Date
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {availableSlotsForSelectedDate.map((slot) => {
                          const isSelected = selectedSlot?.startMinute === slot.startMinute;
                          return (
                            <button
                              key={slot.startMinute}
                              type="button"
                              onClick={() => {
                                setSelectedSlot(slot);
                                setErrorMsg(null);
                              }}
                              className={`px-3 py-3.5 rounded-lg border text-center transition-colors cursor-pointer font-mono tabular-nums ${
                                isSelected
                                  ? 'bg-[#0755FF] border-[#0755FF] text-white'
                                  : 'bg-[#101114] border-[#292C34] hover:border-[#0755FF] text-white'
                              }`}
                            >
                              <div className="text-sm font-semibold">{slot.label}</div>
                              <div
                                className={`text-[11px] mt-0.5 ${
                                  isSelected ? 'text-white/80' : 'text-[#A1A1AA]'
                                }`}
                              >
                                Ends {formatMinutesTo12Hour(slot.endMinute)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-4 flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => validateAndAdvance(3)}
                        className="inline-flex items-center gap-2 px-5 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={!selectedSlot}
                        onClick={() => validateAndAdvance(5)}
                        className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-40 text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        Your Details
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 5: CUSTOMER INFORMATION & CONFIRM */}
                {step === 5 && (
                  <form onSubmit={handleSubmitBooking} className="space-y-6" noValidate>
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                        Step 5. Customer Information
                      </h2>
                      <p className="text-sm text-[#A1A1AA] mt-1">
                        Enter your contact details to reserve this appointment slot.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label htmlFor="bk-name" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Full Name *
                        </label>
                        <input
                          id="bk-name"
                          type="text"
                          required
                          maxLength={120}
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="First and last name"
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                        />
                      </div>

                      <div>
                        <label htmlFor="bk-email" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Email Address *
                        </label>
                        <input
                          id="bk-email"
                          type="email"
                          required
                          maxLength={200}
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                        />
                      </div>

                      <div>
                        <label htmlFor="bk-phone" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                          Phone Number *
                        </label>
                        <input
                          id="bk-phone"
                          type="tel"
                          required
                          maxLength={32}
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="(814) 555-0199"
                          className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="bk-instructions" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                        Special Instructions / Mobile Detailing Address (Optional)
                      </label>
                      <textarea
                        id="bk-instructions"
                        rows={3}
                        maxLength={1000}
                        value={specialInstructions}
                        onChange={(e) => setSpecialInstructions(e.target.value)}
                        placeholder="Share any priority areas, stains, drop-off timing notes, or mobile service location..."
                        className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white resize-y"
                      />
                    </div>

                    {/* Optional Reference Photo Upload */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#A1A1AA]">
                        Optional Vehicle Reference Photo (JPEG, PNG, WebP — max 5MB)
                      </label>
                      {referencePhotoUrl ? (
                        <div className="flex items-center gap-4 p-3 bg-[#101114] border border-[#292C34] rounded-lg">
                          <SmartImage
                            src={referencePhotoUrl}
                            alt="Uploaded vehicle reference"
                            className="w-20 h-16 object-cover rounded"
                          />
                          <div className="flex-1 text-xs text-white">Reference photo attached</div>
                          <button
                            type="button"
                            onClick={() => setReferencePhotoUrl('')}
                            className="p-2 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                            aria-label="Remove photo"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2.5 px-4 py-4 bg-[#101114] border border-dashed border-[#292C34] hover:border-[#0755FF] rounded-lg text-sm text-[#A1A1AA] hover:text-white transition-colors cursor-pointer">
                          <Upload className="w-4 h-4 text-[#0755FF]" />
                          <span>{uploadingPhoto ? 'Uploading photo...' : 'Upload vehicle photo (optional)'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handlePhotoUpload}
                            disabled={uploadingPhoto}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>

                    {/* Consent Checkbox */}
                    <label className="flex items-start gap-3 p-4 bg-[#101114] border border-[#292C34] rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={communicationConsent}
                        onChange={(e) => setCommunicationConsent(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-[#0755FF]"
                      />
                      <span className="text-xs text-[#A1A1AA] leading-relaxed">
                        I consent to receive appointment confirmation, status updates, and scheduling reminders from {settings.businessName} via email or phone.
                      </span>
                    </label>

                    <div className="pt-4 flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => validateAndAdvance(4)}
                        className="inline-flex items-center gap-2 px-5 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={submitting || uploadingPhoto}
                        className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-50 text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        {submitting ? 'Reserving Slot...' : 'Confirm & Reserve Appointment'}
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Right Sticky Booking Summary */}
              <aside className="lg:col-span-4 bg-[#101114] border border-[#292C34] rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
                <h3 className="font-display text-xl font-bold uppercase tracking-wide text-white pb-3 border-b border-[#292C34]">
                  Appointment Summary
                </h3>

                <div className="space-y-4 text-sm">
                  <div>
                    <div className="text-xs text-[#A1A1AA]">Service</div>
                    <div className="font-semibold text-white mt-0.5">
                      {selectedService ? selectedService.name : 'Not yet selected'}
                    </div>
                    {selectedAddons.length > 0 && (
                      <ul className="mt-1.5 space-y-1 text-xs text-[#A1A1AA]">
                        {selectedAddons.map((a) => (
                          <li key={a.id} className="flex justify-between gap-2">
                            <span>+ {a.name}</span>
                            <span className="font-mono tabular-nums">{formatCents(a.priceCents)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {vehicleMake && (
                    <div className="pt-3 border-t border-[#292C34]">
                      <div className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                        <Car className="w-3.5 h-3.5 text-[#0755FF]" />
                        Vehicle
                      </div>
                      <div className="font-medium text-white mt-0.5">
                        {vehicleYear} {vehicleMake} {vehicleModel}
                        {vehicleColor ? ` (${vehicleColor})` : ''}
                      </div>
                      <div className="text-xs text-[#A1A1AA]">
                        {vehicleType} &middot; {vehicleCondition}
                      </div>
                    </div>
                  )}

                  {selectedDate && (
                    <div className="pt-3 border-t border-[#292C34]">
                      <div className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#0755FF]" />
                        Date &amp; Time
                      </div>
                      <div className="font-medium text-white mt-0.5">
                        {formatReadableDate(selectedDate)}
                      </div>
                      {selectedSlot && (
                        <div className="font-mono text-xs text-[#176BFF] mt-0.5 tabular-nums">
                          {selectedSlot.label} – {formatMinutesTo12Hour(selectedSlot.endMinute)} ET
                        </div>
                      )}
                    </div>
                  )}

                  {selectedService && (
                    <div className="pt-4 border-t border-[#292C34] space-y-2">
                      <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          Estimated Duration
                        </span>
                        <span className="font-mono text-white tabular-nums">
                          {formatDuration(totalDurationMinutes)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm pt-1">
                        <span className="text-[#A1A1AA]">Estimated Total</span>
                        <span className="font-mono text-base font-bold text-white tabular-nums text-right">
                          {estimatedTotalCents !== null
                            ? formatCents(estimatedTotalCents)
                            : 'Price upon inspection'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#292C34] text-xs text-[#A1A1AA] leading-relaxed">
                  {settings.cancellationPolicy}
                </div>
              </aside>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
