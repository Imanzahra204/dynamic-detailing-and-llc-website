import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  CalendarCheck,
  Clock,
  CheckCircle2,
  XCircle,
  DollarSign,
  Users,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { formatCents, formatMinutesTo12Hour, formatReadableDate, getNowInNY } from '../../lib/timezone';
import { isHoursConfigured } from '../../lib/availability';
import type {
  BookingRecord,
  BusinessHourRecord,
  BusinessSettingsRecord,
  ContactInquiryRecord,
  GalleryImageRecord,
  ServiceRecord,
} from '../../types';

interface AdminOverviewProps {
  bookings: BookingRecord[];
  services: ServiceRecord[];
  hours: BusinessHourRecord[];
  gallery: GalleryImageRecord[];
  inquiries: ContactInquiryRecord[];
  settings: BusinessSettingsRecord;
  emailConfigured: boolean;
  onNavigate: (tab: string) => void;
}

export function AdminOverview({
  bookings,
  services,
  hours,
  gallery,
  inquiries,
  settings,
  emailConfigured,
  onNavigate,
}: AdminOverviewProps) {
  const nowNY = useMemo(() => getNowInNY(), []);
  const currentMonthPrefix = nowNY.dateStr.slice(0, 7); // YYYY-MM

  const metrics = useMemo(() => {
    const todayBookings = bookings.filter(
      (b) =>
        b.appointmentDate === nowNY.dateStr &&
        b.status !== 'cancelled' &&
        b.status !== 'rejected'
    );
    const pending = bookings.filter((b) => b.status === 'pending');
    const confirmed = bookings.filter((b) => b.status === 'confirmed');
    const completed = bookings.filter((b) => b.status === 'completed');
    const cancelled = bookings.filter(
      (b) => b.status === 'cancelled' || b.status === 'rejected'
    );

    // Strictly calculated from real recorded payments (paidAmountCents) in current month
    const monthlyRevenueCents = bookings
      .filter(
        (b) =>
          b.appointmentDate.startsWith(currentMonthPrefix) &&
          b.status !== 'cancelled' &&
          b.status !== 'rejected' &&
          b.paymentStatus !== 'refunded'
      )
      .reduce((sum, b) => sum + (b.paidAmountCents || 0), 0);

    const upcomingCount = bookings.filter(
      (b) =>
        b.appointmentDate >= nowNY.dateStr &&
        (b.status === 'pending' || b.status === 'confirmed' || b.status === 'in_progress')
    ).length;

    const uniqueCustomers = new Set(bookings.map((b) => b.customerEmail.toLowerCase())).size;

    return {
      total: bookings.length,
      todayCount: todayBookings.length,
      upcomingCount,
      pendingCount: pending.length,
      confirmedCount: confirmed.length,
      completedCount: completed.length,
      cancelledCount: cancelled.length,
      monthlyRevenueCents,
      uniqueCustomers,
    };
  }, [bookings, nowNY.dateStr, currentMonthPrefix]);

  // Real 6-month booking & recorded revenue series
  const chartData = useMemo(() => {
    const [currY, currM] = nowNY.dateStr.split('-').map(Number);
    const months: Array<{ key: string; label: string; bookings: number; revenueDollars: number }> =
      [];
    for (let offset = 5; offset >= 0; offset--) {
      const dt = new Date(Date.UTC(currY, currM - 1 - offset, 15));
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const key = `${y}-${m}`;
      const label = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        timeZone: 'UTC',
      }).format(dt);
      const matching = bookings.filter((b) => b.appointmentDate.startsWith(key));
      const revCents = matching
        .filter((b) => b.status !== 'cancelled' && b.status !== 'rejected' && b.paymentStatus !== 'refunded')
        .reduce((s, b) => s + (b.paidAmountCents || 0), 0);
      months.push({
        key,
        label,
        bookings: matching.length,
        revenueDollars: Math.round(revCents / 100),
      });
    }
    return months;
  }, [bookings, nowNY.dateStr]);

  const upcomingBookings = useMemo(
    () =>
      bookings
        .filter(
          (b) =>
            b.appointmentDate >= nowNY.dateStr &&
            (b.status === 'pending' || b.status === 'confirmed' || b.status === 'in_progress')
        )
        .sort((a, b) =>
          a.appointmentDate !== b.appointmentDate
            ? a.appointmentDate.localeCompare(b.appointmentDate)
            : a.startMinute - b.startMinute
        )
        .slice(0, 6),
    [bookings, nowNY.dateStr]
  );

  const recentBookings = useMemo(
    () =>
      [...bookings]
        .sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA || b.appointmentDate.localeCompare(a.appointmentDate);
        })
        .slice(0, 6),
    [bookings]
  );

  const recentCustomers = useMemo(() => {
    const map = new Map<string, BookingRecord>();
    bookings.forEach((b) => {
      const key = b.customerEmail.toLowerCase();
      if (!map.has(key)) map.set(key, b);
    });
    return Array.from(map.values()).slice(0, 5);
  }, [bookings]);

  const publishedServicesCount = services.filter((s) => s.isPublished && s.isActive).length;
  const hoursConfigured = isHoursConfigured(hours);
  const newInquiriesCount = inquiries.filter((i) => i.status === 'new').length;

  const setupChecklist = [
    {
      done: publishedServicesCount > 0,
      label: 'Publish at least one detailing service & pricing',
      actionLabel: 'Manage Services',
      tab: 'services',
    },
    {
      done: hoursConfigured,
      label: 'Configure weekly operating hours (Monday–Sunday)',
      actionLabel: 'Set Hours',
      tab: 'hours',
    },
    {
      done: settings.addressConfirmed,
      label: 'Verify street address (215 Union Ave) & contact settings',
      actionLabel: 'Website Settings',
      tab: 'settings',
    },
    {
      done: gallery.some((g) => g.isPublished),
      label: 'Upload real before & after vehicle photos to gallery',
      actionLabel: 'Open Gallery',
      tab: 'gallery',
    },
    {
      done: emailConfigured,
      label: 'Configure RESEND_API_KEY & EMAIL_FROM for automated emails',
      actionLabel: 'Email Status',
      tab: 'settings',
    },
  ];

  const completedSetupSteps = setupChecklist.filter((c) => c.done).length;

  return (
    <div className="space-y-8">
      {/* Launch Readiness Checklist (shown until all items complete) */}
      {completedSetupSteps < setupChecklist.length && (
        <div className="bg-[#101114] border border-[#0755FF]/50 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                Owner Launch Checklist
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Complete these steps to publish live online booking for Altoona customers ({completedSetupSteps} of {setupChecklist.length} complete).
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {setupChecklist.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 p-3.5 bg-[#17191E] border border-[#292C34] rounded-lg"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      item.done ? 'text-emerald-400' : 'text-zinc-600'
                    }`}
                  />
                  <span
                    className={`text-xs ${
                      item.done ? 'text-[#A1A1AA] line-through' : 'text-white'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                {!item.done && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="text-xs font-semibold text-[#176BFF] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Total Bookings</span>
            <CalendarCheck className="w-4 h-4 text-[#0755FF]" />
          </div>
          <div className="font-mono text-3xl font-bold text-white tabular-nums">
            {metrics.total}
          </div>
          <div className="text-xs text-[#A1A1AA] tabular-nums">
            {metrics.todayCount} today &middot; {metrics.upcomingCount} upcoming
          </div>
        </div>

        <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Pending / Confirmed</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-mono text-3xl font-bold text-white tabular-nums">
            {metrics.pendingCount}{' '}
            <span className="text-base font-normal text-emerald-400">/ {metrics.confirmedCount}</span>
          </div>
          <div className="text-xs text-[#A1A1AA] tabular-nums">
            Awaiting review / confirmed
          </div>
        </div>

        <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Recorded Monthly Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono text-3xl font-bold text-white tabular-nums">
            {formatCents(metrics.monthlyRevenueCents)}
          </div>
          <div className="text-xs text-[#A1A1AA]">
            From recorded booking payments
          </div>
        </div>

        <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Completed / Cancelled</span>
            <Users className="w-4 h-4 text-[#176BFF]" />
          </div>
          <div className="font-mono text-3xl font-bold text-white tabular-nums">
            {metrics.completedCount}{' '}
            <span className="text-base font-normal text-[#A1A1AA]">/ {metrics.cancelledCount}</span>
          </div>
          <div className="text-xs text-[#A1A1AA] tabular-nums">
            {metrics.uniqueCustomers} total customer{metrics.uniqueCustomers === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Analytics Chart + Inquiries Alert */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                6-Month Bookings &amp; Recorded Revenue
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                Calculated directly from live Firestore appointment and payment records.
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#292C34" vertical={false} />
                <XAxis dataKey="label" stroke="#A1A1AA" fontSize={12} tickLine={false} />
                <YAxis stroke="#A1A1AA" fontSize={12} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101114',
                    border: '1px solid #292C34',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="bookings" name="Bookings" fill="#0755FF" radius={[4, 4, 0, 0]} />
                <Bar dataKey="revenueDollars" name="Recorded Revenue ($)" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Customers & Inquiries */}
        <div className="lg:col-span-4 bg-[#17191E] border border-[#292C34] rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                Recent Customers
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-xs text-[#176BFF] hover:text-white cursor-pointer"
              >
                View All
              </button>
            </div>

            {recentCustomers.length === 0 ? (
              <p className="text-xs text-[#A1A1AA] py-4">
                Customer records will populate automatically as appointments are booked.
              </p>
            ) : (
              <ul className="divide-y divide-[#292C34]">
                {recentCustomers.map((b) => (
                  <li key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">
                        {b.customerName}
                      </div>
                      <div className="text-xs text-[#A1A1AA] truncate">
                        {b.vehicleYear} {b.vehicleMake} {b.vehicleModel}
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[#A1A1AA] shrink-0 tabular-nums">
                      {b.appointmentDate}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {newInquiriesCount > 0 && (
            <div className="p-4 bg-[#101114] border border-[#0755FF]/50 rounded-lg flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#176BFF] shrink-0" />
                <span className="text-xs text-white">
                  {newInquiriesCount} new contact {newInquiriesCount === 1 ? 'inquiry' : 'inquiries'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('gallery')}
                className="text-xs font-semibold text-[#176BFF] hover:text-white cursor-pointer"
              >
                Open
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Appointments Table */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#292C34] flex items-center justify-between gap-4">
          <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
            Upcoming Appointments
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176BFF] hover:text-white cursor-pointer"
          >
            Manage All Bookings
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {upcomingBookings.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">
            No upcoming appointments scheduled yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#101114] text-xs text-[#A1A1AA] border-b border-[#292C34]">
                <tr>
                  <th className="px-6 py-3 font-medium">Ref</th>
                  <th className="px-6 py-3 font-medium">Customer</th>
                  <th className="px-6 py-3 font-medium">Service</th>
                  <th className="px-6 py-3 font-medium">Vehicle</th>
                  <th className="px-6 py-3 font-medium">Date &amp; Time</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292C34]">
                {upcomingBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-[#101114]/60">
                    <td className="px-6 py-3.5 font-mono text-xs text-[#176BFF] tabular-nums">
                      {b.bookingRef}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="font-medium text-white">{b.customerName}</div>
                      <div className="text-xs text-[#A1A1AA] font-mono">{b.customerPhone}</div>
                    </td>
                    <td className="px-6 py-3.5 text-white">{b.serviceName}</td>
                    <td className="px-6 py-3.5 text-xs text-[#A1A1AA]">
                      {b.vehicleYear} {b.vehicleMake} {b.vehicleModel}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-xs text-white tabular-nums">
                      {formatReadableDate(b.appointmentDate)} · {formatMinutesTo12Hour(b.startMinute)}
                    </td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`text-xs font-medium capitalize ${
                          b.status === 'confirmed'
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Bookings Table */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#292C34] flex items-center justify-between gap-4">
          <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
            Recent Bookings
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176BFF] hover:text-white cursor-pointer"
          >
            Open Booking Manager
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentBookings.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">
            No bookings recorded yet. Submitted appointments will appear here in real time.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#101114] text-xs text-[#A1A1AA] border-b border-[#292C34]">
                <tr>
                  <th className="px-6 py-3 font-medium">Ref</th>
                  <th className="px-6 py-3 font-medium">Customer</th>
                  <th className="px-6 py-3 font-medium">Service</th>
                  <th className="px-6 py-3 font-medium">Date &amp; Time</th>
                  <th className="px-6 py-3 font-medium text-right">Est. / Paid</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292C34]">
                {recentBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-[#101114]/60">
                    <td className="px-6 py-3.5 font-mono text-xs text-[#176BFF] tabular-nums">
                      {b.bookingRef}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="font-medium text-white">{b.customerName}</div>
                      <div className="text-xs text-[#A1A1AA]">{b.customerEmail}</div>
                    </td>
                    <td className="px-6 py-3.5 text-white">{b.serviceName}</td>
                    <td className="px-6 py-3.5 font-mono text-xs text-white tabular-nums">
                      {formatReadableDate(b.appointmentDate)} · {formatMinutesTo12Hour(b.startMinute)}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono text-xs text-white tabular-nums">
                      {formatCents(b.totalPriceCents)} / {formatCents(b.paidAmountCents)}
                    </td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`text-xs font-medium capitalize ${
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
