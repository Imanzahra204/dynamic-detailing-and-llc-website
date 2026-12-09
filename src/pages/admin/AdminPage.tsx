import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  Wrench,
  Clock,
  Users,
  Image as ImageIcon,
  Settings,
  LogOut,
  ExternalLink,
  ShieldAlert,
  Menu,
  X,
  Mail,
  Lock,
  CheckCircle2,
  Eye,
  EyeOff,
  RefreshCw,
  AlertTriangle,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { isHoursConfigured } from '../../lib/availability';
import { adminApi } from '../../lib/adminApi';
import {
  BRAND_LOGO_URL,
  DEFAULT_UNCONFIGURED_HOURS,
  type AdminUserRecord,
  type BlockedDateRecord,
  type BookingRecord,
  type BookingSlotRecord,
  type BusinessHourRecord,
  type BusinessSettingsRecord,
  type ContactInquiryRecord,
  type CustomerNoteRecord,
  type GalleryImageRecord,
  type NotificationLogRecord,
  type ServiceRecord,
  type StaffMemberRecord,
  type TestimonialRecord,
} from '../../types';
import { AdminOverview } from '../../components/admin/AdminOverview';
import { AdminBookings } from '../../components/admin/AdminBookings';
import { AdminServices } from '../../components/admin/AdminServices';
import { AdminHoursAndBlocks } from '../../components/admin/AdminHoursAndBlocks';
import { AdminCustomers } from '../../components/admin/AdminCustomers';
import { AdminGalleryAndReviews } from '../../components/admin/AdminGalleryAndReviews';
import { AdminSettingsAndStaff } from '../../components/admin/AdminSettingsAndStaff';

type AdminTab =
  | 'overview'
  | 'bookings'
  | 'calendar'
  | 'services'
  | 'customers'
  | 'hours'
  | 'blocked'
  | 'gallery'
  | 'settings';

const NAV_TABS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'services', label: 'Services', icon: Wrench },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'hours', label: 'Business Hours', icon: Clock },
  { id: 'blocked', label: 'Blocked Dates', icon: CalendarOff },
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AdminPage() {
  const {
    user,
    isAdmin,
    authReady,
    authError,
    unauthorizedEmail,
    supabaseConfigured,
    adminProfilesReady,
    authDiagnostics,
    signInWithEmail,
    sendPasswordReset,
    updateRecoveredPassword,
    signOut,
    clearAuthState,
  } = useAuth();
  const {
    settings: storeSettings,
    hours: storeHours,
    effectiveHours: storeEffectiveHours,
    blockedDates: storeBlockedDates,
    bookingSlots: storeBookingSlots,
    staff: storeStaff,
  } = useStore();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Login / Reset / Recovery UI state
  const [signingIn, setSigningIn] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Supabase password recovery tokens parsed from email redirect hash
  const [recoveryTokens, setRecoveryTokens] = useState<{
    accessToken: string;
    refreshToken: string;
  } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  // Admin-scoped Supabase state (fetched ONLY when verified Supabase admin)
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [allServices, setAllServices] = useState<ServiceRecord[]>([]);
  const [adminHours, setAdminHours] = useState<BusinessHourRecord[]>([]);
  const [adminBlockedDates, setAdminBlockedDates] = useState<BlockedDateRecord[]>([]);
  const [adminSettings, setAdminSettings] = useState<BusinessSettingsRecord | null>(null);
  const [allGallery, setAllGallery] = useState<GalleryImageRecord[]>([]);
  const [allTestimonials, setAllTestimonials] = useState<TestimonialRecord[]>([]);
  const [customerNotes, setCustomerNotes] = useState<CustomerNoteRecord[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiryRecord[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLogRecord[]>([]);
  const [allStaff, setAllStaff] = useState<StaffMemberRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<{
    configured: boolean;
    projectHost: string | null;
    bookingsTableReady: boolean;
    inquiriesTableReady: boolean;
    adminProfilesTableReady: boolean;
  }>({
    configured: false,
    projectHost: null,
    bookingsTableReady: false,
    inquiriesTableReady: false,
    adminProfilesTableReady: false,
  });

  // Detect Supabase password recovery redirect hash (#access_token=...&refresh_token=...&type=recovery)
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const type = params.get('type');
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (type === 'recovery' && accessToken && refreshToken) {
      setRecoveryTokens({ accessToken, refreshToken });
      // Clear sensitive recovery tokens from URL immediately
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const effectiveAdminSettings = adminSettings || storeSettings;
  const effectiveAdminHours = useMemo(() => {
    if (adminHours.length > 0) {
      const map = new Map<number, BusinessHourRecord>();
      DEFAULT_UNCONFIGURED_HOURS.forEach((h) => map.set(h.dayOfWeek, h));
      adminHours.forEach((h) => map.set(h.dayOfWeek, h));
      return Array.from(map.values()).sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    }
    return storeHours;
  }, [adminHours, storeHours]);

  // Match Public Booking availability logic: use configured Supabase hours when saved,
  // otherwise use the same fallback schedule so Admin Reschedule never shows 0 slots while DB hours are empty.
  const usingFallbackHoursForReschedule = useMemo(
    () => !isHoursConfigured(effectiveAdminHours),
    [effectiveAdminHours]
  );
  const rescheduleEffectiveHours = useMemo(
    () => (usingFallbackHoursForReschedule ? storeEffectiveHours : effectiveAdminHours),
    [usingFallbackHoursForReschedule, storeEffectiveHours, effectiveAdminHours]
  );
  const effectiveAdminStaff = allStaff.length > 0 ? allStaff : storeStaff;

  const effectiveAdminBlockedDates = adminBlockedDates.length > 0 ? adminBlockedDates : storeBlockedDates;

  const effectiveBookingSlots = useMemo<BookingSlotRecord[]>(() => {
    if (bookings.length === 0) return storeBookingSlots;
    return bookings.map((b) => ({
      id: b.id,
      bookingId: b.id,
      appointmentDate: b.appointmentDate,
      startMinute: b.startMinute,
      endMinute: b.endMinute,
      status: b.status,
      expiresAtMs: b.expiresAtMs,
    }));
  }, [bookings, storeBookingSlots]);

  useEffect(() => {
    document.title = `Admin Console | ${effectiveAdminSettings.businessName}`;
  }, [effectiveAdminSettings.businessName]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: { emailConfigured?: boolean }) => {
        setEmailConfigured(Boolean(data.emailConfigured));
      })
      .catch(() => setEmailConfigured(false));

    fetch('/api/supabase/status')
      .then((r) => r.json())
      .then(
        (data: {
          configured?: boolean;
          projectHost?: string | null;
          bookingsTableReady?: boolean;
          inquiriesTableReady?: boolean;
          adminProfilesTableReady?: boolean;
        }) => {
          setSupabaseStatus({
            configured: Boolean(data.configured),
            projectHost: data.projectHost ?? null,
            bookingsTableReady: Boolean(data.bookingsTableReady),
            inquiriesTableReady: Boolean(data.inquiriesTableReady),
            adminProfilesTableReady: Boolean(data.adminProfilesTableReady),
          });
        }
      )
      .catch(() => {});
  }, []);

  const loadAdminData = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const payload = await adminApi.fetchDashboardData();
      setBookings(payload.bookings);
      setAllServices(payload.services);
      setAdminHours(payload.hours);
      setAdminBlockedDates(payload.blockedDates);
      setAdminSettings(payload.settings);
      setAllGallery(payload.gallery);
      setAllTestimonials(payload.testimonials);
      setCustomerNotes(payload.customerNotes);
      setInquiries(payload.inquiries);
      setNotificationLogs(payload.notificationLogs);
      setAllStaff(payload.staff);
      setAdminUsers(payload.adminUsers);
      setMissingTables(payload.missingTables || []);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load admin records from Supabase.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !isAdmin) return;
    void loadAdminData();
  }, [authReady, isAdmin, loadAdminData]);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    setSigningIn(true);
    setSuccessMessage(null);
    try {
      await signInWithEmail(loginEmail, loginPassword);
      setLoginPassword('');
    } catch {
      // Handled via authError / unauthorizedEmail
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim()) return;
    setSigningIn(true);
    setSuccessMessage(null);
    try {
      const msg = await sendPasswordReset(loginEmail);
      setSuccessMessage(msg);
    } catch {
      // Handled via authError
    } finally {
      setSigningIn(false);
    }
  };

  const handleCompleteRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryTokens) return;
    setRecoveryError(null);
    if (newPassword.length < 8) {
      setRecoveryError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    setSigningIn(true);
    try {
      const msg = await updateRecoveredPassword(
        recoveryTokens.accessToken,
        recoveryTokens.refreshToken,
        newPassword
      );
      setRecoveryTokens(null);
      setNewPassword('');
      setConfirmNewPassword('');
      setSuccessMessage(msg);
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-[#A1A1AA]">
          <RefreshCw className="w-4 h-4 animate-spin text-[#0755FF]" />
          <span>Verifying administrator session...</span>
        </div>
      </div>
    );
  }

  // Authenticated via Supabase Auth, but NOT authorized in public.admin_profiles
  if (unauthorizedEmail && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#101114] border border-[#292C34] rounded-2xl p-8 space-y-5 text-center">
          <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
          <h1 className="font-display text-2xl font-bold uppercase text-white">
            Administrator Access Required
          </h1>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            {authError || (
              <>
                The account <strong className="text-white">{unauthorizedEmail}</strong> does not have an active administrator role in{' '}
                <span className="font-mono text-white">public.admin_profiles</span>. Ordinary registered accounts cannot access the{' '}
                {effectiveAdminSettings.businessName} admin dashboard.
              </>
            )}
          </p>
          <div className="flex flex-col gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                clearAuthState();
                setLoginPassword('');
              }}
              className="w-full py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Sign In With Another Account
            </button>
            <Link to="/" className="text-xs text-[#A1A1AA] hover:text-white">
              &larr; Return to Public Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Password Recovery Completion Screen (after clicking Supabase reset email link)
  if (recoveryTokens && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#101114] border border-[#292C34] rounded-2xl p-8 space-y-6">
          <div className="text-center space-y-2">
            <KeyRound className="w-9 h-9 text-[#0755FF] mx-auto" />
            <p className="text-xs font-medium text-[#176BFF] uppercase tracking-wider">
              Password Recovery
            </p>
            <h1 className="font-display text-3xl font-bold uppercase text-white">
              Set New Password
            </h1>
            <p className="text-xs text-[#A1A1AA]">
              Choose a strong new password (at least 8 characters) for your administrator account.
            </p>
          </div>

          {recoveryError && (
            <div className="p-3 bg-red-950/50 border border-red-500/40 rounded-lg text-xs text-red-200 text-left">
              {recoveryError}
            </div>
          )}

          <form onSubmit={handleCompleteRecovery} className="space-y-4">
            <div>
              <label htmlFor="admin-new-password" className="block text-xs text-[#A1A1AA] mb-1.5">
                New Password
              </label>
              <input
                id="admin-new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full px-4 py-2.5 bg-[#17191E] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="admin-confirm-password" className="block text-xs text-[#A1A1AA] mb-1.5">
                Confirm New Password
              </label>
              <input
                id="admin-confirm-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full px-4 py-2.5 bg-[#17191E] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={signingIn}
              className="w-full py-3 px-5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {signingIn ? 'Updating Password...' : 'Update Administrator Password'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryTokens(null);
                setRecoveryError(null);
              }}
              className="w-full text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              Cancel &amp; Return to Sign-In
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Unauthenticated Admin Login Gate (Supabase Auth Email/Password + Reset)
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#101114] border border-[#292C34] rounded-2xl p-8 space-y-6">
          <div className="text-center space-y-2">
            <img
              src={effectiveAdminSettings.logoUrl || BRAND_LOGO_URL}
              alt={effectiveAdminSettings.businessName}
              className="w-24 h-24 object-contain mx-auto"
            />
            <p className="text-xs font-medium text-[#176BFF] uppercase tracking-wider">
              Restricted Access
            </p>
            <h1 className="font-display text-3xl font-bold uppercase text-white">
              Owner Admin Console
            </h1>
            <p className="text-xs text-[#A1A1AA]">
              Sign in with your authorized administrator credentials to manage bookings, services, business hours, and settings.
            </p>
          </div>

          {!supabaseConfigured && (
            <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-lg text-xs text-amber-200 flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-100">Supabase Connection Required</div>
                <p className="mt-0.5 leading-relaxed">
                  Add <span className="font-mono">SUPABASE_PROJECT_ID</span> (or <span className="font-mono">SUPABASE_URL</span>) and{' '}
                  <span className="font-mono">SUPABASE_PUBLISHABLE_KEY</span> in environment secrets to activate admin sign-in.
                </p>
              </div>
            </div>
          )}

          {supabaseConfigured && !authDiagnostics.authReachable && (
            <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-lg text-xs text-amber-200 flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-100">Supabase Auth Unreachable</div>
                <p className="mt-0.5 leading-relaxed">
                  Unable to contact Supabase Authentication for{' '}
                  <span className="font-mono">{authDiagnostics.projectHost || 'configured project'}</span>. Verify your project ID and network connectivity.
                </p>
              </div>
            </div>
          )}

          {supabaseConfigured && authDiagnostics.authReachable && !authDiagnostics.authApiKeyValid && (
            <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-lg text-xs text-amber-200 flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-100">Invalid Supabase API Key</div>
                <p className="mt-0.5 leading-relaxed">
                  Supabase rejected the configured publishable key for{' '}
                  <span className="font-mono">{authDiagnostics.projectHost || 'configured project'}</span>. Confirm{' '}
                  <span className="font-mono">SUPABASE_PUBLISHABLE_KEY</span> in Settings &rarr; Secrets.
                </p>
              </div>
            </div>
          )}

          {supabaseConfigured && authDiagnostics.emailProviderEnabled === false && (
            <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-lg text-xs text-amber-200 flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-100">Email Sign-In Disabled in Supabase</div>
                <p className="mt-0.5 leading-relaxed">
                  Enable the Email provider in Supabase Dashboard &rarr; Authentication &rarr; Providers to allow administrator sign-in.
                </p>
              </div>
            </div>
          )}

          {supabaseConfigured && !adminProfilesReady && (
            <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-lg text-xs text-amber-200 flex items-start gap-2.5 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-100">Admin Role Table Pending</div>
                <p className="mt-0.5 leading-relaxed">
                  Run <span className="font-mono">supabase/schema.sql</span> in your Supabase SQL Editor and insert your first admin row into{' '}
                  <span className="font-mono">public.admin_profiles</span>.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div className="p-3 bg-red-950/50 border border-red-500/40 rounded-lg text-xs text-red-200 text-left leading-relaxed">
              {authError}
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-950/50 border border-emerald-500/40 rounded-lg text-xs text-emerald-200 flex items-start gap-2 text-left">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {resetMode ? (
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <div>
                <label htmlFor="admin-reset-email" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Admin Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-reset-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@yourdomain.com"
                    className="w-full pl-10 pr-4 py-3 bg-[#17191E] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={signingIn || !supabaseConfigured}
                className="w-full py-3 px-5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {signingIn ? 'Sending Reset Link...' : 'Send Password Reset Email'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setSuccessMessage(null);
                  clearAuthState();
                }}
                className="w-full text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Back to Admin Sign-In
              </button>
            </form>
          ) : (
            <form onSubmit={handleEmailSignIn} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Admin Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@yourdomain.com"
                    className="w-full pl-10 pr-4 py-2.5 bg-[#17191E] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="admin-password" className="text-xs text-[#A1A1AA]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setSuccessMessage(null);
                      clearAuthState();
                    }}
                    className="text-xs text-[#176BFF] hover:text-white cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-10 pr-10 py-2.5 bg-[#17191E] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={signingIn || !supabaseConfigured}
                className="w-full py-3 px-5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {signingIn ? 'Verifying Credentials...' : 'Sign In With Email & Password'}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-[#292C34] text-center space-y-2">
            <p className="text-[11px] text-[#A1A1AA]">
              Protected by Supabase Authentication &amp; role-based access control.
            </p>
            <Link
              to="/"
              className="inline-block text-xs text-[#A1A1AA] hover:text-white transition-colors"
            >
              &larr; Return to Public Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentTabMeta = NAV_TABS.find((t) => t.id === activeTab) || NAV_TABS[0];
  const pendingCount = bookings.filter((b) => b.status === 'pending').length;

  return (
    <div className="min-h-screen bg-[#050505] text-white flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#101114] border-r border-[#292C34] sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-[#292C34] flex items-center gap-3">
          <img
            src={effectiveAdminSettings.logoUrl || BRAND_LOGO_URL}
            alt={effectiveAdminSettings.businessName}
            className="h-9 w-auto object-contain"
          />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold uppercase tracking-wider text-white truncate">
              Dynamic Admin
            </div>
            <div className="text-[11px] text-[#A1A1AA] truncate capitalize">
              {user.role} Console
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Admin sections">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0755FF] text-white'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-[#17191E]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {tab.label}
                </span>
                {tab.id === 'bookings' && pendingCount > 0 && (
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-black/30 text-white tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#292C34] space-y-2">
          <Link
            to="/"
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs text-white transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#0755FF]" />
            View Live Website
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 lg:hidden flex"
          onClick={() => setSidebarOpen(false)}
        >
          <aside
            className="w-72 bg-[#101114] border-r border-[#292C34] h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 border-b border-[#292C34] flex items-center justify-between">
              <span className="font-display text-base font-bold uppercase text-white">
                Dynamic Admin
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-2 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-sm font-medium cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#0755FF] text-white'
                        : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#292C34] space-y-2">
              <Link
                to="/"
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-xs text-white"
              >
                View Public Site
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="w-full py-2 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 bg-[#101114] border-b border-[#292C34] flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 rounded-lg border border-[#292C34] text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-[#A1A1AA] truncate">
              <span>Admin</span>
              <span className="mx-2 text-zinc-600">/</span>
              <span className="text-white font-semibold">{currentTabMeta.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadAdminData()}
              disabled={loadingData}
              title="Refresh Supabase data"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-xs text-[#A1A1AA] hover:text-white rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin text-[#0755FF]' : ''}`} />
              <span className="hidden md:inline">Sync</span>
            </button>
            <span className="hidden sm:inline text-xs text-[#A1A1AA] truncate max-w-[200px]">
              {user.email}
            </span>
            <Link
              to="/book"
              className="px-3.5 py-2 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              Test Booking Flow
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {dataError && (
            <div className="p-4 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-200 flex items-center justify-between gap-3">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => void loadAdminData()}
                className="px-3 py-1.5 bg-red-900/60 hover:bg-red-800/60 rounded text-white cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {missingTables.length > 0 && (
            <div className="p-4 bg-amber-950/40 border border-amber-500/40 rounded-xl text-xs text-amber-200 flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div className="space-y-1">
                <div className="font-semibold text-amber-100">
                  Supabase Schema Incomplete ({missingTables.length} table{missingTables.length === 1 ? '' : 's'} not yet created)
                </div>
                <p className="leading-relaxed">
                  Missing in Supabase: <span className="font-mono text-white">{missingTables.join(', ')}</span>. Run{' '}
                  <span className="font-mono text-white">supabase/schema.sql</span> in your Supabase SQL Editor so all admin writes and public reads persist properly.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'overview' && (
            <AdminOverview
              bookings={bookings}
              services={allServices}
              hours={effectiveAdminHours}
              gallery={allGallery}
              inquiries={inquiries}
              settings={effectiveAdminSettings}
              emailConfigured={emailConfigured}
              onNavigate={(tab) => setActiveTab(tab as AdminTab)}
            />
          )}
          {(activeTab === 'bookings' || activeTab === 'calendar') && (
            <AdminBookings
              bookings={bookings}
              bookingSlots={effectiveBookingSlots}
              services={allServices}
              hours={rescheduleEffectiveHours}
              usingFallbackHours={usingFallbackHoursForReschedule}
              blockedDates={effectiveAdminBlockedDates}
              settings={effectiveAdminSettings}
              staff={effectiveAdminStaff}
              initialViewMode={activeTab === 'calendar' ? 'calendar' : 'table'}
              onRefresh={loadAdminData}
            />
          )}
          {activeTab === 'services' && (
            <AdminServices services={allServices} onRefresh={loadAdminData} />
          )}
          {(activeTab === 'hours' || activeTab === 'blocked') && (
            <AdminHoursAndBlocks
              hours={effectiveAdminHours}
              blockedDates={effectiveAdminBlockedDates}
              settings={effectiveAdminSettings}
              initialTab={activeTab === 'blocked' ? 'blocks' : 'hours'}
              onRefresh={loadAdminData}
            />
          )}
          {activeTab === 'customers' && (
            <AdminCustomers
              bookings={bookings}
              customerNotes={customerNotes}
              onRefresh={loadAdminData}
            />
          )}
          {activeTab === 'gallery' && (
            <AdminGalleryAndReviews
              gallery={allGallery}
              testimonials={allTestimonials}
              inquiries={inquiries}
              onRefresh={loadAdminData}
            />
          )}
          {activeTab === 'settings' && (
            <AdminSettingsAndStaff
              settings={effectiveAdminSettings}
              staff={allStaff}
              adminUsers={adminUsers}
              notificationLogs={notificationLogs}
              emailConfigured={emailConfigured}
              supabaseStatus={supabaseStatus}
              currentAdminId={user.id}
              onRefresh={loadAdminData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
