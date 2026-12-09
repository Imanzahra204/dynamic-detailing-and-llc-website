import React, { useMemo, useState } from 'react';
import { Search, User, Car, Phone, Mail, Save, X } from 'lucide-react';
import { adminApi } from '../../lib/adminApi';
import { formatCents, formatMinutesTo12Hour, formatReadableDate, normalizeCustomerId } from '../../lib/timezone';
import type { BookingRecord, CustomerNoteRecord } from '../../types';

interface AdminCustomersProps {
  bookings: BookingRecord[];
  customerNotes: CustomerNoteRecord[];
  onRefresh: () => Promise<void>;
}

interface AggregatedCustomer {
  id: string;
  name: string;
  email: string;
  phone: string;
  vehicles: string[];
  bookings: BookingRecord[];
  totalPaidCents: number;
  internalNotes: string;
}

export function AdminCustomers({ bookings, customerNotes, onRefresh }: AdminCustomersProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const customers = useMemo(() => {
    const notesMap = new Map<string, CustomerNoteRecord>();
    customerNotes.forEach((n) => notesMap.set(n.id, n));

    const map = new Map<string, AggregatedCustomer>();
    bookings.forEach((b) => {
      const id = b.customerId || normalizeCustomerId(b.customerEmail);
      const vehicleLabel = `${b.vehicleYear} ${b.vehicleMake} ${b.vehicleModel} (${b.vehicleType})`;
      const existing = map.get(id);
      if (!existing) {
        const savedNote = notesMap.get(id);
        map.set(id, {
          id,
          name: b.customerName,
          email: b.customerEmail,
          phone: b.customerPhone,
          vehicles: [vehicleLabel],
          bookings: [b],
          totalPaidCents: b.paymentStatus !== 'refunded' ? b.paidAmountCents || 0 : 0,
          internalNotes: savedNote?.internalNotes || '',
        });
      } else {
        existing.bookings.push(b);
        if (!existing.vehicles.includes(vehicleLabel)) existing.vehicles.push(vehicleLabel);
        if (b.paymentStatus !== 'refunded') existing.totalPaidCents += b.paidAmountCents || 0;
      }
    });

    return Array.from(map.values()).sort((a, b) => b.bookings.length - a.bookings.length);
  }, [bookings, customerNotes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      `${c.name} ${c.email} ${c.phone} ${c.vehicles.join(' ')}`.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) || null,
    [customers, selectedId]
  );

  const openProfile = (c: AggregatedCustomer) => {
    setSelectedId(c.id);
    setNotesDraft(c.internalNotes);
    setSavedFlag(false);
  };

  const handleSaveNotes = async () => {
    if (!selectedCustomer) return;
    setSaving(true);
    setSavedFlag(false);
    try {
      await adminApi.saveCustomerNote({
        customerName: selectedCustomer.name.slice(0, 120),
        customerEmail: selectedCustomer.email.slice(0, 200),
        customerPhone: selectedCustomer.phone.slice(0, 32),
        preferredVehicle: (selectedCustomer.vehicles[0] || '').slice(0, 200),
        internalNotes: notesDraft.slice(0, 3000),
      });
      await onRefresh();
      setSavedFlag(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold uppercase text-white">
            Customer Directory &amp; History
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            Automatically built from real appointment records with persistent internal CRM notes.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers or vehicles..."
            className="w-full pl-10 pr-4 py-2 bg-[#17191E] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
          />
        </div>
      </div>

      <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#A1A1AA]">
            No customer profiles recorded yet. Customers appear here automatically after booking.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#101114] text-xs text-[#A1A1AA] border-b border-[#292C34]">
                <tr>
                  <th className="px-5 py-3 font-medium">Customer</th>
                  <th className="px-5 py-3 font-medium">Contact</th>
                  <th className="px-5 py-3 font-medium">Vehicles</th>
                  <th className="px-5 py-3 font-medium text-right">Appointments</th>
                  <th className="px-5 py-3 font-medium text-right">Recorded Spend</th>
                  <th className="px-5 py-3 font-medium text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292C34]">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#101114]/60">
                    <td className="px-5 py-3.5 font-medium text-white">{c.name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#A1A1AA]">
                      <div>{c.email}</div>
                      <div className="font-mono">{c.phone}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#A1A1AA] max-w-xs truncate">
                      {c.vehicles.join(', ')}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-white tabular-nums">
                      {c.bookings.length}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-white tabular-nums">
                      {formatCents(c.totalPaidCents)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openProfile(c)}
                        className="px-3 py-1.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-xs text-white rounded-md cursor-pointer"
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Profile Drawer */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="w-full max-w-xl bg-[#101114] border-l border-[#292C34] h-full overflow-y-auto p-6 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-4 border-b border-[#292C34]">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[#17191E] border border-[#292C34] flex items-center justify-center">
                  <User className="w-5 h-5 text-[#0755FF]" />
                </div>
                <div>
                  <h3 className="font-display text-2xl font-bold uppercase text-white">
                    {selectedCustomer.name}
                  </h3>
                  <p className="text-xs text-[#A1A1AA]">
                    {selectedCustomer.bookings.length} appointment(s) &middot;{' '}
                    {formatCents(selectedCustomer.totalPaidCents)} recorded paid
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-2 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-[#17191E] border border-[#292C34] rounded-lg flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#0755FF] shrink-0" />
                <span className="text-white break-all">{selectedCustomer.email}</span>
              </div>
              <div className="p-3.5 bg-[#17191E] border border-[#292C34] rounded-lg flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#0755FF] shrink-0" />
                <a
                  href={`tel:${selectedCustomer.phone.replace(/[^0-9+]/g, '')}`}
                  className="text-white font-mono hover:text-[#176BFF]"
                >
                  {selectedCustomer.phone}
                </a>
              </div>
            </div>

            {/* Vehicles */}
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold uppercase text-white flex items-center gap-2">
                <Car className="w-4 h-4 text-[#0755FF]" />
                Vehicles On File
              </div>
              <ul className="space-y-1 text-xs text-[#A1A1AA]">
                {selectedCustomer.vehicles.map((v) => (
                  <li key={v} className="text-white">
                    {v}
                  </li>
                ))}
              </ul>
            </div>

            {/* Internal Notes */}
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-4 space-y-3">
              <label className="block text-xs font-semibold uppercase text-white">
                Internal Customer Notes
              </label>
              <textarea
                rows={4}
                maxLength={3000}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Preferences, recurring detailing schedule, pet hair notes, mobile location details..."
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-emerald-400">
                  {savedFlag ? 'Notes saved to Supabase' : ''}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveNotes}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Notes'}
                </button>
              </div>
            </div>

            {/* Booking History */}
            <div className="space-y-3">
              <h4 className="font-display text-lg font-bold uppercase text-white">
                Appointment History
              </h4>
              <div className="space-y-2.5">
                {selectedCustomer.bookings.map((bk) => (
                  <div
                    key={bk.id}
                    className="p-4 bg-[#17191E] border border-[#292C34] rounded-lg space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#176BFF]">{bk.bookingRef}</span>
                      <span className="capitalize font-semibold text-white">
                        {bk.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-white">{bk.serviceName}</div>
                    <div className="text-[#A1A1AA] font-mono tabular-nums">
                      {formatReadableDate(bk.appointmentDate)} · {formatMinutesTo12Hour(bk.startMinute)} · Paid {formatCents(bk.paidAmountCents)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
