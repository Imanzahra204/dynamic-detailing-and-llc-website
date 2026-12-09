import React, { useCallback, useEffect, useState } from 'react';
import {
  Save,
  CheckCircle2,
  Mail,
  Upload,
  Plus,
  Trash2,
  BookOpen,
  Users,
  Database,
  Copy,
  Check,
  ShieldCheck,
  RefreshCw,
  Activity,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { adminApi, type BackendHealthAuditReport, type HealthCheckStatus } from '../../lib/adminApi';
import { uploadImageFile } from '../../lib/bookingService';
import type {
  AdminUserRecord,
  BusinessSettingsRecord,
  NotificationLogRecord,
  StaffMemberRecord,
} from '../../types';

export interface SupabaseStatusInfo {
  configured: boolean;
  projectHost: string | null;
  bookingsTableReady: boolean;
  inquiriesTableReady: boolean;
  adminProfilesTableReady?: boolean;
}

interface AdminSettingsAndStaffProps {
  settings: BusinessSettingsRecord;
  staff: StaffMemberRecord[];
  adminUsers: AdminUserRecord[];
  notificationLogs: NotificationLogRecord[];
  emailConfigured: boolean;
  supabaseStatus: SupabaseStatusInfo;
  currentAdminId: string;
  onRefresh: () => Promise<void>;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BUSINESS_TIMEZONES = [
  { value: 'America/New_York', label: 'Eastern Time (America/New_York)' },
  { value: 'America/Chicago', label: 'Central Time (America/Chicago)' },
  { value: 'America/Denver', label: 'Mountain Time (America/Denver)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (America/Los_Angeles)' },
  { value: 'America/Phoenix', label: 'Arizona (America/Phoenix)' },
];

const SUPABASE_SCHEMA_SQL = `-- Run full supabase/schema.sql in Supabase SQL Editor to create admin_profiles, bookings, services & RLS
create extension if not exists pgcrypto;

create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null default 'admin' check (role in ('owner','admin','staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_active_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.admin_profiles
    where auth.uid() is not null and user_id = auth.uid() and is_active = true and role in ('owner','admin','staff')
  );
$$;

revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to anon, authenticated;

alter table public.admin_profiles enable row level security;
alter table public.admin_profiles no force row level security;

grant usage on schema public to anon, authenticated;
revoke all on table public.admin_profiles from public, anon;
grant select, insert, update, delete on table public.admin_profiles to authenticated;

drop policy if exists "Users can read own admin profile" on public.admin_profiles;
create policy "Users can read own admin profile"
  on public.admin_profiles for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Active admins can read all admin profiles" on public.admin_profiles;
create policy "Active admins can read all admin profiles"
  on public.admin_profiles for select to authenticated
  using (public.is_active_admin());

drop policy if exists "Active admins manage admin profiles" on public.admin_profiles;
drop policy if exists "Active admins insert admin profiles" on public.admin_profiles;
create policy "Active admins insert admin profiles"
  on public.admin_profiles for insert to authenticated
  with check (public.is_active_admin());

drop policy if exists "Active admins update admin profiles" on public.admin_profiles;
create policy "Active admins update admin profiles"
  on public.admin_profiles for update to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

drop policy if exists "Active admins delete admin profiles" on public.admin_profiles;
create policy "Active admins delete admin profiles"
  on public.admin_profiles for delete to authenticated
  using (public.is_active_admin());`;

export function AdminSettingsAndStaff({
  settings,
  staff,
  adminUsers,
  notificationLogs,
  emailConfigured,
  supabaseStatus,
  currentAdminId,
  onRefresh,
}: AdminSettingsAndStaffProps) {
  const [form, setForm] = useState<BusinessSettingsRecord>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Staff member form
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('Detailer');
  const [staffDays, setStaffDays] = useState<number[]>([1, 2, 3, 4, 5]);

  // Admin RBAC form
  const [adminUid, setAdminUid] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminDisplayName, setAdminDisplayName] = useState('');
  const [adminRole, setAdminRole] = useState<'owner' | 'admin' | 'staff'>('admin');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Live Admin-Only Backend Health Check state
  const [healthReport, setHealthReport] = useState<BackendHealthAuditReport | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const runBackendHealthAudit = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const report = await adminApi.fetchBackendHealth();
      setHealthReport(report);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Unable to run backend health audit.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void runBackendHealthAudit();
  }, [runBackendHealthAudit]);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const renderStatusBadge = (status: HealthCheckStatus) => {
    if (status === 'PASS') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-semibold uppercase tracking-wider shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" />
          PASS
        </span>
      );
    }
    if (status === 'FAIL') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-950/60 border border-red-500/40 text-red-300 text-[11px] font-mono font-semibold uppercase tracking-wider shrink-0">
          <XCircle className="w-3.5 h-3.5" />
          FAIL
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-950/60 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-semibold uppercase tracking-wider shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" />
        NOT CONFIGURED
      </span>
    );
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadImageFile(file);
      setForm((prev) => ({ ...prev, logoUrl: url }));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await adminApi.saveSettings({
        businessName: form.businessName.trim().slice(0, 120) || 'Dynamic Detailing & Custom’s LLC',
        phone: form.phone.trim().slice(0, 40),
        email: form.email.trim().slice(0, 200),
        address: form.address.trim().slice(0, 240),
        addressConfirmed: Boolean(form.addressConfirmed),
        cityState: form.cityState.trim().slice(0, 100),
        instagramUrl: form.instagramUrl.trim().slice(0, 300),
        instagramHandle: form.instagramHandle.trim().slice(0, 80),
        facebookUrl: form.facebookUrl.trim().slice(0, 300),
        googleMapsUrl: form.googleMapsUrl.trim().slice(0, 500),
        logoUrl: form.logoUrl.trim().slice(0, 500),
        publicRating: Math.max(0, Math.min(5, Number(form.publicRating) || 0)),
        publicReviewCount: Math.max(0, Math.min(100000, Math.round(Number(form.publicReviewCount) || 0))),
        timezone: (form.timezone || 'America/New_York').trim().slice(0, 64),
        slotIntervalMinutes: Math.max(15, Math.min(120, Number(form.slotIntervalMinutes) || 30)),
        defaultBufferMinutes: Math.max(0, Math.min(180, Number(form.defaultBufferMinutes) || 0)),
        minNoticeHours: Math.max(0, Math.min(168, Number(form.minNoticeHours) || 0)),
        maxHorizonDays: Math.max(7, Math.min(365, Number(form.maxHorizonDays) || 60)),
        autoConfirmBookings: Boolean(form.autoConfirmBookings),
        pendingHoldMinutes: Math.max(0, Math.min(1440, Number(form.pendingHoldMinutes) || 0)),
        cancellationPolicy: form.cancellationPolicy.trim().slice(0, 1500),
        heroHeadline: form.heroHeadline.trim().slice(0, 200),
        heroSubheadline: form.heroSubheadline.trim().slice(0, 400),
        seoTitle: form.seoTitle.trim().slice(0, 120),
        seoDescription: form.seoDescription.trim().slice(0, 300),
      });
      await onRefresh();
      setSavedMsg('Website and booking settings saved to Supabase.');
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (staffName.trim().length < 2) return;
    const id = `stf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await adminApi.addStaffMember({
      id,
      name: staffName.trim().slice(0, 120),
      role: staffRole.trim().slice(0, 80),
      isActive: true,
      workingDays: staffDays,
    });
    await onRefresh();
    setStaffName('');
  };

  const handleDeleteStaff = async (id: string) => {
    await adminApi.deleteStaffMember(id);
    await onRefresh();
  };

  const handleAddAdminUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const trimmedUid = adminUid.trim();
    const trimmedEmail = adminEmail.trim().toLowerCase();
    const trimmedName = adminDisplayName.trim();

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedUid)) {
      setAdminError('Enter a valid Supabase Auth User UUID (from Supabase Dashboard -> Authentication -> Users).');
      return;
    }
    if (trimmedEmail.length < 3 || !trimmedEmail.includes('@')) {
      setAdminError('Enter a valid admin email address.');
      return;
    }
    if (trimmedName.length < 1) {
      setAdminError('Enter a display name for this admin user.');
      return;
    }

    setSavingAdmin(true);
    try {
      await adminApi.upsertAdminUser({
        userId: trimmedUid,
        email: trimmedEmail.slice(0, 200),
        displayName: trimmedName.slice(0, 120),
        role: adminRole,
      });
      await onRefresh();
      setAdminUid('');
      setAdminEmail('');
      setAdminDisplayName('');
      setAdminRole('admin');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to save admin user.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleDeleteAdminUser = async (uid: string) => {
    setAdminError(null);
    try {
      await adminApi.deleteAdminUser(uid);
      await onRefresh();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to revoke admin access.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Admin-Only Live Backend Health Check */}
      <section className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#292C34]">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase text-white flex items-center gap-2.5">
              <Activity className="w-5 h-5 text-[#0755FF]" />
              Backend Health Check
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Live server-side Supabase verification across schema, public access, booking persistence, overlap locking, admin access, and Row Level Security.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runBackendHealthAudit()}
            disabled={healthLoading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-60 text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${healthLoading ? 'animate-spin' : ''}`} />
            {healthLoading ? 'Running Audit...' : 'Refresh Audit'}
          </button>
        </div>

        {healthError && (
          <div className="p-3.5 bg-red-950/50 border border-red-500/40 rounded-lg text-xs text-red-200 flex items-center justify-between gap-3">
            <span>{healthError}</span>
            <button
              type="button"
              onClick={() => void runBackendHealthAudit()}
              className="px-3 py-1 bg-red-900/60 hover:bg-red-800/60 text-white rounded cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {healthLoading && !healthReport && (
          <div className="p-6 bg-[#101114] border border-[#292C34] rounded-lg flex items-center justify-center gap-3 text-xs text-[#A1A1AA]">
            <RefreshCw className="w-4 h-4 animate-spin text-[#0755FF]" />
            <span>Running live server-side Supabase checks...</span>
          </div>
        )}

        {healthReport && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-[#101114] border border-[#292C34] rounded-lg">
                <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Overall Status</div>
                <div className="mt-1.5">{renderStatusBadge(healthReport.overallStatus)}</div>
              </div>
              <div className="p-3.5 bg-[#101114] border border-[#292C34] rounded-lg">
                <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Passed</div>
                <div className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                  {healthReport.passCount} / {healthReport.checks.length}
                </div>
              </div>
              <div className="p-3.5 bg-[#101114] border border-[#292C34] rounded-lg">
                <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Failed</div>
                <div className="mt-1 font-mono text-xl font-bold text-red-400 tabular-nums">
                  {healthReport.failCount}
                </div>
              </div>
              <div className="p-3.5 bg-[#101114] border border-[#292C34] rounded-lg">
                <div className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">Not Configured</div>
                <div className="mt-1 font-mono text-xl font-bold text-amber-400 tabular-nums">
                  {healthReport.notConfiguredCount}
                </div>
              </div>
            </div>

            <div className="border border-[#292C34] rounded-lg overflow-hidden divide-y divide-[#292C34]">
              {healthReport.checks.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-4 bg-[#101114] flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-semibold text-white">{item.label}</span>
                    </div>
                    <p className="text-xs text-[#D4D4D8] leading-relaxed">{item.summary}</p>
                    {item.detail && (
                      <p className="text-[11px] text-[#A1A1AA] leading-relaxed">{item.detail}</p>
                    )}
                  </div>
                  <div className="sm:pt-0.5">{renderStatusBadge(item.status)}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#A1A1AA] pt-1">
              <span>
                Project: <span className="font-mono text-white">{healthReport.projectHost || 'Not configured'}</span>
                {' · '}
                Email (Resend):{' '}
                <span className={healthReport.emailConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {healthReport.emailConfigured
                    ? 'Configured'
                    : `Not configured (${healthReport.missingEmailEnvVars.join(', ')})`}
                </span>
              </span>
              <span className="font-mono tabular-nums">
                Last checked: {new Date(healthReport.checkedAt).toLocaleString()}
              </span>
            </div>
          </>
        )}
      </section>

      {/* Main Website Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#292C34]">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase text-white">
              Website &amp; Business Settings
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Update public contact details, address publication status, social links, homepage hero copy, and SEO metadata.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        {savedMsg && (
          <div className="flex items-center gap-2 p-3.5 bg-emerald-950/40 border border-emerald-600/40 rounded-lg text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Business Name</label>
            <input
              type="text"
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Business Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="owner@dynamicdetailing.com"
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Street Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 p-3.5 bg-[#101114] border border-[#292C34] rounded-lg text-xs text-white cursor-pointer">
          <input
            type="checkbox"
            checked={form.addressConfirmed}
            onChange={(e) => setForm({ ...form, addressConfirmed: e.target.checked })}
            className="accent-[#0755FF] w-4 h-4"
          />
          <span>
            Confirm street address (215 Union Ave, Altoona, PA 16602) for public display on Contact page and footer
          </span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Instagram URL</label>
            <input
              type="url"
              value={form.instagramUrl}
              onChange={(e) => setForm({ ...form, instagramUrl: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Facebook URL</label>
            <input
              type="url"
              value={form.facebookUrl}
              onChange={(e) => setForm({ ...form, facebookUrl: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Google Maps Profile URL</label>
            <input
              type="url"
              value={form.googleMapsUrl}
              onChange={(e) => setForm({ ...form, googleMapsUrl: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Hero Headline</label>
            <input
              type="text"
              value={form.heroHeadline}
              onChange={(e) => setForm({ ...form, heroHeadline: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Brand Logo</label>
            <div className="flex items-center gap-3">
              <img
                src={form.logoUrl}
                alt="Brand logo"
                className="w-11 h-11 object-contain bg-[#050505] border border-[#292C34] rounded p-1"
              />
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs text-white cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#0755FF]" />
                {uploadingLogo ? 'Uploading...' : 'Replace Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#A1A1AA] mb-1.5">Hero Supporting Copy</label>
          <textarea
            rows={2}
            value={form.heroSubheadline}
            onChange={(e) => setForm({ ...form, heroSubheadline: e.target.value })}
            className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-[#A1A1AA] mb-1.5">Booking &amp; Cancellation Policy</label>
          <textarea
            rows={2}
            value={form.cancellationPolicy}
            onChange={(e) => setForm({ ...form, cancellationPolicy: e.target.value })}
            className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
          />
        </div>

        <div className="pt-4 border-t border-[#292C34] space-y-4">
          <div>
            <h3 className="font-display text-lg font-bold uppercase text-white">
              Timezone &amp; Booking Policies
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Controls public booking slot generation, lead times, and automatic vs. manual confirmation.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Business Timezone</label>
              <select
                value={form.timezone || 'America/New_York'}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              >
                {BUSINESS_TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Slot Interval (min)</label>
              <select
                value={form.slotIntervalMinutes}
                onChange={(e) => setForm({ ...form, slotIntervalMinutes: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
              >
                {[15, 30, 45, 60].map((v) => (
                  <option key={v} value={v}>
                    Every {v} min
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Default Buffer (min)</label>
              <input
                type="number"
                min={0}
                max={180}
                step={15}
                value={form.defaultBufferMinutes}
                onChange={(e) => setForm({ ...form, defaultBufferMinutes: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Min Notice (hours)</label>
              <input
                type="number"
                min={0}
                max={168}
                value={form.minNoticeHours}
                onChange={(e) => setForm({ ...form, minNoticeHours: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Max Booking Horizon (days)</label>
              <input
                type="number"
                min={7}
                max={365}
                value={form.maxHorizonDays}
                onChange={(e) => setForm({ ...form, maxHorizonDays: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Pending Hold (min)</label>
              <input
                type="number"
                min={0}
                max={1440}
                value={form.pendingHoldMinutes}
                onChange={(e) => setForm({ ...form, pendingHoldMinutes: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
              />
            </div>
          </div>
          <label className="flex items-center gap-3 p-3.5 bg-[#101114] border border-[#292C34] rounded-lg text-xs text-white cursor-pointer">
            <input
              type="checkbox"
              checked={form.autoConfirmBookings}
              onChange={(e) => setForm({ ...form, autoConfirmBookings: e.target.checked })}
              className="accent-[#0755FF] w-4 h-4"
            />
            <span>
              Automatically confirm new online bookings (leave unchecked to require manual admin confirmation)
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">SEO Page Title</label>
            <input
              type="text"
              value={form.seoTitle}
              onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">SEO Meta Description</label>
            <input
              type="text"
              value={form.seoDescription}
              onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
        </div>
      </form>

      {/* Admin Access & Role-Based Authorization */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-xl font-bold uppercase text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0755FF]" />
            Admin Access &amp; Roles
          </h3>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Authorize Supabase Auth users (by User UUID from Supabase Dashboard &rarr; Authentication &rarr; Users) in{' '}
            <span className="font-mono text-white">public.admin_profiles</span>. Ordinary registered accounts cannot access{' '}
            <span className="font-mono text-white">/admin</span>.
          </p>
        </div>

        {adminError && (
          <div className="p-3 bg-red-950/40 border border-red-600/40 rounded-lg text-xs text-red-200">
            {adminError}
          </div>
        )}

        <form onSubmit={handleAddAdminUser} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs text-[#A1A1AA] mb-1">Supabase User UUID *</label>
            <input
              type="text"
              required
              value={adminUid}
              onChange={(e) => setAdminUid(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-..."
              className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs text-[#A1A1AA] mb-1">Admin Email *</label>
            <input
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="manager@example.com"
              className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[#A1A1AA] mb-1">Display Name *</label>
            <input
              type="text"
              required
              value={adminDisplayName}
              onChange={(e) => setAdminDisplayName(e.target.value)}
              placeholder="Manager"
              className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[#A1A1AA] mb-1">Role</label>
            <select
              value={adminRole}
              onChange={(e) => setAdminRole(e.target.value as 'owner' | 'admin' | 'staff')}
              className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            >
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
              <option value="staff">Staff</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingAdmin}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {savingAdmin ? 'Adding...' : 'Authorize'}
            </button>
          </div>
        </form>

        {adminUsers.length === 0 ? (
          <div className="p-4 bg-[#101114] border border-[#292C34] rounded-lg text-xs text-[#A1A1AA]">
            No administrator profiles returned yet.
          </div>
        ) : (
          <ul className="divide-y divide-[#292C34] border border-[#292C34] rounded-lg overflow-hidden">
            {adminUsers.map((au) => (
              <li key={au.uid} className="px-4 py-3 bg-[#101114] flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-white">{au.displayName}</span>
                    <span className="text-[11px] uppercase font-semibold text-[#176BFF]">{au.role}</span>
                    {au.uid === currentAdminId && (
                      <span className="text-[11px] text-emerald-400">(Current Session)</span>
                    )}
                  </div>
                  <div className="text-xs text-[#A1A1AA] truncate">
                    {au.email} &middot; <span className="font-mono">{au.uid}</span>
                  </div>
                </div>
                {au.uid !== currentAdminId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAdminUser(au.uid)}
                    title="Revoke admin access"
                    className="p-1.5 text-[#A1A1AA] hover:text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Optional Staff Availability Roster */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-xl font-bold uppercase text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0755FF]" />
            Optional Staff Availability Roster
          </h3>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Leave empty to use business hours only. If active technicians are listed, public bookings require at least one technician scheduled for that day.
          </p>
        </div>

        <form onSubmit={handleAddStaff} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs text-[#A1A1AA] mb-1">Technician Name</label>
            <input
              type="text"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Name"
              className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs text-[#A1A1AA] mb-1">Role</label>
            <input
              type="text"
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value)}
              className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs text-[#A1A1AA] mb-1">Working Days</label>
            <div className="flex flex-wrap gap-1">
              {WEEKDAY_SHORT.map((lbl, dow) => {
                const active = staffDays.includes(dow);
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() =>
                      setStaffDays((prev) =>
                        prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow]
                      )
                    }
                    className={`px-2 py-1.5 text-xs rounded border cursor-pointer ${
                      active
                        ? 'bg-[#0755FF] border-[#0755FF] text-white'
                        : 'bg-[#101114] border-[#292C34] text-[#A1A1AA]'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Staff
            </button>
          </div>
        </form>

        {staff.length > 0 && (
          <ul className="divide-y divide-[#292C34]">
            {staff.map((m) => (
              <li key={m.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <span className="font-medium text-white">{m.name}</span>
                  <span className="text-xs text-[#A1A1AA]">
                    {' '}
                    &middot; {m.role} &middot; {m.workingDays.map((d) => WEEKDAY_SHORT[d]).join(', ')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteStaff(m.id)}
                  className="p-1.5 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Transactional Email Status & Audit Logs */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-xl font-bold uppercase text-white flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#0755FF]" />
              Email Notifications (Resend)
            </h3>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              {emailConfigured
                ? 'Transactional email delivery is active via Resend.'
                : 'Not yet configured. Add RESEND_API_KEY, EMAIL_FROM, and ADMIN_NOTIFICATION_EMAIL in your environment secrets to send automated branded emails.'}
            </p>
          </div>
          <span
            className={`text-xs font-semibold ${
              emailConfigured ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {emailConfigured ? 'Configured' : 'Unconfigured'}
          </span>
        </div>

        {notificationLogs.length > 0 && (
          <div className="overflow-x-auto border border-[#292C34] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#101114] text-[#A1A1AA] border-b border-[#292C34]">
                <tr>
                  <th className="px-4 py-2.5">Template</th>
                  <th className="px-4 py-2.5">Recipient</th>
                  <th className="px-4 py-2.5">Result</th>
                  <th className="px-4 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292C34]">
                {notificationLogs.slice(0, 10).map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono text-white">{log.template}</td>
                    <td className="px-4 py-2.5 text-[#A1A1AA]">{log.recipientEmail}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={
                          log.status === 'sent'
                            ? 'text-emerald-400'
                            : log.status === 'skipped_unconfigured'
                              ? 'text-amber-400'
                              : 'text-red-400'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[#A1A1AA]">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Supabase Backend Sync Status & Table Schema */}
      <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold uppercase text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-[#0755FF]" />
              Supabase Booking Sync
            </h3>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              {!supabaseStatus.configured
                ? 'Configure SUPABASE_PROJECT_ID (or SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY in environment secrets to sync bookings and contact inquiries to Supabase.'
                : supabaseStatus.bookingsTableReady && supabaseStatus.inquiriesTableReady
                  ? `Connected to ${supabaseStatus.projectHost}. New appointments and contact inquiries sync automatically.`
                  : `Connected to ${supabaseStatus.projectHost}, but database tables still need to be created in Supabase SQL Editor.`}
            </p>
          </div>
          <span
            className={`text-xs font-semibold shrink-0 ${
              supabaseStatus.configured && supabaseStatus.bookingsTableReady && supabaseStatus.inquiriesTableReady
                ? 'text-emerald-400'
                : 'text-amber-400'
            }`}
          >
            {!supabaseStatus.configured
              ? 'Secrets Needed'
              : supabaseStatus.bookingsTableReady && supabaseStatus.inquiriesTableReady
                ? 'Connected & Ready'
                : 'Tables Pending'}
          </span>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-[#A1A1AA]">
          <span>
            <strong className="text-white">public.admin_profiles:</strong>{' '}
            {supabaseStatus.adminProfilesTableReady ? 'Ready' : 'Not created yet'}
          </span>
          <span>
            <strong className="text-white">public.bookings:</strong>{' '}
            {supabaseStatus.bookingsTableReady ? 'Ready' : 'Not created yet'}
          </span>
          <span>
            <strong className="text-white">public.contact_inquiries:</strong>{' '}
            {supabaseStatus.inquiriesTableReady ? 'Ready' : 'Not created yet'}
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#A1A1AA]">
              Supabase SQL Editor setup script (creates tables + write-only RLS):
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL).then(() => {
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2500);
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs text-white cursor-pointer"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#0755FF]" />}
              {copiedSql ? 'Copied SQL' : 'Copy SQL'}
            </button>
          </div>
          <pre className="p-3 bg-[#050505] border border-[#292C34] rounded-lg text-[11px] font-mono text-[#A1A1AA] overflow-x-auto max-h-48">
            {SUPABASE_SCHEMA_SQL}
          </pre>
        </div>
      </div>

      {/* Built-in Owner Setup Guide */}
      <div className="bg-[#101114] border border-[#292C34] rounded-xl p-6 space-y-4">
        <h3 className="font-display text-xl font-bold uppercase text-white flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-[#0755FF]" />
          Owner Quick-Start Operations Guide
        </h3>
        <ol className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[#A1A1AA] list-decimal list-inside">
          <li className="p-3 bg-[#17191E] border border-[#292C34] rounded-lg">
            <strong className="text-white">Sign In:</strong> Access <span className="font-mono">/admin</span> using your authorized Supabase Auth Email &amp; Password account.
          </li>
          <li className="p-3 bg-[#17191E] border border-[#292C34] rounded-lg">
            <strong className="text-white">Add Services &amp; Prices:</strong> Go to Services, draft your packages, set durations/buffers/add-ons, and toggle Publish.
          </li>
          <li className="p-3 bg-[#17191E] border border-[#292C34] rounded-lg">
            <strong className="text-white">Set Operating Hours:</strong> Open Hours &amp; Blocks to enable days, set open/close times, breaks, notice, and horizon.
          </li>
          <li className="p-3 bg-[#17191E] border border-[#292C34] rounded-lg">
            <strong className="text-white">Block Unavailable Dates:</strong> Add holidays, date ranges, or blocked time slots—public availability updates instantly.
          </li>
          <li className="p-3 bg-[#17191E] border border-[#292C34] rounded-lg">
            <strong className="text-white">Manage Bookings &amp; Revenue:</strong> Open Bookings to confirm, reschedule, cancel (frees slot), and record payments.
          </li>
          <li className="p-3 bg-[#17191E] border border-[#292C34] rounded-lg">
            <strong className="text-white">Upload Work &amp; Settings:</strong> Add real before/after photos in Gallery &amp; Reviews and confirm your street address above.
          </li>
        </ol>
      </div>
    </div>
  );
}
