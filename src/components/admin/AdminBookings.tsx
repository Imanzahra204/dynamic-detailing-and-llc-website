import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Calendar as CalendarIcon,
  Table as TableIcon,
  Check,
  X,
  Clock,
  ChevronLeft,
  ChevronRight,
  Mail,
  DollarSign,
  CalendarClock,
  AlertCircle,
} from 'lucide-react';
import {
  BOOKING_STATUSES,
  type BlockedDateRecord,
  type BookingRecord,
  type BookingSlotRecord,
  type BookingStatus,
  type BusinessHourRecord,
  type BusinessSettingsRecord,
  type PaymentStatus,
  type ServiceRecord,
  type StaffMemberRecord,
} from '../../types';
import {
  formatCents,
  formatDuration,
  formatMinutesTo12Hour,
  formatMinutesTo24Hour,
  formatReadableDate,
  getNowInNY,
} from '../../lib/timezone';
import { getAvailableSlotsForDate, getDateAvailabilityStatus } from '../../lib/availability';
import { dispatchEmailNotification } from '../../lib/bookingService';
import { adminApi } from '../../lib/adminApi';
import { SmartImage } from '../SmartImage';

interface AdminBookingsProps {
  bookings: BookingRecord[];
  bookingSlots: BookingSlotRecord[];
  services: ServiceRecord[];
  hours: BusinessHourRecord[];
  usingFallbackHours?: boolean;
  blockedDates: BlockedDateRecord[];
  settings: BusinessSettingsRecord;
  staff?: StaffMemberRecord[];
  initialViewMode?: 'table' | 'calendar';
  onRefresh: () => Promise<void>;
}

export function AdminBookings({
  bookings,
  bookingSlots,
  services,
  hours,
  usingFallbackHours = false,
  blockedDates,
  settings,
  staff = [],
  initialViewMode = 'table',
  onRefresh,
}: AdminBookingsProps) {
  const [viewMode, setViewMode] = useState<'table' | 'calendar'>(initialViewMode);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');

  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(null);
  const [internalNotesDraft, setInternalNotesDraft] = useState('');
  const [paidDollarsDraft, setPaidDollarsDraft] = useState('');
  const [paymentStatusDraft, setPaymentStatusDraft] = useState<PaymentStatus>('unpaid');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleMinute, setRescheduleMinute] = useState<number | null>(null);
  const [showReschedule, setShowReschedule] = useState(false);

  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const nowNY = useMemo(() => getNowInNY(), []);
  const [calYear, setCalYear] = useState(() => Number(nowNY.dateStr.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(nowNY.dateStr.slice(5, 7)) - 1);

  const openDetails = (booking: BookingRecord) => {
    setSelectedBooking(booking);
    setInternalNotesDraft(booking.internalNotes || '');
    setPaidDollarsDraft(((booking.paidAmountCents || 0) / 100).toFixed(2));
    setPaymentStatusDraft(booking.paymentStatus || 'unpaid');
    setRescheduleDate(booking.appointmentDate);
    setRescheduleMinute(null);
    setShowReschedule(false);
    setFeedback(null);
  };

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings
      .filter((b) => {
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        if (serviceFilter !== 'all' && b.serviceId !== serviceFilter) return false;
        if (dateFilter && b.appointmentDate !== dateFilter) return false;
        if (q) {
          const hay = `${b.bookingRef} ${b.customerName} ${b.customerEmail} ${b.customerPhone} ${b.serviceName} ${b.vehicleMake} ${b.vehicleModel} ${b.vehicleYear}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.appointmentDate !== b.appointmentDate
          ? b.appointmentDate.localeCompare(a.appointmentDate)
          : b.startMinute - a.startMinute
      );
  }, [bookings, searchQuery, statusFilter, serviceFilter, dateFilter]);

  const rescheduleExistingSlots = useMemo<BookingSlotRecord[]>(() => {
    if (bookings.length > 0) {
      return bookings.map((b) => ({
        id: b.id,
        bookingId: b.id,
        appointmentDate: String(b.appointmentDate || '').slice(0, 10),
        startMinute: b.startMinute,
        endMinute: Math.min(
          1440,
          Math.max(b.endMinute, b.startMinute + Math.max(15, b.durationMinutes) + Math.max(0, b.bufferMinutes))
        ),
        status: b.status,
        expiresAtMs: b.expiresAtMs,
      }));
    }
    return bookingSlots;
  }, [bookings, bookingSlots]);

  const rescheduleSettings = useMemo(
    () => ({ ...settings, minNoticeHours: 0 }),
    [settings]
  );

  const rescheduleDateStatus = useMemo(() => {
    if (!selectedBooking || !rescheduleDate) return null;
    return getDateAvailabilityStatus({
      dateStr: rescheduleDate,
      serviceDurationMinutes: Math.max(15, selectedBooking.durationMinutes || 60),
      serviceBufferMinutes: Math.max(0, selectedBooking.bufferMinutes || 0),
      hours,
      blockedDates,
      existingSlots: rescheduleExistingSlots,
      settings: rescheduleSettings,
      staff,
      ignoreBookingId: selectedBooking.id,
    });
  }, [selectedBooking, rescheduleDate, hours, blockedDates, rescheduleExistingSlots, rescheduleSettings, staff]);

  const rescheduleSlots = useMemo(() => {
    if (!selectedBooking || !rescheduleDate) return [];
    return getAvailableSlotsForDate({
      dateStr: rescheduleDate,
      serviceDurationMinutes: Math.max(15, selectedBooking.durationMinutes || 60),
      serviceBufferMinutes: Math.max(0, selectedBooking.bufferMinutes || 0),
      hours,
      blockedDates,
      existingSlots: rescheduleExistingSlots,
      settings: rescheduleSettings,
      staff,
      ignoreBookingId: selectedBooking.id,
    });
  }, [selectedBooking, rescheduleDate, hours, blockedDates, rescheduleExistingSlots, rescheduleSettings, staff]);

  const handleStatusChange = async (booking: BookingRecord, nextStatus: BookingStatus) => {
    setActionLoading(true);
    setFeedback(null);
    try {
      await adminApi.updateBooking(booking.id, { status: nextStatus });

      const templateMap: Partial<Record<BookingStatus, string>> = {
        confirmed: 'booking_confirmed',
        rejected: 'booking_rejected',
        cancelled: 'booking_cancelled',
      };
      const template = templateMap[nextStatus];
      let emailNote = '';
      if (template) {
        const emailRes = await dispatchEmailNotification({
          template,
          to: booking.customerEmail,
          logToFirestore: false,
          bookingId: booking.id,
          data: {
            bookingRef: booking.bookingRef,
            customerName: booking.customerName,
            serviceName: booking.serviceName,
            appointmentDate: booking.appointmentDate,
            startTime: formatMinutesTo12Hour(booking.startMinute),
            vehicleSummary: `${booking.vehicleYear} ${booking.vehicleMake} ${booking.vehicleModel}`,
            priceDisplay:
              booking.totalPriceCents !== null
                ? formatCents(booking.totalPriceCents)
                : 'Confirmed upon inspection',
            businessPhone: settings.phone,
          },
        });
        void adminApi
          .logNotification({
            bookingId: booking.id,
            recipientEmail: booking.customerEmail,
            template,
            status: emailRes.status,
            detail: emailRes.message,
          })
          .catch(() => {});
        emailNote = emailRes.sent
          ? ' Customer email sent.'
          : ' (Email provider not configured; status updated in database.)';
      }

      setSelectedBooking((prev) => (prev && prev.id === booking.id ? { ...prev, status: nextStatus } : prev));
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: `Appointment ${booking.bookingRef} updated to ${nextStatus.replace('_', ' ')}.${emailNote}`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update booking status.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveNotesAndPayment = async () => {
    if (!selectedBooking) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      const parsedDollars = Math.max(0, Number.parseFloat(paidDollarsDraft || '0') || 0);
      const paidAmountCents = Math.round(parsedDollars * 100);
      await adminApi.updateBooking(selectedBooking.id, {
        paidAmountCents,
        paymentStatus: paymentStatusDraft,
        internalNotes: internalNotesDraft,
      });
      setSelectedBooking({
        ...selectedBooking,
        paidAmountCents,
        paymentStatus: paymentStatusDraft,
        internalNotes: internalNotesDraft,
      });
      await onRefresh();
      setFeedback({ type: 'ok', text: 'Payment record and internal notes saved.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save changes.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!selectedBooking || !rescheduleDate || rescheduleMinute === null) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      const newEndMinute = rescheduleMinute + selectedBooking.durationMinutes;
      await adminApi.updateBooking(selectedBooking.id, {
        appointmentDate: rescheduleDate,
        startTime: formatMinutesTo24Hour(rescheduleMinute),
        endTime: formatMinutesTo24Hour(newEndMinute),
      });
      const emailRes = await dispatchEmailNotification({
        template: 'booking_rescheduled',
        to: selectedBooking.customerEmail,
        logToFirestore: false,
        bookingId: selectedBooking.id,
        data: {
          bookingRef: selectedBooking.bookingRef,
          customerName: selectedBooking.customerName,
          serviceName: selectedBooking.serviceName,
          appointmentDate: rescheduleDate,
          startTime: formatMinutesTo12Hour(rescheduleMinute),
          vehicleSummary: `${selectedBooking.vehicleYear} ${selectedBooking.vehicleMake} ${selectedBooking.vehicleModel}`,
          priceDisplay:
            selectedBooking.totalPriceCents !== null
              ? formatCents(selectedBooking.totalPriceCents)
              : 'Confirmed upon inspection',
          businessPhone: settings.phone,
        },
      });
      void adminApi
        .logNotification({
          bookingId: selectedBooking.id,
          recipientEmail: selectedBooking.customerEmail,
          template: 'booking_rescheduled',
          status: emailRes.status,
          detail: emailRes.message,
        })
        .catch(() => {});
      setSelectedBooking({
        ...selectedBooking,
        appointmentDate: rescheduleDate,
        startTime: formatMinutesTo24Hour(rescheduleMinute),
        endTime: formatMinutesTo24Hour(newEndMinute),
        startMinute: rescheduleMinute,
        endMinute: Math.min(1440, newEndMinute + Math.max(0, selectedBooking.bufferMinutes || 0)),
      });
      setShowReschedule(false);
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: `Rescheduled to ${formatReadableDate(rescheduleDate)} at ${formatMinutesTo12Hour(rescheduleMinute)}.${
          emailRes.sent ? ' Customer notified by email.' : ''
        }`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Reschedule failed.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleSendReminder = async () => {
    if (!selectedBooking) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await dispatchEmailNotification({
      template: 'booking_reminder',
      to: selectedBooking.customerEmail,
      logToFirestore: false,
      bookingId: selectedBooking.id,
      data: {
        bookingRef: selectedBooking.bookingRef,
        customerName: selectedBooking.customerName,
        serviceName: selectedBooking.serviceName,
        appointmentDate: selectedBooking.appointmentDate,
        startTime: formatMinutesTo12Hour(selectedBooking.startMinute),
        vehicleSummary: `${selectedBooking.vehicleYear} ${selectedBooking.vehicleMake} ${selectedBooking.vehicleModel}`,
        priceDisplay:
          selectedBooking.totalPriceCents !== null
            ? formatCents(selectedBooking.totalPriceCents)
            : 'Confirmed upon inspection',
        businessPhone: settings.phone,
      },
    });
    void adminApi
      .logNotification({
        bookingId: selectedBooking.id,
        recipientEmail: selectedBooking.customerEmail,
        template: 'booking_reminder',
        status: res.status,
        detail: res.message,
      })
      .catch(() => {});
    setFeedback({
      type: res.sent ? 'ok' : 'err',
      text: res.message,
    });
    setActionLoading(false);
  };

  // Monthly calendar cells for calendar view
  const monthCells = useMemo(() => {
    const first = new Date(Date.UTC(calYear, calMonth, 1, 12, 0, 0));
    const startDow = first.getUTCDay();
    const totalDays = new Date(Date.UTC(calYear, calMonth + 1, 0, 12, 0, 0)).getUTCDate();
    const cells: Array<{ dateStr: string | null; day?: number; items: BookingRecord[] }> = [];
    for (let i = 0; i < startDow; i++) cells.push({ dateStr: null, items: [] });
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const items = filteredBookings
        .filter((b) => b.appointmentDate === dateStr)
        .sort((a, b) => a.startMinute - b.startMinute);
      cells.push({ dateStr, day: d, items });
    }
    return cells;
  }, [calYear, calMonth, filteredBookings]);

  const monthTitle = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(calYear, calMonth, 1, 12, 0, 0)));

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ref, customer, vehicle..."
              className="w-full pl-10 pr-4 py-2 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
          >
            <option value="all">All Statuses</option>
            {BOOKING_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replace('_', ' ')}
              </option>
            ))}
          </select>

          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            aria-label="Filter by service"
            className="px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
          >
            <option value="all">All Services</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
          />

          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs text-[#176BFF] hover:text-white cursor-pointer"
            >
              Clear date
            </button>
          )}
        </div>

        {/* View Toggle */}
        <div className="inline-flex items-center p-1 bg-[#101114] border border-[#292C34] rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
              viewMode === 'table' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
              viewMode === 'calendar' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            Calendar
          </button>
        </div>
      </div>

      {viewMode === 'table' ? (
        <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
          {filteredBookings.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#A1A1AA]">
              No appointments match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#101114] text-xs text-[#A1A1AA] border-b border-[#292C34]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Reference</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Service</th>
                    <th className="px-4 py-3 font-medium">Vehicle</th>
                    <th className="px-4 py-3 font-medium">Date &amp; Time</th>
                    <th className="px-4 py-3 font-medium text-right">Price / Paid</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#292C34]">
                  {filteredBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#101114]/60">
                      <td className="px-4 py-3.5 font-mono text-xs text-[#176BFF] whitespace-nowrap tabular-nums">
                        {b.bookingRef}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-white">{b.customerName}</div>
                        <div className="text-xs text-[#A1A1AA] font-mono">{b.customerPhone}</div>
                        <div className="text-xs text-[#A1A1AA] truncate max-w-[180px]">{b.customerEmail}</div>
                      </td>
                      <td className="px-4 py-3.5 text-white">{b.serviceName}</td>
                      <td className="px-4 py-3.5 text-xs text-[#A1A1AA]">
                        <div className="text-white">
                          {b.vehicleYear} {b.vehicleMake} {b.vehicleModel}
                        </div>
                        <div>
                          {b.vehicleType}
                          {b.vehicleColor ? ` · ${b.vehicleColor}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-white whitespace-nowrap tabular-nums">
                        <div>{b.appointmentDate}</div>
                        <div className="text-[#A1A1AA]">{formatMinutesTo12Hour(b.startMinute)}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs text-white whitespace-nowrap tabular-nums">
                        <div>{formatCents(b.totalPriceCents)}</div>
                        <div className="text-emerald-400 text-[11px]">Paid {formatCents(b.paidAmountCents)}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            b.status === 'confirmed' || b.status === 'completed'
                              ? 'text-emerald-400'
                              : b.status === 'pending'
                                ? 'text-amber-400'
                                : b.status === 'in_progress'
                                  ? 'text-[#176BFF]'
                                  : 'text-red-400'
                          }`}
                        >
                          {b.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetails(b)}
                          className="px-3 py-1.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-xs font-medium text-white rounded-md transition-colors cursor-pointer"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Calendar Grid View */
        <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                calMonth === 0
                  ? (setCalYear((y) => y - 1), setCalMonth(11))
                  : setCalMonth((m) => m - 1)
              }
              className="p-2 rounded-lg border border-[#292C34] hover:border-[#0755FF] text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h3 className="font-display text-xl font-bold uppercase text-white">{monthTitle}</h3>
            <button
              type="button"
              onClick={() =>
                calMonth === 11
                  ? (setCalYear((y) => y + 1), setCalMonth(0))
                  : setCalMonth((m) => m + 1)
              }
              className="p-2 rounded-lg border border-[#292C34] hover:border-[#0755FF] text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs text-[#A1A1AA]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {monthCells.map((cell, idx) => (
              <div
                key={idx}
                className={`min-h-[104px] p-2 rounded-lg border ${
                  cell.dateStr
                    ? 'bg-[#101114] border-[#292C34]'
                    : 'bg-transparent border-transparent'
                }`}
              >
                {cell.day && (
                  <>
                    <div className="font-mono text-xs text-[#A1A1AA] mb-1.5 tabular-nums">
                      {cell.day}
                    </div>
                    <div className="space-y-1">
                      {cell.items.slice(0, 3).map((bk) => (
                        <button
                          key={bk.id}
                          type="button"
                          onClick={() => openDetails(bk)}
                          className={`w-full text-left px-1.5 py-1 rounded text-[11px] truncate cursor-pointer ${
                            bk.status === 'confirmed'
                              ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/40'
                              : bk.status === 'pending'
                                ? 'bg-amber-950/60 text-amber-300 border border-amber-700/40'
                                : bk.status === 'cancelled' || bk.status === 'rejected'
                                  ? 'bg-red-950/50 text-red-300 line-through'
                                  : 'bg-[#0755FF]/20 text-blue-200 border border-[#0755FF]/40'
                          }`}
                        >
                          {formatMinutesTo12Hour(bk.startMinute)} {bk.customerName}
                        </button>
                      ))}
                      {cell.items.length > 3 && (
                        <div className="text-[10px] text-[#A1A1AA] pl-1">
                          +{cell.items.length - 3} more
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Booking Detail Drawer / Modal */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedBooking(null)}
        >
          <div
            className="w-full max-w-xl bg-[#101114] border-l border-[#292C34] h-full overflow-y-auto p-6 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#292C34]">
              <div>
                <p className="font-mono text-xs text-[#176BFF]">{selectedBooking.bookingRef}</p>
                <h3 className="font-display text-2xl font-bold uppercase text-white">
                  {selectedBooking.customerName}
                </h3>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Status:{' '}
                  <span className="text-white font-semibold capitalize">
                    {selectedBooking.status.replace('_', ' ')}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="p-2 rounded-lg border border-[#292C34] text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {feedback && (
              <div
                className={`p-3.5 rounded-lg text-xs flex items-start gap-2.5 border ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-950/40 border-emerald-600/40 text-emerald-200'
                    : 'bg-red-950/40 border-red-600/40 text-red-200'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Quick Status Actions */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Workflow Actions
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedBooking.status !== 'confirmed' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleStatusChange(selectedBooking, 'confirmed')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Confirm
                  </button>
                )}
                {selectedBooking.status !== 'in_progress' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleStatusChange(selectedBooking, 'in_progress')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    In Progress
                  </button>
                )}
                {selectedBooking.status !== 'completed' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleStatusChange(selectedBooking, 'completed')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#17191E] border border-emerald-600/60 hover:bg-emerald-950 text-emerald-300 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Mark Completed
                  </button>
                )}
                {selectedBooking.status !== 'cancelled' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleStatusChange(selectedBooking, 'cancelled')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#17191E] border border-red-500/50 hover:bg-red-950 text-red-300 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Cancel &amp; Free Slot
                  </button>
                )}
                {selectedBooking.status === 'pending' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleStatusChange(selectedBooking, 'rejected')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#17191E] border border-[#292C34] hover:border-red-500 text-[#A1A1AA] hover:text-red-300 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Reject
                  </button>
                )}
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setShowReschedule((s) => !s)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-[#0755FF]" />
                  Reschedule
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleSendReminder}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 text-[#0755FF]" />
                  Send Reminder
                </button>
              </div>
            </div>

            {/* Reschedule Panel */}
            {showReschedule && (
              <div className="p-4 bg-[#17191E] border border-[#0755FF]/50 rounded-xl space-y-3">
                <div className="text-xs font-semibold uppercase text-white">
                  Reschedule Appointment (Conflict-Checked)
                </div>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => {
                    setRescheduleDate(e.target.value);
                    setRescheduleMinute(null);
                  }}
                  className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
                {usingFallbackHours && (
                  <p className="text-[11px] text-amber-300/90 leading-relaxed">
                    Using default Mon&ndash;Sat 8:00 AM&ndash;5:00 PM hours (same as public booking) because custom Business Hours have not been saved yet.
                  </p>
                )}
                {rescheduleSlots.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">
                    {rescheduleDateStatus?.status === 'past'
                      ? 'Cannot reschedule to a past date. Select today or a future business day.'
                      : rescheduleDateStatus?.status === 'beyond_horizon'
                        ? `Selected date is outside the ${settings.maxHorizonDays}-day booking horizon.`
                        : rescheduleDateStatus?.status === 'blocked'
                          ? `This date is blocked (${rescheduleDateStatus.reason || 'Unavailable'}).`
                          : rescheduleDateStatus?.status === 'closed'
                            ? `Business is closed on this day (${rescheduleDateStatus.reason || 'Closed'}).`
                            : 'No available slots remain on this date for this service duration and buffer.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                    {rescheduleSlots.map((slot) => (
                      <button
                        key={slot.startMinute}
                        type="button"
                        onClick={() => setRescheduleMinute(slot.startMinute)}
                        className={`px-2 py-2 rounded text-xs font-mono cursor-pointer border ${
                          rescheduleMinute === slot.startMinute
                            ? 'bg-[#0755FF] border-[#0755FF] text-white'
                            : 'bg-[#101114] border-[#292C34] text-white'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  disabled={actionLoading || rescheduleMinute === null}
                  onClick={handleConfirmReschedule}
                  className="w-full py-2.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-40 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Save New Date &amp; Time
                </button>
              </div>
            )}

            {/* Appointment Details */}
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[#A1A1AA] block">Date &amp; Time</span>
                  <span className="text-white font-mono font-medium">
                    {formatReadableDate(selectedBooking.appointmentDate)} ·{' '}
                    {formatMinutesTo12Hour(selectedBooking.startMinute)}
                  </span>
                </div>
                <div>
                  <span className="text-[#A1A1AA] block">Duration + Buffer</span>
                  <span className="text-white font-mono">
                    {formatDuration(selectedBooking.durationMinutes)} (+{selectedBooking.bufferMinutes}m)
                  </span>
                </div>
                <div>
                  <span className="text-[#A1A1AA] block">Service</span>
                  <span className="text-white font-medium">{selectedBooking.serviceName}</span>
                </div>
                <div>
                  <span className="text-[#A1A1AA] block">Est. Quote</span>
                  <span className="text-white font-mono">
                    {formatCents(selectedBooking.totalPriceCents)}
                  </span>
                </div>
                <div>
                  <span className="text-[#A1A1AA] block">Email</span>
                  <span className="text-white break-all">{selectedBooking.customerEmail}</span>
                </div>
                <div>
                  <span className="text-[#A1A1AA] block">Phone</span>
                  <a
                    href={`tel:${selectedBooking.customerPhone.replace(/[^0-9+]/g, '')}`}
                    className="text-[#176BFF] font-mono hover:underline"
                  >
                    {selectedBooking.customerPhone}
                  </a>
                </div>
              </div>

              <div className="pt-3 border-t border-[#292C34]">
                <span className="text-[#A1A1AA] block mb-0.5">Vehicle</span>
                <span className="text-white font-medium">
                  {selectedBooking.vehicleYear} {selectedBooking.vehicleMake}{' '}
                  {selectedBooking.vehicleModel}
                  {selectedBooking.vehicleColor ? ` · ${selectedBooking.vehicleColor}` : ''} (
                  {selectedBooking.vehicleType} · {selectedBooking.vehicleCondition})
                </span>
                {selectedBooking.vehicleNotes && (
                  <p className="text-[#A1A1AA] mt-1">Notes: {selectedBooking.vehicleNotes}</p>
                )}
                {selectedBooking.specialInstructions && (
                  <p className="text-[#A1A1AA] mt-1">
                    Instructions: {selectedBooking.specialInstructions}
                  </p>
                )}
                {selectedBooking.selectedAddons.length > 0 && (
                  <p className="text-[#176BFF] mt-1">
                    Add-ons: {selectedBooking.selectedAddons.join(', ')}
                  </p>
                )}
              </div>

              {selectedBooking.referencePhotoUrl && (
                <div className="pt-3 border-t border-[#292C34]">
                  <span className="text-[#A1A1AA] block mb-2">Customer Reference Photo</span>
                  <SmartImage
                    src={selectedBooking.referencePhotoUrl}
                    alt="Customer uploaded vehicle reference"
                    className="w-full max-h-56 object-cover rounded-lg border border-[#292C34]"
                  />
                </div>
              )}
            </div>

            {/* Payment Recording & Internal Notes */}
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-4 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase text-white">
                <DollarSign className="w-4 h-4 text-emerald-400" />
                Payment Record &amp; Internal Notes
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Recorded Payment ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={paidDollarsDraft}
                    onChange={(e) => setPaidDollarsDraft(e.target.value)}
                    className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Payment Status</label>
                  <select
                    value={paymentStatusDraft}
                    onChange={(e) => setPaymentStatusDraft(e.target.value as PaymentStatus)}
                    className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
                  >
                    <option value="unpaid">Unpaid</option>
                    <option value="deposit_paid">Deposit Paid</option>
                    <option value="paid">Paid In Full</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Internal Staff Notes</label>
                <textarea
                  rows={3}
                  value={internalNotesDraft}
                  onChange={(e) => setInternalNotesDraft(e.target.value)}
                  placeholder="Private notes visible only to admins..."
                  className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
                />
              </div>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleSaveNotesAndPayment}
                className="w-full py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
              >
                Save Payment &amp; Notes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
