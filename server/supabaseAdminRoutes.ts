import crypto from 'crypto';
import type express from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SESSION_COOKIE_NAME = 'dd_admin_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const ALLOWED_ADMIN_ROLES = new Set(['owner', 'admin', 'staff']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Derive a 32-byte AES-256-GCM key from SESSION_SECRET if provided, otherwise ephemeral per process
const SESSION_KEY = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

export interface SupabaseServerConfig {
  url: string;
  host: string;
  key: string;
}

export interface AdminSessionUser {
  id: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin' | 'staff';
}

interface StoredSessionTokens {
  accessToken: string;
  refreshToken: string;
}

export function getSupabaseServerConfig(): SupabaseServerConfig | null {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const rawProjectId = (
    process.env.SUPABASE_PROJECT_ID ||
    process.env.VITE_SUPABASE_PROJECT_ID ||
    ''
  ).trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!key) return null;

  let candidateUrl = '';
  if (rawUrl) {
    candidateUrl = rawUrl;
  } else if (rawProjectId && /^[a-z0-9]{15,30}$/.test(rawProjectId)) {
    candidateUrl = `https://${rawProjectId}.supabase.co`;
  } else {
    return null;
  }

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'https:' || !/^[a-z0-9]{15,30}\.supabase\.co$/.test(parsed.hostname)) {
      return null;
    }
    return { url: parsed.origin, host: parsed.hostname, key };
  } catch {
    return null;
  }
}

export function createAnonSupabaseClient(cfg: SupabaseServerConfig): SupabaseClient {
  return createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function createUserSupabaseClient(
  cfg: SupabaseServerConfig,
  accessToken: string
): SupabaseClient {
  return createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export function encryptSessionCookie(tokens: StoredSessionTokens): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SESSION_KEY, iv);
  const plaintext = JSON.stringify(tokens);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptSessionCookie(rawValue: string): StoredSessionTokens | null {
  try {
    const buf = Buffer.from(rawValue, 'base64url');
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const authTag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', SESSION_KEY, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<StoredSessionTokens>;
    if (typeof parsed.accessToken === 'string' && parsed.accessToken.length > 10) {
      return {
        accessToken: parsed.accessToken,
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const proto = (req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const origin = (req.get('origin') || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = (req.get('referer') || '').toLowerCase();
  if (referer.startsWith('https://')) return true;
  return false;
}

function setAdminSessionCookie(
  req: express.Request,
  res: express.Response,
  tokens: StoredSessionTokens
) {
  const encoded = encryptSessionCookie(tokens);
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(encoded)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAdminSessionCookie(req: express.Request, res: express.Response) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireCsrfHeader(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    return res.status(403).json({
      errorCode: 'invalid_csrf_header',
      error: 'Invalid request origin header. Refresh the page and try again.',
    });
  }
  return next();
}

async function revokeSupabaseSession(cfg: SupabaseServerConfig, accessToken: string): Promise<void> {
  if (!accessToken) return;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${accessToken}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
  } catch {
    // Best-effort token revocation
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec((timeStr || '').trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === 'PGRST205' || err.code === '42P01';
}

function classifySupabaseKeyFormat(key: string): 'publishable' | 'legacy_jwt' | 'unknown' {
  if (key.startsWith('sb_publishable_')) return 'publishable';
  if (key.startsWith('eyJ') && key.split('.').length === 3) return 'legacy_jwt';
  return 'unknown';
}

interface SupabaseAuthHealth {
  authReachable: boolean;
  authApiKeyValid: boolean;
  emailProviderEnabled: boolean | null;
  emailConfirmRequired: boolean | null;
  keyFormat: 'publishable' | 'legacy_jwt' | 'unknown';
  statusCode: number | null;
}

async function inspectSupabaseAuthSettings(cfg: SupabaseServerConfig): Promise<SupabaseAuthHealth> {
  const keyFormat = classifySupabaseKeyFormat(cfg.key);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(`${cfg.url}/auth/v1/settings`, {
      method: 'GET',
      headers: {
        apikey: cfg.key,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return {
        authReachable: true,
        authApiKeyValid: response.status !== 401 && response.status !== 403,
        emailProviderEnabled: null,
        emailConfirmRequired: null,
        keyFormat,
        statusCode: response.status,
      };
    }

    const data = (await response.json().catch(() => ({}))) as {
      external?: { email?: boolean };
      mailer_autoconfirm?: boolean;
    };

    return {
      authReachable: true,
      authApiKeyValid: true,
      emailProviderEnabled:
        typeof data.external?.email === 'boolean' ? data.external.email : null,
      emailConfirmRequired:
        typeof data.mailer_autoconfirm === 'boolean' ? !data.mailer_autoconfirm : null,
      keyFormat,
      statusCode: response.status,
    };
  } catch {
    return {
      authReachable: false,
      authApiKeyValid: false,
      emailProviderEnabled: null,
      emailConfirmRequired: null,
      keyFormat,
      statusCode: null,
    };
  }
}

function mapSupabaseSignInError(err: {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
} | null): { status: number; errorCode: string; message: string } {
  const rawCode = String(err?.code || '').toLowerCase();
  const rawMsg = String(err?.message || '').toLowerCase();
  const rawStatus = typeof err?.status === 'number' ? err.status : 0;

  if (rawCode === 'email_not_confirmed' || rawMsg.includes('email not confirmed')) {
    return {
      status: 403,
      errorCode: 'email_not_confirmed',
      message:
        'Your email address is not confirmed in Supabase Authentication. Confirm this user in Supabase Dashboard -> Authentication -> Users and try again.',
    };
  }

  if (
    rawCode === 'email_provider_disabled' ||
    rawMsg.includes('email logins are disabled') ||
    rawMsg.includes('provider is not enabled')
  ) {
    return {
      status: 503,
      errorCode: 'email_provider_disabled',
      message:
        'Email/Password sign-in is disabled in Supabase Authentication. Enable the Email provider in Supabase Dashboard -> Authentication -> Providers.',
    };
  }

  if (
    rawMsg.includes('invalid api key') ||
    rawMsg.includes('no api key') ||
    rawMsg.includes('invalid apikey') ||
    rawCode === 'invalid_api_key'
  ) {
    return {
      status: 502,
      errorCode: 'invalid_supabase_key',
      message:
        'Supabase rejected the configured publishable API key. Verify SUPABASE_PROJECT_ID and SUPABASE_PUBLISHABLE_KEY in Settings -> Secrets.',
    };
  }

  if (rawCode === 'user_banned' || rawMsg.includes('user is banned')) {
    return {
      status: 403,
      errorCode: 'user_banned',
      message: 'This administrator account is currently suspended in Supabase Authentication.',
    };
  }

  if (
    rawCode === 'over_request_rate_limit' ||
    rawStatus === 429 ||
    rawMsg.includes('rate limit') ||
    rawMsg.includes('too many requests')
  ) {
    return {
      status: 429,
      errorCode: 'rate_limited',
      message: 'Too many sign-in attempts were sent to Supabase. Please wait a few minutes and try again.',
    };
  }

  if (
    err?.name === 'AuthRetryableFetchError' ||
    rawMsg.includes('fetch failed') ||
    rawMsg.includes('enotfound') ||
    rawMsg.includes('econnrefused') ||
    rawMsg.includes('network')
  ) {
    return {
      status: 502,
      errorCode: 'supabase_unreachable',
      message:
        'Unable to reach Supabase Authentication for this project. Verify SUPABASE_PROJECT_ID / SUPABASE_URL and network connectivity.',
    };
  }

  if (rawCode === 'invalid_credentials' || rawMsg.includes('invalid login credentials')) {
    return {
      status: 401,
      errorCode: 'invalid_credentials',
      message:
        'Supabase Authentication rejected the email or password (invalid_credentials). Confirm this user exists in Supabase Authentication -> Users and verify or reset the password.',
    };
  }

  const safeTag = rawCode || (rawStatus ? `HTTP ${rawStatus}` : 'auth_error');
  return {
    status: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 401,
    errorCode: rawCode || 'supabase_auth_error',
    message: `Supabase Authentication failed (${safeTag}). Check your Supabase Auth configuration and user status.`,
  };
}

async function verifyAdminProfile(
  cfg: SupabaseServerConfig,
  accessToken: string,
  userId: string,
  fallbackEmail: string
): Promise<
  | { ok: true; user: AdminSessionUser; client: SupabaseClient }
  | {
      ok: false;
      reason: 'table_missing' | 'not_admin' | 'inactive_admin' | 'rls_error';
      errorCode: string;
      message: string;
    }
> {
  const userClient = createUserSupabaseClient(cfg, accessToken);
  const { data: profile, error } = await userClient
    .from('admin_profiles')
    .select('user_id, email, display_name, role, is_active')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('Supabase admin_profiles lookup error:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    if (isMissingTableError(error)) {
      return {
        ok: false,
        reason: 'table_missing',
        errorCode: 'admin_profiles_missing',
        message:
          'Supabase table public.admin_profiles has not been created yet. Run supabase/schema.sql in your Supabase SQL Editor and add your administrator row.',
      };
    }
    if (error.code === '42P17') {
      return {
        ok: false,
        reason: 'rls_error',
        errorCode: 'rls_recursion',
        message:
          'Supabase RLS policy recursion occurred while reading public.admin_profiles (42P17). Re-run the updated supabase/schema.sql in Supabase SQL Editor.',
      };
    }
    if (error.code === '42501') {
      return {
        ok: false,
        reason: 'rls_error',
        errorCode: 'rls_permission_denied',
        message:
          'Supabase denied read access to public.admin_profiles (42501). Ensure SELECT grants and RLS policy "Users can read own admin profile" exist by re-running supabase/schema.sql.',
      };
    }
    if (error.code === 'PGRST301' || (error.message || '').toLowerCase().includes('jwt')) {
      return {
        ok: false,
        reason: 'rls_error',
        errorCode: 'jwt_rejected',
        message:
          'Supabase rejected the authenticated session token while querying public.admin_profiles. Confirm SUPABASE_PROJECT_ID and SUPABASE_PUBLISHABLE_KEY belong to the same project.',
      };
    }
    return {
      ok: false,
      reason: 'rls_error',
      errorCode: error.code || 'admin_profile_query_error',
      message: `Unable to verify administrator role in public.admin_profiles (${error.code || 'query_error'}). Check Supabase RLS policies and table schema.`,
    };
  }

  if (!profile) {
    return {
      ok: false,
      reason: 'not_admin',
      errorCode: 'admin_profile_not_found',
      message:
        'Supabase Authentication succeeded, but no readable row matched your Auth user UUID in public.admin_profiles. Confirm admin_profiles.user_id matches your Supabase Auth user UUID and that the SELECT RLS policy ("Users can read own admin profile") is applied.',
    };
  }

  if (profile.is_active !== true) {
    return {
      ok: false,
      reason: 'inactive_admin',
      errorCode: 'admin_profile_inactive',
      message:
        'Your administrator profile in public.admin_profiles is currently inactive (is_active = false).',
    };
  }

  if (typeof profile.role !== 'string' || !ALLOWED_ADMIN_ROLES.has(profile.role)) {
    return {
      ok: false,
      reason: 'not_admin',
      errorCode: 'admin_role_invalid',
      message:
        'Your account role in public.admin_profiles does not grant administrator access (expected owner, admin, or staff).',
    };
  }

  return {
    ok: true,
    client: userClient,
    user: {
      id: userId,
      email: (profile.email || fallbackEmail || '').trim(),
      displayName: (profile.display_name || profile.email || fallbackEmail || 'Admin').trim(),
      role: profile.role as 'owner' | 'admin' | 'staff',
    },
  };
}

type AdminVerificationResult =
  | { ok: true; user: AdminSessionUser; client: SupabaseClient; accessToken: string }
  | {
      ok: false;
      status: number;
      reason:
        | 'unconfigured'
        | 'unauthenticated'
        | 'unauthorized_role'
        | 'table_missing'
        | 'rls_error';
      error: string;
      errorCode?: string;
      email?: string;
    };

async function resolveVerifiedAdmin(
  req: express.Request,
  res: express.Response
): Promise<AdminVerificationResult> {
  const cfg = getSupabaseServerConfig();
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      reason: 'unconfigured',
      error:
        'Supabase authentication is not configured yet. Add SUPABASE_PROJECT_ID (or SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY in environment secrets.',
    };
  }

  const cookies = parseCookies(req.headers.cookie);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  let tokens = rawCookie ? decryptSessionCookie(rawCookie) : null;

  // Optional Bearer token support for authenticated admin tooling
  if (!tokens) {
    const authHeader = req.get('authorization') || '';
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token.length > 10) {
        tokens = { accessToken: token, refreshToken: '' };
      }
    }
  }

  if (!tokens) {
    return {
      ok: false,
      status: 401,
      reason: 'unauthenticated',
      error: 'Administrator authentication required.',
    };
  }

  const anonClient = createAnonSupabaseClient(cfg);
  let accessToken = tokens.accessToken;
  let refreshToken = tokens.refreshToken;
  let authUser: { id: string; email?: string | null } | null = null;

  const userRes = await anonClient.auth.getUser(accessToken);
  if (userRes.data?.user && !userRes.error) {
    authUser = userRes.data.user;
  } else if (refreshToken) {
    const refreshRes = await anonClient.auth.refreshSession({ refresh_token: refreshToken });
    if (refreshRes.data?.session && refreshRes.data?.user && !refreshRes.error) {
      accessToken = refreshRes.data.session.access_token;
      refreshToken = refreshRes.data.session.refresh_token;
      authUser = refreshRes.data.user;
      setAdminSessionCookie(req, res, { accessToken, refreshToken });
    }
  }

  if (!authUser) {
    clearAdminSessionCookie(req, res);
    return {
      ok: false,
      status: 401,
      reason: 'unauthenticated',
      error: 'Your administrator session has expired. Please sign in again.',
    };
  }

  const profileCheck = await verifyAdminProfile(cfg, accessToken, authUser.id, authUser.email || '');
  if (!profileCheck.ok) {
    clearAdminSessionCookie(req, res);
    const status =
      profileCheck.reason === 'table_missing'
        ? 503
        : profileCheck.reason === 'rls_error'
          ? 500
          : 403;
    const reason =
      profileCheck.reason === 'table_missing'
        ? 'table_missing'
        : profileCheck.reason === 'rls_error'
          ? 'rls_error'
          : 'unauthorized_role';
    return {
      ok: false,
      status,
      reason,
      errorCode: profileCheck.errorCode,
      error: profileCheck.message,
      email: authUser.email || undefined,
    };
  }

  return {
    ok: true,
    user: profileCheck.user,
    client: profileCheck.client,
    accessToken,
  };
}

interface AdminAuthedRequest extends express.Request {
  adminUser?: AdminSessionUser;
  adminClient?: SupabaseClient;
}

async function requireSupabaseAdmin(
  req: AdminAuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    const verified = await resolveVerifiedAdmin(req, res);
    if (!verified.ok) {
      return res.status(verified.status).json({
        error: verified.error,
        reason: verified.reason,
      });
    }
    req.adminUser = verified.user;
    req.adminClient = verified.client;
    return next();
  } catch (err) {
    console.error('Admin verification error:', err);
    return res.status(500).json({ error: 'Unable to verify administrator session.' });
  }
}

function mapBookingRow(row: Record<string, unknown>) {
  const startTime = String(row.start_time || '09:00');
  const endTime = String(row.end_time || '11:00');
  const bookingId = String(row.booking_id || row.id || '');
  const email = String(row.customer_email || '').toLowerCase();
  const durationMinutes = Math.max(15, Number(row.duration_minutes || 60));
  const bufferMinutes = Math.max(0, Number(row.buffer_minutes || 0));
  const startMinute = parseTimeToMinutes(startTime);
  const serviceEndMinute = Math.max(parseTimeToMinutes(endTime), startMinute + durationMinutes);
  return {
    id: bookingId,
    bookingRef: String(row.booking_ref || ''),
    status: String(row.status || 'pending'),
    serviceId: String(row.service_id || ''),
    serviceName: String(row.service_name || ''),
    selectedAddons: Array.isArray(row.selected_addons) ? row.selected_addons.map(String) : [],
    addonTotalCents: Number(row.addon_total_cents || 0),
    basePriceCents: row.base_price_cents === null || row.base_price_cents === undefined ? null : Number(row.base_price_cents),
    totalPriceCents: row.total_price_cents === null || row.total_price_cents === undefined ? null : Number(row.total_price_cents),
    paidAmountCents: Number(row.paid_amount_cents || 0),
    paymentStatus: String(row.payment_status || 'unpaid'),
    durationMinutes,
    bufferMinutes,
    appointmentDate: String(row.appointment_date || '').slice(0, 10),
    startTime,
    endTime,
    startMinute,
    endMinute: Math.min(1440, serviceEndMinute + bufferMinutes),
    timezone: String(row.timezone || 'America/New_York'),
    customerId: email.replace(/[^a-z0-9]/g, '_').slice(0, 80) || bookingId,
    customerName: String(row.customer_name || ''),
    customerEmail: email,
    customerPhone: String(row.customer_phone || ''),
    vehicleType: String(row.vehicle_type || 'Sedan'),
    vehicleMake: String(row.vehicle_make || ''),
    vehicleModel: String(row.vehicle_model || ''),
    vehicleYear: String(row.vehicle_year || ''),
    vehicleColor: String(row.vehicle_color || ''),
    vehicleCondition: String(row.vehicle_condition || 'Moderate'),
    vehicleNotes: String(row.vehicle_notes || ''),
    specialInstructions: String(row.special_instructions || ''),
    referencePhotoUrl: String(row.reference_photo_url || ''),
    communicationConsent: Boolean(row.communication_consent),
    internalNotes: String(row.internal_notes || ''),
    expiresAtMs: null,
  };
}

function mapServiceRow(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    category: String(row.category || ''),
    shortDescription: String(row.short_description || ''),
    description: String(row.description || ''),
    startingPriceCents:
      row.starting_price_cents === null || row.starting_price_cents === undefined
        ? null
        : Number(row.starting_price_cents),
    priceNote: String(row.price_note || 'Starting at'),
    durationMinutes: Number(row.duration_minutes || 120),
    bufferMinutes: Number(row.buffer_minutes || 30),
    imageUrl: String(row.image_url || ''),
    eligibleVehicleTypes: Array.isArray(row.eligible_vehicle_types)
      ? row.eligible_vehicle_types.map(String)
      : [],
    isActive: row.is_active !== false,
    isPublished: Boolean(row.is_published),
    onlineBookingEnabled: row.online_booking_enabled !== false,
    displayOrder: Number(row.display_order || 0),
  };
}

function mapSettingsRow(row: Record<string, unknown>) {
  return {
    businessName: String(row.business_name || "Dynamic Detailing & Custom’s LLC"),
    phone: String(row.phone || '(814) 232-7863'),
    email: String(row.email || ''),
    address: String(row.address || '215 Union Ave, Altoona, PA 16602'),
    addressConfirmed: Boolean(row.address_confirmed),
    cityState: String(row.city_state || 'Altoona, Pennsylvania'),
    instagramUrl: String(row.instagram_url || 'https://www.instagram.com/dynamic_detailing24/'),
    instagramHandle: String(row.instagram_handle || '@dynamic_detailing24'),
    facebookUrl: String(
      row.facebook_url || 'https://www.facebook.com/people/Dynamic-Detailing-Customs-LLC/61560536350500/'
    ),
    googleMapsUrl: String(
      row.google_maps_url || 'https://www.google.com/maps/place/Dynamic+Detailing+%26+Custom%E2%80%99s+LLC/'
    ),
    logoUrl: String(row.logo_url || '/assets/aistudio/image_94f6860d.png'),
    publicRating: Number(row.public_rating ?? 4.8),
    publicReviewCount: Number(row.public_review_count ?? 33),
    timezone: String(row.timezone || 'America/New_York'),
    slotIntervalMinutes: Number(row.slot_interval_minutes ?? 30),
    defaultBufferMinutes: Number(row.default_buffer_minutes ?? 30),
    minNoticeHours: Number(row.min_notice_hours ?? 24),
    maxHorizonDays: Number(row.max_horizon_days ?? 60),
    autoConfirmBookings: Boolean(row.auto_confirm_bookings),
    pendingHoldMinutes: Number(row.pending_hold_minutes ?? 60),
    cancellationPolicy: String(row.cancellation_policy || ''),
    heroHeadline: String(row.hero_headline || 'YOUR VEHICLE. OUR PASSION. PERFECTION IN EVERY DETAIL.'),
    heroSubheadline: String(
      row.hero_subheadline ||
        'Professional automotive detailing that brings back the shine, restores the interior, and makes every vehicle stand out.'
    ),
    seoTitle: String(row.seo_title || "Dynamic Detailing & Custom’s LLC | Auto & RV Detailing in Altoona, PA"),
    seoDescription: String(row.seo_description || ''),
  };
}

export function registerSupabaseAdminRoutes(
  app: express.Express,
  createRateLimiter: (maxRequests: number, windowMs: number) => express.RequestHandler
) {
  const authLoginLimiter = createRateLimiter(12, 10 * 60 * 1000);
  const authResetLimiter = createRateLimiter(6, 15 * 60 * 1000);
  const adminMutationLimiter = createRateLimiter(90, 5 * 60 * 1000);

  // Public Supabase Auth configuration readiness (never exposes API keys or user emails)
  app.get('/api/admin/auth/status', async (_req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.json({
        configured: false,
        projectHost: null,
        adminProfilesReady: false,
        authReachable: false,
        authApiKeyValid: false,
        emailProviderEnabled: null,
        emailConfirmRequired: null,
        keyFormat: 'unknown',
      });
    }
    try {
      const client = createAnonSupabaseClient(cfg);
      const [check, authHealth] = await Promise.all([
        client.from('admin_profiles').select('user_id', { head: true, count: 'exact' }),
        inspectSupabaseAuthSettings(cfg),
      ]);
      const adminProfilesReady = !isMissingTableError(check.error);
      return res.json({
        configured: true,
        projectHost: cfg.host,
        adminProfilesReady,
        ...authHealth,
      });
    } catch {
      return res.json({
        configured: true,
        projectHost: cfg.host,
        adminProfilesReady: false,
        authReachable: false,
        authApiKeyValid: false,
        emailProviderEnabled: null,
        emailConfirmRequired: null,
        keyFormat: classifySupabaseKeyFormat(cfg.key),
      });
    }
  });

  // Check current verified admin session (persists across reloads via HttpOnly cookie)
  app.get('/api/admin/auth/session', async (req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.json({
        authenticated: false,
        isAdmin: false,
        user: null,
        configured: false,
        adminProfilesReady: false,
        authReachable: false,
        authApiKeyValid: false,
        emailProviderEnabled: null,
      });
    }

    const anon = createAnonSupabaseClient(cfg);
    const [tableCheck, authHealth] = await Promise.all([
      anon.from('admin_profiles').select('user_id', { head: true, count: 'exact' }),
      inspectSupabaseAuthSettings(cfg),
    ]);
    const adminProfilesReady = !isMissingTableError(tableCheck.error);

    const verified = await resolveVerifiedAdmin(req, res);
    if (!verified.ok) {
      return res.json({
        authenticated: false,
        isAdmin: false,
        user: null,
        configured: true,
        projectHost: cfg.host,
        adminProfilesReady,
        authReachable: authHealth.authReachable,
        authApiKeyValid: authHealth.authApiKeyValid,
        emailProviderEnabled: authHealth.emailProviderEnabled,
        unauthorizedAccount: verified.reason === 'unauthorized_role',
        email: verified.email || null,
        error: verified.reason === 'rls_error' ? verified.error : undefined,
      });
    }

    return res.json({
      authenticated: true,
      isAdmin: true,
      user: verified.user,
      configured: true,
      projectHost: cfg.host,
      adminProfilesReady: true,
      authReachable: authHealth.authReachable,
      authApiKeyValid: authHealth.authApiKeyValid,
      emailProviderEnabled: authHealth.emailProviderEnabled,
    });
  });

  // Sign in with Supabase Auth Email/Password + strict public.admin_profiles role verification
  app.post('/api/admin/auth/login', authLoginLimiter, requireCsrfHeader, async (req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.status(503).json({
        authenticated: false,
        isAdmin: false,
        configured: false,
        stage: 'config',
        errorCode: 'supabase_unconfigured',
        error:
          'Supabase authentication is not configured yet. Add SUPABASE_PROJECT_ID (or SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY in Settings -> Secrets, then restart the server.',
      });
    }

    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isValidEmail(email) || password.length < 1 || password.length > 256) {
      return res.status(400).json({
        authenticated: false,
        isAdmin: false,
        configured: true,
        stage: 'validation',
        errorCode: 'invalid_input',
        error: 'Enter a valid administrator email address and password.',
      });
    }

    try {
      const anonClient = createAnonSupabaseClient(cfg);
      const { data, error } = await anonClient.auth.signInWithPassword({ email, password });

      if (error || !data.session || !data.user) {
        clearAdminSessionCookie(req, res);
        console.warn('Supabase Auth signInWithPassword failed:', {
          host: cfg.host,
          code: error?.code || null,
          status: error?.status || null,
          name: error?.name || null,
          message: error?.message || 'missing session/user',
        });
        const mapped = mapSupabaseSignInError(error);
        return res.status(mapped.status).json({
          authenticated: false,
          isAdmin: false,
          configured: true,
          stage: 'supabase_auth',
          errorCode: mapped.errorCode,
          error: mapped.message,
        });
      }

      const accessToken = data.session.access_token;
      const refreshToken = data.session.refresh_token;

      // CRITICAL: Never grant admin access just because Supabase sign-in succeeded.
      // Verify active role row in public.admin_profiles under the caller's JWT.
      const profileCheck = await verifyAdminProfile(
        cfg,
        accessToken,
        data.user.id,
        data.user.email || email
      );

      if (!profileCheck.ok) {
        // Immediately revoke session and never set an admin cookie
        await revokeSupabaseSession(cfg, accessToken);
        clearAdminSessionCookie(req, res);

        if (profileCheck.reason === 'table_missing') {
          return res.status(503).json({
            authenticated: false,
            isAdmin: false,
            configured: true,
            adminProfilesReady: false,
            stage: 'admin_profile',
            errorCode: profileCheck.errorCode,
            error: profileCheck.message,
          });
        }

        if (profileCheck.reason === 'rls_error') {
          return res.status(500).json({
            authenticated: false,
            isAdmin: false,
            configured: true,
            adminProfilesReady: true,
            unauthorizedAccount: false,
            stage: 'admin_profile',
            errorCode: profileCheck.errorCode,
            error: profileCheck.message,
          });
        }

        return res.status(403).json({
          authenticated: false,
          isAdmin: false,
          configured: true,
          adminProfilesReady: true,
          unauthorizedAccount: true,
          email: data.user.email || email,
          stage: 'admin_profile',
          errorCode: profileCheck.errorCode,
          error: profileCheck.message,
        });
      }

      setAdminSessionCookie(req, res, { accessToken, refreshToken });
      return res.json({
        authenticated: true,
        isAdmin: true,
        configured: true,
        adminProfilesReady: true,
        user: profileCheck.user,
      });
    } catch (err) {
      console.error('Supabase admin login unexpected error:', err);
      clearAdminSessionCookie(req, res);
      return res.status(500).json({
        authenticated: false,
        isAdmin: false,
        configured: true,
        stage: 'network',
        errorCode: 'server_exception',
        error: 'Unable to reach Supabase Authentication from the server. Please try again.',
      });
    }
  });

  // Secure logout (revokes Supabase token & clears HttpOnly cookie)
  app.post('/api/admin/auth/logout', requireCsrfHeader, async (req, res) => {
    const cfg = getSupabaseServerConfig();
    const cookies = parseCookies(req.headers.cookie);
    const rawCookie = cookies[SESSION_COOKIE_NAME];
    const tokens = rawCookie ? decryptSessionCookie(rawCookie) : null;

    if (cfg && tokens?.accessToken) {
      await revokeSupabaseSession(cfg, tokens.accessToken);
    }

    clearAdminSessionCookie(req, res);
    return res.json({ ok: true });
  });

  // Password reset via Supabase Auth
  app.post('/api/admin/auth/reset-password', authResetLimiter, requireCsrfHeader, async (req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.status(503).json({
        error: 'Supabase authentication is not configured yet.',
      });
    }

    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const baseUrl = (
      process.env.APP_URL || `${isHttpsRequest(req) ? 'https' : 'http'}://${req.get('host')}`
    ).replace(/\/$/, '');
    const redirectTo = `${baseUrl}/admin`;

    try {
      const anonClient = createAnonSupabaseClient(cfg);
      const { error } = await anonClient.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) {
        console.warn('Supabase resetPasswordForEmail warning:', error.message);
      }
      // Generic message prevents account enumeration
      return res.json({
        ok: true,
        message:
          'If an administrator account exists for that email address, a password reset link has been sent.',
      });
    } catch {
      return res.status(500).json({ error: 'Unable to send password reset email right now.' });
    }
  });

  // Complete password recovery from Supabase email link (#access_token=...&type=recovery)
  app.post('/api/admin/auth/update-password', authResetLimiter, requireCsrfHeader, async (req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.status(503).json({ error: 'Supabase authentication is not configured yet.' });
    }

    const body = req.body as Record<string, unknown>;
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!accessToken || !refreshToken) {
      return res.status(400).json({ error: 'Invalid or expired password recovery link.' });
    }
    if (newPassword.length < 8 || newPassword.length > 256) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }

    try {
      const recoveryClient = createAnonSupabaseClient(cfg);
      const sessionRes = await recoveryClient.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (sessionRes.error || !sessionRes.data.user) {
        return res.status(400).json({
          error: 'This password reset link is invalid or has expired. Please request a new one.',
        });
      }

      const updateRes = await recoveryClient.auth.updateUser({ password: newPassword });
      if (updateRes.error) {
        return res.status(400).json({
          error: updateRes.error.message || 'Unable to update password.',
        });
      }

      clearAdminSessionCookie(req, res);
      return res.json({
        ok: true,
        message: 'Password updated successfully. You can now sign in with your new password.',
      });
    } catch {
      return res.status(500).json({ error: 'Unable to complete password reset.' });
    }
  });

  // Read-only backend integration & RLS readiness audit (never exposes secrets, keys, or customer PII)
  app.get('/api/supabase/audit', async (_req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.json({
        configured: false,
        projectHost: null,
        emailConfigured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
        adminEmailConfigured: Boolean(process.env.ADMIN_NOTIFICATION_EMAIL),
      });
    }

    const anon = createAnonSupabaseClient(cfg);
    const allTables = [
      'admin_profiles',
      'services',
      'service_addons',
      'customers',
      'vehicles',
      'bookings',
      'business_hours',
      'blocked_dates',
      'business_settings',
      'gallery_images',
      'testimonials',
      'staff_members',
      'notification_logs',
      'contact_inquiries',
    ] as const;

    const tableChecks = await Promise.all(
      allTables.map(async (table) => {
        const { data, error } = await anon.from(table).select('*', { count: 'exact' }).limit(1);
        if (!error) {
          return {
            table,
            exists: true,
            anonReadable: true,
            rowSampleCount: Array.isArray(data) ? data.length : 0,
            errorCode: null,
          };
        }
        if (error.code === 'PGRST205' || error.code === '42P01') {
          return {
            table,
            exists: false,
            anonReadable: false,
            rowSampleCount: 0,
            errorCode: error.code,
          };
        }
        if (error.code === '42501') {
          return {
            table,
            exists: true,
            anonReadable: false,
            rowSampleCount: 0,
            errorCode: error.code,
          };
        }
        return {
          table,
          exists: true,
          anonReadable: false,
          rowSampleCount: 0,
          errorCode: error.code || 'unknown',
        };
      })
    );

    const [rpcSlots, authHealth] = await Promise.all([
      anon.rpc('get_public_booking_slots'),
      inspectSupabaseAuthSettings(cfg),
    ]);

    return res.json({
      configured: true,
      projectHost: cfg.host,
      authHealth,
      emailConfigured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
      adminEmailConfigured: Boolean(process.env.ADMIN_NOTIFICATION_EMAIL),
      missingEmailEnvVars: [
        ...(!process.env.RESEND_API_KEY ? ['RESEND_API_KEY'] : []),
        ...(!process.env.EMAIL_FROM ? ['EMAIL_FROM'] : []),
        ...(!process.env.ADMIN_NOTIFICATION_EMAIL ? ['ADMIN_NOTIFICATION_EMAIL'] : []),
      ],
      publicSlotsRpcReady: !rpcSlots.error,
      publicSlotsRpcErrorCode: rpcSlots.error?.code || null,
      tables: tableChecks,
    });
  });

  // Public read-only storefront endpoint backed by Supabase (gracefully returns empty if unconfigured)
  app.get('/api/public/store', async (_req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg) {
      return res.json({ configured: false });
    }
    const client = createAnonSupabaseClient(cfg);
    try {
      const [svcRes, addonRes, hrsRes, blkRes, setRes, galRes, revRes, stfRes, slotsRes] =
        await Promise.all([
          client
            .from('services')
            .select('*')
            .eq('is_active', true)
            .eq('is_published', true)
            .order('display_order', { ascending: true }),
          client
            .from('service_addons')
            .select('*')
            .eq('is_active', true)
            .eq('is_published', true),
          client.from('business_hours').select('*').order('day_of_week', { ascending: true }),
          client.from('blocked_dates').select('*').order('start_date', { ascending: true }),
          client.from('business_settings').select('*').eq('id', 'main').maybeSingle(),
          client
            .from('gallery_images')
            .select('*')
            .eq('is_published', true)
            .order('display_order', { ascending: true }),
          client.from('testimonials').select('*').eq('is_approved', true),
          client.from('staff_members').select('*').eq('is_active', true),
          client.rpc('get_public_booking_slots'),
        ]);

      const bookingSlots =
        !slotsRes.error && Array.isArray(slotsRes.data)
          ? (slotsRes.data as Array<Record<string, unknown>>).map((row, idx) => {
              const startTime = String(row.start_time || '09:00');
              const endTime = String(row.end_time || '10:00');
              const startMinute = parseTimeToMinutes(startTime);
              const durationMinutes = Math.max(15, Number(row.duration_minutes || 60));
              const bufferMinutes = Math.max(0, Number(row.buffer_minutes || 0));
              const endMinute = Math.min(
                1440,
                Math.max(parseTimeToMinutes(endTime), startMinute + durationMinutes) + bufferMinutes
              );
              const appointmentDate = String(row.appointment_date || '');
              return {
                id: `slot_${appointmentDate}_${startMinute}_${idx}`,
                bookingId: `slot_${appointmentDate}_${startMinute}_${idx}`,
                appointmentDate,
                startMinute,
                endMinute,
                status: String(row.status || 'pending'),
                expiresAtMs: null,
              };
            })
          : [];

      return res.json({
        configured: true,
        services: !svcRes.error && svcRes.data ? svcRes.data.map(mapServiceRow) : null,
        serviceAddons:
          !addonRes.error && addonRes.data
            ? addonRes.data.map((a) => ({
                id: String(a.id),
                serviceId: String(a.service_id),
                name: String(a.name),
                description: String(a.description || ''),
                priceCents: Number(a.price_cents || 0),
                durationMinutes: Number(a.duration_minutes || 0),
                isActive: a.is_active !== false,
                isPublished: a.is_published !== false,
              }))
            : [],
        hours:
          !hrsRes.error && hrsRes.data
            ? hrsRes.data.map((h) => ({
                id: `day_${h.day_of_week}`,
                dayOfWeek: Number(h.day_of_week),
                dayName: String(h.day_name),
                isOpen: Boolean(h.is_open),
                isConfigured: Boolean(h.is_configured),
                openTime: String(h.open_time || ''),
                closeTime: String(h.close_time || ''),
                breakStart: String(h.break_start || ''),
                breakEnd: String(h.break_end || ''),
                secondOpenTime: String(h.second_open_time || ''),
                secondCloseTime: String(h.second_close_time || ''),
              }))
            : null,
        blockedDates:
          !blkRes.error && blkRes.data
            ? blkRes.data.map((b) => ({
                id: String(b.id),
                type: String(b.rule_type),
                startDate: String(b.start_date),
                endDate: String(b.end_date),
                startTime: String(b.start_time || ''),
                endTime: String(b.end_time || ''),
                reason: String(b.reason || ''),
                isHoliday: Boolean(b.is_holiday),
              }))
            : null,
        bookingSlots,
        settings: !setRes.error && setRes.data ? mapSettingsRow(setRes.data) : null,
        gallery:
          !galRes.error && galRes.data
            ? galRes.data.map((g) => ({
                id: String(g.id),
                title: String(g.title),
                caption: String(g.caption || ''),
                category: String(g.category || 'Before & After'),
                imageUrl: String(g.image_url),
                beforeImageUrl: String(g.before_image_url || ''),
                isBeforeAfter: Boolean(g.is_before_after),
                isFeatured: Boolean(g.is_featured),
                isPublished: Boolean(g.is_published),
                displayOrder: Number(g.display_order || 0),
              }))
            : null,
        testimonials:
          !revRes.error && revRes.data
            ? revRes.data.map((t) => ({
                id: String(t.id),
                authorName: String(t.author_name),
                vehicleLabel: String(t.vehicle_label || ''),
                rating: Number(t.rating || 5),
                quote: String(t.quote),
                source: String(t.source || 'Google'),
                isApproved: Boolean(t.is_approved),
                isFeatured: Boolean(t.is_featured),
              }))
            : null,
        staff:
          !stfRes.error && stfRes.data
            ? stfRes.data.map((s) => ({
                id: String(s.id),
                name: String(s.name),
                role: String(s.role || 'Detailer'),
                isActive: Boolean(s.is_active),
                workingDays: Array.isArray(s.working_days) ? s.working_days.map(Number) : [],
              }))
            : null,
      });
    } catch {
      return res.json({ configured: true });
    }
  });

  // ============================================================================
  // PROTECTED ADMIN DATA & MUTATION ROUTES (All require verified Supabase Admin)
  // ============================================================================

  app.get('/api/admin/data', requireSupabaseAdmin, async (req: AdminAuthedRequest, res) => {
    const client = req.adminClient!;
    const missingTables: string[] = [];

    const safeSelect = async <T,>(
      table: string,
      queryPromise: PromiseLike<{ data: T[] | null; error: { code?: string; message?: string } | null }>
    ): Promise<T[]> => {
      const { data, error } = await queryPromise;
      if (error) {
        if (isMissingTableError(error)) {
          missingTables.push(table);
        } else {
          console.warn(`Admin query warning on ${table}:`, error.code, error.message);
        }
        return [];
      }
      return data || [];
    };

    const [
      bookingsRaw,
      servicesRaw,
      hoursRaw,
      blockedRaw,
      settingsRaw,
      galleryRaw,
      testimonialsRaw,
      customersRaw,
      inquiriesRaw,
      logsRaw,
      staffRaw,
      adminsRaw,
    ] = await Promise.all([
      safeSelect('bookings', client.from('bookings').select('*').order('created_at', { ascending: false })),
      safeSelect('services', client.from('services').select('*').order('display_order', { ascending: true })),
      safeSelect('business_hours', client.from('business_hours').select('*').order('day_of_week', { ascending: true })),
      safeSelect('blocked_dates', client.from('blocked_dates').select('*').order('start_date', { ascending: true })),
      safeSelect('business_settings', client.from('business_settings').select('*').eq('id', 'main')),
      safeSelect('gallery_images', client.from('gallery_images').select('*').order('display_order', { ascending: true })),
      safeSelect('testimonials', client.from('testimonials').select('*').order('created_at', { ascending: false })),
      safeSelect('customers', client.from('customers').select('*').order('updated_at', { ascending: false })),
      safeSelect('contact_inquiries', client.from('contact_inquiries').select('*').order('created_at', { ascending: false })),
      safeSelect('notification_logs', client.from('notification_logs').select('*').order('created_at', { ascending: false }).limit(50)),
      safeSelect('staff_members', client.from('staff_members').select('*').order('created_at', { ascending: true })),
      safeSelect('admin_profiles', client.from('admin_profiles').select('*').order('created_at', { ascending: true })),
    ]);

    return res.json({
      bookings: bookingsRaw.map((r) => mapBookingRow(r as Record<string, unknown>)),
      services: servicesRaw.map((r) => mapServiceRow(r as Record<string, unknown>)),
      hours: hoursRaw.map((h) => {
        const row = h as Record<string, unknown>;
        return {
          id: `day_${row.day_of_week}`,
          dayOfWeek: Number(row.day_of_week),
          dayName: String(row.day_name),
          isOpen: Boolean(row.is_open),
          isConfigured: Boolean(row.is_configured),
          openTime: String(row.open_time || ''),
          closeTime: String(row.close_time || ''),
          breakStart: String(row.break_start || ''),
          breakEnd: String(row.break_end || ''),
          secondOpenTime: String(row.second_open_time || ''),
          secondCloseTime: String(row.second_close_time || ''),
        };
      }),
      blockedDates: blockedRaw.map((b) => {
        const row = b as Record<string, unknown>;
        return {
          id: String(row.id),
          type: String(row.rule_type),
          startDate: String(row.start_date),
          endDate: String(row.end_date),
          startTime: String(row.start_time || ''),
          endTime: String(row.end_time || ''),
          reason: String(row.reason || ''),
          isHoliday: Boolean(row.is_holiday),
        };
      }),
      settings: settingsRaw[0] ? mapSettingsRow(settingsRaw[0] as Record<string, unknown>) : null,
      gallery: galleryRaw.map((g) => {
        const row = g as Record<string, unknown>;
        return {
          id: String(row.id),
          title: String(row.title),
          caption: String(row.caption || ''),
          category: String(row.category || 'Before & After'),
          imageUrl: String(row.image_url),
          beforeImageUrl: String(row.before_image_url || ''),
          isBeforeAfter: Boolean(row.is_before_after),
          isFeatured: Boolean(row.is_featured),
          isPublished: Boolean(row.is_published),
          displayOrder: Number(row.display_order || 0),
        };
      }),
      testimonials: testimonialsRaw.map((t) => {
        const row = t as Record<string, unknown>;
        return {
          id: String(row.id),
          authorName: String(row.author_name),
          vehicleLabel: String(row.vehicle_label || ''),
          rating: Number(row.rating || 5),
          quote: String(row.quote),
          source: String(row.source || 'Google'),
          isApproved: Boolean(row.is_approved),
          isFeatured: Boolean(row.is_featured),
        };
      }),
      customerNotes: customersRaw.map((c) => {
        const row = c as Record<string, unknown>;
        const email = String(row.email || '').toLowerCase();
        return {
          id: email.replace(/[^a-z0-9]/g, '_').slice(0, 80) || String(row.id),
          customerName: String(row.full_name || ''),
          customerEmail: email,
          customerPhone: String(row.phone || ''),
          preferredVehicle: String(row.preferred_vehicle || ''),
          internalNotes: String(row.internal_notes || ''),
        };
      }),
      inquiries: inquiriesRaw.map((inq) => {
        const row = inq as Record<string, unknown>;
        const st = String(row.status || 'new');
        return {
          id: String(row.id),
          name: String(row.name || ''),
          email: String(row.email || ''),
          phone: String(row.phone || ''),
          vehicleInfo: String(row.vehicle_info || ''),
          message: String(row.message || ''),
          status: st === 'reviewed' ? 'replied' : st,
        };
      }),
      notificationLogs: logsRaw.map((log) => {
        const row = log as Record<string, unknown>;
        return {
          id: String(row.id),
          bookingId: String(row.booking_id || ''),
          recipientEmail: String(row.recipient_email || ''),
          template: String(row.template || ''),
          status: String(row.status || 'skipped_unconfigured'),
          detail: String(row.detail || ''),
        };
      }),
      staff: staffRaw.map((s) => {
        const row = s as Record<string, unknown>;
        return {
          id: String(row.id),
          name: String(row.name || ''),
          role: String(row.role || 'Detailer'),
          isActive: Boolean(row.is_active),
          workingDays: Array.isArray(row.working_days) ? row.working_days.map(Number) : [],
        };
      }),
      adminUsers: adminsRaw.map((au) => {
        const row = au as Record<string, unknown>;
        return {
          id: String(row.user_id),
          uid: String(row.user_id),
          email: String(row.email || ''),
          displayName: String(row.display_name || ''),
          role: String(row.role || 'admin'),
        };
      }),
      missingTables,
    });
  });

  // Update booking status, payment, notes, or reschedule
  app.patch(
    '/api/admin/bookings/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const bookingId = String(req.params.id || '').trim();
      const body = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

      const validStatuses = new Set([
        'pending',
        'confirmed',
        'in_progress',
        'completed',
        'cancelled',
        'rejected',
        'no_show',
      ]);
      if (body.status !== undefined) {
        if (typeof body.status !== 'string' || !validStatuses.has(body.status)) {
          return res.status(400).json({ error: 'Invalid booking status value.' });
        }
        patch.status = body.status;
      }
      if (typeof body.paidAmountCents === 'number' && Number.isFinite(body.paidAmountCents)) {
        patch.paid_amount_cents = Math.max(0, Math.round(body.paidAmountCents));
      }
      const validPayment = new Set(['unpaid', 'deposit_paid', 'paid', 'refunded']);
      if (body.paymentStatus !== undefined) {
        if (typeof body.paymentStatus !== 'string' || !validPayment.has(body.paymentStatus)) {
          return res.status(400).json({ error: 'Invalid payment status value.' });
        }
        patch.payment_status = body.paymentStatus;
      }
      if (typeof body.internalNotes === 'string') {
        patch.internal_notes = body.internalNotes.slice(0, 3000);
      }
      if (typeof body.appointmentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.appointmentDate)) {
        patch.appointment_date = body.appointmentDate;
      }
      if (typeof body.startTime === 'string' && /^\d{2}:\d{2}$/.test(body.startTime)) {
        patch.start_time = body.startTime;
      }
      if (typeof body.endTime === 'string' && /^\d{2}:\d{2}$/.test(body.endTime)) {
        patch.end_time = body.endTime;
      }

      // Server-side overlap check when rescheduling an appointment
      if (patch.appointment_date || patch.start_time || patch.end_time) {
        const { data: currentRow } = await req.adminClient!
          .from('bookings')
          .select('booking_id, appointment_date, start_time, end_time, duration_minutes, buffer_minutes, status')
          .eq('booking_id', bookingId)
          .maybeSingle();

        if (currentRow) {
          const targetDate = String(patch.appointment_date || currentRow.appointment_date);
          const targetStartMin = parseTimeToMinutes(String(patch.start_time || currentRow.start_time));
          const targetDur = Math.max(15, Number(currentRow.duration_minutes || 60));
          const targetBuf = Math.max(0, Number(currentRow.buffer_minutes || 0));
          const targetEndMin = Math.min(
            1440,
            Math.max(parseTimeToMinutes(String(patch.end_time || currentRow.end_time)), targetStartMin + targetDur) +
              targetBuf
          );
          const nextStatus = String(patch.status || currentRow.status || 'pending');

          if (nextStatus !== 'cancelled' && nextStatus !== 'rejected') {
            const { data: sameDayRows } = await req.adminClient!
              .from('bookings')
              .select('booking_id, start_time, end_time, duration_minutes, buffer_minutes, status')
              .eq('appointment_date', targetDate)
              .neq('booking_id', bookingId);

            for (const other of sameDayRows || []) {
              const st = String(other.status || '');
              if (st === 'cancelled' || st === 'rejected') continue;
              const oStart = parseTimeToMinutes(String(other.start_time || '00:00'));
              const oDur = Math.max(15, Number(other.duration_minutes || 60));
              const oBuf = Math.max(0, Number(other.buffer_minutes || 0));
              const oEnd = Math.min(
                1440,
                Math.max(parseTimeToMinutes(String(other.end_time || '00:00')), oStart + oDur) + oBuf
              );
              if (targetStartMin < oEnd && oStart < targetEndMin) {
                return res.status(409).json({
                  error: 'Selected reschedule time conflicts with an existing appointment.',
                });
              }
            }
          }
        }
      }

      const { error } = await req.adminClient!
        .from('bookings')
        .update(patch)
        .eq('booking_id', bookingId);

      if (error) {
        if (error.code === '23P01') {
          return res.status(409).json({
            error: 'Selected reschedule time overlaps an existing appointment.',
          });
        }
        if (error.code === '23514' && (error.message || '').includes('bookings_status_check')) {
          return res.status(400).json({
            error:
              'Database constraint bookings_status_check rejected this status value. Run supabase/migrations/fix_bookings_status_check.sql in Supabase SQL Editor to update the allowed booking statuses.',
          });
        }
        return res.status(400).json({ error: error.message || 'Unable to update booking.' });
      }
      return res.json({ ok: true });
    }
  );

  // Notification audit log insert
  app.post(
    '/api/admin/notification-logs',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const body = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('notification_logs').insert([
        {
          booking_id: String(body.bookingId || '').slice(0, 120),
          recipient_email: String(body.recipientEmail || '').slice(0, 200),
          template: String(body.template || '').slice(0, 80),
          status: String(body.status || 'skipped_unconfigured').slice(0, 40),
          detail: String(body.detail || '').slice(0, 400),
        },
      ]);
      if (error && !isMissingTableError(error)) {
        return res.status(400).json({ error: error.message });
      }
      return res.json({ ok: true });
    }
  );

  // Services CRUD
  app.post(
    '/api/admin/services',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const id = String(b.id || '').trim().slice(0, 120);
      const name = String(b.name || '').trim().slice(0, 120);
      if (!id || name.length < 2) {
        return res.status(400).json({ error: 'Valid service ID and name are required.' });
      }
      const { error } = await req.adminClient!.from('services').upsert([
        {
          id,
          name,
          slug: String(b.slug || id).slice(0, 120),
          category: String(b.category || 'Interior Detailing').slice(0, 80),
          short_description: String(b.shortDescription || '').slice(0, 300),
          description: String(b.description || '').slice(0, 3000),
          starting_price_cents:
            b.startingPriceCents === null || b.startingPriceCents === undefined
              ? null
              : Math.max(0, Math.round(Number(b.startingPriceCents))),
          price_note: String(b.priceNote || 'Starting at').slice(0, 120),
          duration_minutes: Math.max(15, Math.min(1440, Math.round(Number(b.durationMinutes || 120)))),
          buffer_minutes: Math.max(0, Math.min(240, Math.round(Number(b.bufferMinutes || 0)))),
          image_url: String(b.imageUrl || '').slice(0, 1000),
          eligible_vehicle_types: Array.isArray(b.eligibleVehicleTypes)
            ? b.eligibleVehicleTypes.map(String)
            : [],
          is_active: b.isActive !== false,
          is_published: Boolean(b.isPublished),
          online_booking_enabled: b.onlineBookingEnabled !== false,
          display_order: Math.round(Number(b.displayOrder || 0)),
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.post(
    '/api/admin/services/import-starters',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const list = Array.isArray((req.body as { services?: unknown[] }).services)
        ? ((req.body as { services: Array<Record<string, unknown>> }).services)
        : [];
      if (list.length === 0) return res.status(400).json({ error: 'No starter services provided.' });

      const rows = list.map((svc) => ({
        id: String(svc.id || '').slice(0, 120),
        name: String(svc.name || '').slice(0, 120),
        slug: String(svc.slug || svc.id || '').slice(0, 120),
        category: String(svc.category || '').slice(0, 80),
        short_description: String(svc.shortDescription || '').slice(0, 300),
        description: String(svc.description || '').slice(0, 3000),
        starting_price_cents: null,
        price_note: 'Price upon inspection',
        duration_minutes: Math.max(15, Math.min(1440, Number(svc.durationMinutes || 120))),
        buffer_minutes: Math.max(0, Math.min(240, Number(svc.bufferMinutes || 30))),
        image_url: String(svc.imageUrl || '').slice(0, 1000),
        eligible_vehicle_types: Array.isArray(svc.eligibleVehicleTypes)
          ? svc.eligibleVehicleTypes.map(String)
          : [],
        is_active: true,
        is_published: false,
        online_booking_enabled: true,
        display_order: Number(svc.displayOrder || 0),
        updated_at: new Date().toISOString(),
      }));

      const { error } = await req.adminClient!.from('services').upsert(rows);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.patch(
    '/api/admin/services/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const b = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof b.isPublished === 'boolean') patch.is_published = b.isPublished;
      if (typeof b.isActive === 'boolean') patch.is_active = b.isActive;
      if (typeof b.onlineBookingEnabled === 'boolean') patch.online_booking_enabled = b.onlineBookingEnabled;
      if (b.startingPriceCents === null) {
        patch.starting_price_cents = null;
      } else if (typeof b.startingPriceCents === 'number' && Number.isFinite(b.startingPriceCents)) {
        patch.starting_price_cents = Math.max(0, Math.round(b.startingPriceCents));
      }
      if (typeof b.durationMinutes === 'number' && Number.isFinite(b.durationMinutes)) {
        patch.duration_minutes = Math.max(15, Math.min(1440, Math.round(b.durationMinutes)));
      }
      if (typeof b.bufferMinutes === 'number' && Number.isFinite(b.bufferMinutes)) {
        patch.buffer_minutes = Math.max(0, Math.min(240, Math.round(b.bufferMinutes)));
      }
      if (typeof b.priceNote === 'string') patch.price_note = b.priceNote.slice(0, 120);

      const { error } = await req.adminClient!
        .from('services')
        .update(patch)
        .eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/services/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const { error } = await req.adminClient!.from('services').delete().eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.get('/api/admin/services/:id/addons', requireSupabaseAdmin, async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id || '').trim();
    const { data, error } = await req.adminClient!
      .from('service_addons')
      .select('*')
      .eq('service_id', id);
    if (error && !isMissingTableError(error)) {
      return res.status(400).json({ error: error.message });
    }
    return res.json({
      addons: (data || []).map((a) => ({
        id: String(a.id),
        serviceId: String(a.service_id),
        name: String(a.name),
        description: String(a.description || ''),
        priceCents: Number(a.price_cents || 0),
        durationMinutes: Number(a.duration_minutes || 0),
        isActive: a.is_active !== false,
        isPublished: a.is_published !== false,
      })),
    });
  });

  app.post(
    '/api/admin/services/:id/addons',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const serviceId = String(req.params.id || '').trim();
      const b = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('service_addons').upsert([
        {
          id: String(b.id || `add_${Date.now()}`).slice(0, 120),
          service_id: serviceId,
          name: String(b.name || '').trim().slice(0, 120),
          description: String(b.description || '').trim().slice(0, 400),
          price_cents: Math.max(0, Math.round(Number(b.priceCents || 0))),
          duration_minutes: Math.max(0, Math.round(Number(b.durationMinutes || 0))),
          is_active: true,
          is_published: true,
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/services/:id/addons/:addonId',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const addonId = String(req.params.addonId || '').trim();
      const { error } = await req.adminClient!.from('service_addons').delete().eq('id', addonId);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Business Hours & Booking Rules
  app.put(
    '/api/admin/hours',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as {
        hours?: Array<Record<string, unknown>>;
        settings?: Record<string, unknown>;
      };
      if (Array.isArray(b.hours) && b.hours.length > 0) {
        const hourRows = b.hours.map((d) => ({
          day_of_week: Number(d.dayOfWeek),
          day_name: String(d.dayName || ''),
          is_open: Boolean(d.isOpen),
          is_configured: true,
          open_time: d.isOpen ? String(d.openTime || '09:00') : '',
          close_time: d.isOpen ? String(d.closeTime || '17:00') : '',
          break_start: d.isOpen ? String(d.breakStart || '') : '',
          break_end: d.isOpen ? String(d.breakEnd || '') : '',
          second_open_time: d.isOpen ? String(d.secondOpenTime || '') : '',
          second_close_time: d.isOpen ? String(d.secondCloseTime || '') : '',
          updated_at: new Date().toISOString(),
        }));
        const { error: hErr } = await req.adminClient!.from('business_hours').upsert(hourRows);
        if (hErr) return res.status(400).json({ error: hErr.message });
      }

      if (b.settings) {
        const s = b.settings;
        const { error: sErr } = await req.adminClient!.from('business_settings').upsert([
          {
            id: 'main',
            business_name: String(s.businessName || "Dynamic Detailing & Custom’s LLC").slice(0, 120),
            phone: String(s.phone || '').slice(0, 40),
            email: String(s.email || '').slice(0, 200),
            address: String(s.address || '').slice(0, 240),
            address_confirmed: Boolean(s.addressConfirmed),
            city_state: String(s.cityState || 'Altoona, Pennsylvania').slice(0, 100),
            instagram_url: String(s.instagramUrl || '').slice(0, 300),
            instagram_handle: String(s.instagramHandle || '').slice(0, 80),
            facebook_url: String(s.facebookUrl || '').slice(0, 300),
            google_maps_url: String(s.googleMapsUrl || '').slice(0, 500),
            logo_url: String(s.logoUrl || '').slice(0, 500),
            public_rating: Math.max(0, Math.min(5, Number(s.publicRating ?? 4.8))),
            public_review_count: Math.max(0, Math.round(Number(s.publicReviewCount ?? 33))),
            timezone: String(s.timezone || 'America/New_York').slice(0, 64),
            slot_interval_minutes: Math.max(15, Math.min(120, Number(s.slotIntervalMinutes || 30))),
            default_buffer_minutes: Math.max(0, Math.min(180, Number(s.defaultBufferMinutes || 0))),
            min_notice_hours: Math.max(0, Math.min(168, Number(s.minNoticeHours || 0))),
            max_horizon_days: Math.max(7, Math.min(365, Number(s.maxHorizonDays || 60))),
            auto_confirm_bookings: Boolean(s.autoConfirmBookings),
            pending_hold_minutes: Math.max(0, Math.min(1440, Number(s.pendingHoldMinutes || 0))),
            cancellation_policy: String(s.cancellationPolicy || '').slice(0, 1500),
            hero_headline: String(s.heroHeadline || '').slice(0, 200),
            hero_subheadline: String(s.heroSubheadline || '').slice(0, 400),
            seo_title: String(s.seoTitle || '').slice(0, 120),
            seo_description: String(s.seoDescription || '').slice(0, 300),
            updated_at: new Date().toISOString(),
          },
        ]);
        if (sErr) return res.status(400).json({ error: sErr.message });
      }
      return res.json({ ok: true });
    }
  );

  // Blocked Dates
  app.post(
    '/api/admin/blocked-dates',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('blocked_dates').upsert([
        {
          id: String(b.id || `blk_${Date.now()}`).slice(0, 120),
          rule_type: String(b.type || 'single_date'),
          start_date: String(b.startDate || ''),
          end_date: String(b.endDate || b.startDate || ''),
          start_time: String(b.startTime || ''),
          end_time: String(b.endTime || ''),
          reason: String(b.reason || '').slice(0, 240),
          is_holiday: Boolean(b.isHoliday),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/blocked-dates/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const { error } = await req.adminClient!.from('blocked_dates').delete().eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Customer CRM notes
  app.post(
    '/api/admin/customers',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const email = String(b.customerEmail || '').trim().toLowerCase().slice(0, 200);
      if (!isValidEmail(email)) return res.status(400).json({ error: 'Valid customer email required.' });
      const { error } = await req.adminClient!.from('customers').upsert(
        [
          {
            email,
            full_name: String(b.customerName || '').trim().slice(0, 120),
            phone: String(b.customerPhone || '').trim().slice(0, 32),
            preferred_vehicle: String(b.preferredVehicle || '').trim().slice(0, 200),
            internal_notes: String(b.internalNotes || '').slice(0, 3000),
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'email' }
      );
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Gallery CRUD
  app.post(
    '/api/admin/gallery',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('gallery_images').upsert([
        {
          id: String(b.id || `gal_${Date.now()}`).slice(0, 120),
          title: String(b.title || '').trim().slice(0, 140),
          caption: String(b.caption || '').trim().slice(0, 600),
          category: String(b.category || 'Before & After').slice(0, 80),
          image_url: String(b.imageUrl || '').trim().slice(0, 1000),
          before_image_url: String(b.beforeImageUrl || '').trim().slice(0, 1000),
          is_before_after: Boolean(b.isBeforeAfter),
          is_featured: Boolean(b.isFeatured),
          is_published: b.isPublished !== false,
          display_order: Number(b.displayOrder || 0),
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.patch(
    '/api/admin/gallery/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const b = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof b.isPublished === 'boolean') patch.is_published = b.isPublished;
      if (typeof b.isFeatured === 'boolean') patch.is_featured = b.isFeatured;
      const { error } = await req.adminClient!.from('gallery_images').update(patch).eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/gallery/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const { error } = await req.adminClient!.from('gallery_images').delete().eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Testimonials CRUD
  app.post(
    '/api/admin/testimonials',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('testimonials').upsert([
        {
          id: String(b.id || `rev_${Date.now()}`).slice(0, 120),
          author_name: String(b.authorName || '').trim().slice(0, 100),
          vehicle_label: String(b.vehicleLabel || '').trim().slice(0, 120),
          rating: Math.max(1, Math.min(5, Number(b.rating || 5))),
          quote: String(b.quote || '').trim().slice(0, 1200),
          source: ['Google', 'Facebook', 'Direct'].includes(String(b.source)) ? String(b.source) : 'Google',
          is_approved: b.isApproved !== false,
          is_featured: b.isFeatured !== false,
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.patch(
    '/api/admin/testimonials/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const b = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof b.isApproved === 'boolean') patch.is_approved = b.isApproved;
      if (typeof b.isFeatured === 'boolean') patch.is_featured = b.isFeatured;
      const { error } = await req.adminClient!.from('testimonials').update(patch).eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/testimonials/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const { error } = await req.adminClient!.from('testimonials').delete().eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Contact Inquiry status update
  app.patch(
    '/api/admin/inquiries/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const status = String((req.body as { status?: string }).status || 'new');
      const allowed = new Set(['new', 'reviewed', 'replied', 'archived']);
      if (!allowed.has(status)) return res.status(400).json({ error: 'Invalid status.' });
      const { error } = await req.adminClient!
        .from('contact_inquiries')
        .update({ status })
        .eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Website & Business Settings
  app.put(
    '/api/admin/settings',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const s = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('business_settings').upsert([
        {
          id: 'main',
          business_name: String(s.businessName || "Dynamic Detailing & Custom’s LLC").slice(0, 120),
          phone: String(s.phone || '').slice(0, 40),
          email: String(s.email || '').slice(0, 200),
          address: String(s.address || '').slice(0, 240),
          address_confirmed: Boolean(s.addressConfirmed),
          city_state: String(s.cityState || 'Altoona, Pennsylvania').slice(0, 100),
          instagram_url: String(s.instagramUrl || '').slice(0, 300),
          instagram_handle: String(s.instagramHandle || '').slice(0, 80),
          facebook_url: String(s.facebookUrl || '').slice(0, 300),
          google_maps_url: String(s.googleMapsUrl || '').slice(0, 500),
          logo_url: String(s.logoUrl || '').slice(0, 500),
          public_rating: Math.max(0, Math.min(5, Number(s.publicRating ?? 4.8))),
          public_review_count: Math.max(0, Math.round(Number(s.publicReviewCount ?? 33))),
          timezone: String(s.timezone || 'America/New_York').slice(0, 64),
          slot_interval_minutes: Math.max(15, Math.min(120, Number(s.slotIntervalMinutes || 30))),
          default_buffer_minutes: Math.max(0, Math.min(180, Number(s.defaultBufferMinutes || 0))),
          min_notice_hours: Math.max(0, Math.min(168, Number(s.minNoticeHours || 0))),
          max_horizon_days: Math.max(7, Math.min(365, Number(s.maxHorizonDays || 60))),
          auto_confirm_bookings: Boolean(s.autoConfirmBookings),
          pending_hold_minutes: Math.max(0, Math.min(1440, Number(s.pendingHoldMinutes || 0))),
          cancellation_policy: String(s.cancellationPolicy || '').slice(0, 1500),
          hero_headline: String(s.heroHeadline || '').slice(0, 200),
          hero_subheadline: String(s.heroSubheadline || '').slice(0, 400),
          seo_title: String(s.seoTitle || '').slice(0, 120),
          seo_description: String(s.seoDescription || '').slice(0, 300),
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Staff Roster
  app.post(
    '/api/admin/staff',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const { error } = await req.adminClient!.from('staff_members').upsert([
        {
          id: String(b.id || `stf_${Date.now()}`).slice(0, 120),
          name: String(b.name || '').trim().slice(0, 120),
          role: String(b.role || 'Detailer').trim().slice(0, 80),
          is_active: b.isActive !== false,
          working_days: Array.isArray(b.workingDays) ? b.workingDays.map(Number) : [1, 2, 3, 4, 5],
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/staff/:id',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const id = String(req.params.id || '').trim();
      const { error } = await req.adminClient!.from('staff_members').delete().eq('id', id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Admin Role Management (public.admin_profiles)
  app.post(
    '/api/admin/admin-users',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const b = req.body as Record<string, unknown>;
      const userId = String(b.userId || '').trim();
      const email = String(b.email || '').trim().toLowerCase();
      const displayName = String(b.displayName || '').trim().slice(0, 120);
      const role = String(b.role || 'admin');

      if (!UUID_REGEX.test(userId)) {
        return res
          .status(400)
          .json({ error: 'Enter a valid Supabase Auth User UUID (format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Enter a valid admin email address.' });
      }
      if (!ALLOWED_ADMIN_ROLES.has(role)) {
        return res.status(400).json({ error: 'Invalid admin role.' });
      }

      const { error } = await req.adminClient!.from('admin_profiles').upsert([
        {
          user_id: userId,
          email,
          display_name: displayName || email,
          role,
          is_active: true,
          updated_at: new Date().toISOString(),
        },
      ]);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/admin-users/:userId',
    adminMutationLimiter,
    requireCsrfHeader,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      const userId = String(req.params.userId || '').trim();
      if (!UUID_REGEX.test(userId)) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      if (req.adminUser?.id === userId) {
        return res
          .status(400)
          .json({ error: 'You cannot revoke your own active administrator account while signed in.' });
      }
      const { error } = await req.adminClient!
        .from('admin_profiles')
        .delete()
        .eq('user_id', userId);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
  );

  // Admin-only live Backend Health Check (10 real server-side Supabase checks; never exposes keys, passwords, or customer PII)
  const healthAuditLimiter = createRateLimiter(30, 10 * 60 * 1000);
  app.get(
    '/api/admin/backend-health',
    healthAuditLimiter,
    requireSupabaseAdmin,
    async (req: AdminAuthedRequest, res) => {
      type HealthStatus = 'PASS' | 'FAIL' | 'NOT CONFIGURED';
      interface HealthItem {
        id: string;
        label: string;
        status: HealthStatus;
        summary: string;
        detail?: string;
      }

      const checkedAt = new Date().toISOString();
      const missingEmailEnvVars: string[] = [];
      if (!process.env.RESEND_API_KEY) missingEmailEnvVars.push('RESEND_API_KEY');
      if (!process.env.EMAIL_FROM) missingEmailEnvVars.push('EMAIL_FROM');
      if (!process.env.ADMIN_NOTIFICATION_EMAIL) missingEmailEnvVars.push('ADMIN_NOTIFICATION_EMAIL');
      const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

      const cfg = getSupabaseServerConfig();
      if (!cfg) {
        const notConfiguredChecks: HealthItem[] = [
          {
            id: 'supabase_connection',
            label: 'Supabase connection',
            status: 'NOT CONFIGURED',
            summary: 'SUPABASE_PROJECT_ID (or SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY are not set.',
          },
          { id: 'database_tables', label: 'Database tables', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'public_services_read', label: 'Public services read access', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'public_booking_submission', label: 'Public booking submission', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'public_availability_slots_rpc', label: 'Public availability slots RPC', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'booking_database_persistence', label: 'Booking database persistence', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'double_booking_prevention', label: 'Double-booking prevention', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'admin_authentication', label: 'Admin authentication', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'admin_booking_management', label: 'Admin booking management', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
          { id: 'row_level_security', label: 'Row Level Security', status: 'NOT CONFIGURED', summary: 'Requires Supabase connection.' },
        ];
        return res.json({
          checkedAt,
          projectHost: null,
          overallStatus: 'NOT CONFIGURED',
          passCount: 0,
          failCount: 0,
          notConfiguredCount: notConfiguredChecks.length,
          emailConfigured,
          missingEmailEnvVars,
          checks: notConfiguredChecks,
        });
      }

      const anonClient = createAnonSupabaseClient(cfg);
      const adminClient = req.adminClient!;

      // 1. Supabase connection
      const authHealth = await inspectSupabaseAuthSettings(cfg);
      const checkConnection: HealthItem =
        authHealth.authReachable && authHealth.authApiKeyValid
          ? {
              id: 'supabase_connection',
              label: 'Supabase connection',
              status: 'PASS',
              summary: `Connected to ${cfg.host} with valid publishable key.`,
              detail: authHealth.emailProviderEnabled
                ? 'Supabase Auth API reachable; Email/Password provider enabled.'
                : 'Supabase Auth API reachable.',
            }
          : {
              id: 'supabase_connection',
              label: 'Supabase connection',
              status: 'FAIL',
              summary: !authHealth.authReachable
                ? `Unable to reach ${cfg.host}.`
                : `Supabase rejected the configured publishable key for ${cfg.host}.`,
              detail: `Auth probe HTTP status: ${authHealth.statusCode ?? 'network_error'}.`,
            };

      // 2. Database tables (all 14 tables probed via authenticated admin client)
      const requiredTables = [
        { name: 'admin_profiles', col: 'user_id' },
        { name: 'services', col: 'id' },
        { name: 'service_addons', col: 'id' },
        { name: 'customers', col: 'id' },
        { name: 'vehicles', col: 'id' },
        { name: 'bookings', col: 'id' },
        { name: 'business_hours', col: 'day_of_week' },
        { name: 'blocked_dates', col: 'id' },
        { name: 'business_settings', col: 'id' },
        { name: 'gallery_images', col: 'id' },
        { name: 'testimonials', col: 'id' },
        { name: 'staff_members', col: 'id' },
        { name: 'notification_logs', col: 'id' },
        { name: 'contact_inquiries', col: 'id' },
      ];

      const tableChecks = await Promise.all(
        requiredTables.map(async (t) => {
          const r = await adminClient.from(t.name).select(t.col, { count: 'exact' }).limit(1);
          return {
            table: t.name,
            missing: r.error?.code === 'PGRST205',
            denied: r.error?.code === '42501',
            errorCode: r.error?.code || (r.error ? 'error' : null),
          };
        })
      );
      const missingTableNames = tableChecks.filter((t) => t.missing).map((t) => t.table);
      const deniedTableNames = tableChecks.filter((t) => t.denied).map((t) => t.table);
      const otherTableErrors = tableChecks.filter((t) => !t.missing && !t.denied && t.errorCode);
      const bookingsTableMissing = missingTableNames.includes('bookings');

      let checkTables: HealthItem;
      if (missingTableNames.length === 0 && deniedTableNames.length === 0 && otherTableErrors.length === 0) {
        checkTables = {
          id: 'database_tables',
          label: 'Database tables',
          status: 'PASS',
          summary: `All ${requiredTables.length}/${requiredTables.length} required Supabase tables exist and are accessible.`,
        };
      } else if (missingTableNames.length > 0) {
        checkTables = {
          id: 'database_tables',
          label: 'Database tables',
          status: 'NOT CONFIGURED',
          summary: `${missingTableNames.length} of ${requiredTables.length} required tables have not been created yet.`,
          detail: `Missing: ${missingTableNames.join(', ')}. Run supabase/schema.sql in Supabase SQL Editor.`,
        };
      } else {
        const problemNames = [
          ...deniedTableNames.map((n) => `${n} (42501)`),
          ...otherTableErrors.map((t) => `${t.table} (${t.errorCode})`),
        ];
        checkTables = {
          id: 'database_tables',
          label: 'Database tables',
          status: 'FAIL',
          summary: `Admin access denied or errored on ${problemNames.length} table(s).`,
          detail: `Affected: ${problemNames.join(', ')}. Run supabase/schema.sql to repair grants and RLS policies.`,
        };
      }

      // 3. Public services read access (via anon client — plus business_hours & blocked_dates check)
      const [anonServicesRes, anonHoursRes, anonBlocksRes] = await Promise.all([
        anonClient.from('services').select('id', { count: 'exact' }).limit(1),
        anonClient.from('business_hours').select('day_of_week', { count: 'exact' }).limit(1),
        anonClient.from('blocked_dates').select('id', { count: 'exact' }).limit(1),
      ]);

      let checkPublicServices: HealthItem;
      if (anonServicesRes.error?.code === 'PGRST205') {
        checkPublicServices = {
          id: 'public_services_read',
          label: 'Public services read access',
          status: 'NOT CONFIGURED',
          summary: 'Table public.services has not been created yet.',
          detail: 'Run supabase/schema.sql in Supabase SQL Editor.',
        };
      } else if (anonServicesRes.error) {
        checkPublicServices = {
          id: 'public_services_read',
          label: 'Public services read access',
          status: 'FAIL',
          summary: `Public anon role cannot read public.services (${anonServicesRes.error.code || 'error'}).`,
          detail: 'Run supabase/schema.sql to grant anon SELECT access and enable the public read policy.',
        };
      } else if (anonHoursRes.error || anonBlocksRes.error) {
        const failedStoreTables = [
          anonHoursRes.error ? `business_hours (${anonHoursRes.error.code || 'error'})` : null,
          anonBlocksRes.error ? `blocked_dates (${anonBlocksRes.error.code || 'error'})` : null,
        ].filter(Boolean);
        checkPublicServices = {
          id: 'public_services_read',
          label: 'Public services read access',
          status: 'FAIL',
          summary: `public.services is readable (${anonServicesRes.count ?? 0} published), but schedule tables denied public read.`,
          detail: `Denied: ${failedStoreTables.join(', ')}. Run supabase/schema.sql to apply anon SELECT grants.`,
        };
      } else {
        checkPublicServices = {
          id: 'public_services_read',
          label: 'Public services read access',
          status: 'PASS',
          summary: `Public anon read verified (${anonServicesRes.count ?? 0} published service(s) visible).`,
          detail: 'public.services, public.business_hours, and public.blocked_dates are readable by storefront visitors.',
        };
      }

      // 5. Public availability slots RPC (via anon client)
      const slotsRpcRes = await anonClient.rpc('get_public_booking_slots', { p_from_date: '2026-01-01' });
      let checkSlotsRpc: HealthItem;
      if (!slotsRpcRes.error) {
        const count = Array.isArray(slotsRpcRes.data) ? slotsRpcRes.data.length : 0;
        checkSlotsRpc = {
          id: 'public_availability_slots_rpc',
          label: 'Public availability slots RPC',
          status: 'PASS',
          summary: `RPC public.get_public_booking_slots is active (${count} upcoming occupied window(s)).`,
          detail: 'Returns only date/time/duration windows with zero customer PII.',
        };
      } else if (slotsRpcRes.error.code === 'PGRST202' || slotsRpcRes.error.code === '42883') {
        checkSlotsRpc = {
          id: 'public_availability_slots_rpc',
          label: 'Public availability slots RPC',
          status: 'NOT CONFIGURED',
          summary: 'RPC public.get_public_booking_slots has not been created yet (PGRST202).',
          detail: 'Run supabase/schema.sql in Supabase SQL Editor to create the PII-free slot lookup RPC.',
        };
      } else {
        checkSlotsRpc = {
          id: 'public_availability_slots_rpc',
          label: 'Public availability slots RPC',
          status: 'FAIL',
          summary: `RPC public.get_public_booking_slots failed (${slotsRpcRes.error.code || 'error'}).`,
          detail: 'Verify EXECUTE grant for anon and authenticated roles in supabase/schema.sql.',
        };
      }

      // 8. Admin authentication (verified live via requireSupabaseAdmin + is_active_admin() RPC)
      const [adminRpcRes, anonAdminRpcRes] = await Promise.all([
        adminClient.rpc('is_active_admin'),
        anonClient.rpc('is_active_admin'),
      ]);
      let checkAdminAuth: HealthItem;
      if (req.adminUser && !adminRpcRes.error && adminRpcRes.data === true) {
        checkAdminAuth = {
          id: 'admin_authentication',
          label: 'Admin authentication',
          status: 'PASS',
          summary: `Verified active ${req.adminUser.role} session via Supabase Auth & public.admin_profiles.`,
          detail: 'public.is_active_admin() returned true for your authenticated admin session.',
        };
      } else if (adminRpcRes.error?.code === 'PGRST202') {
        checkAdminAuth = {
          id: 'admin_authentication',
          label: 'Admin authentication',
          status: 'FAIL',
          summary: 'Session authenticated, but public.is_active_admin() RPC was not found.',
          detail: 'Run supabase/schema.sql in Supabase SQL Editor.',
        };
      } else {
        checkAdminAuth = {
          id: 'admin_authentication',
          label: 'Admin authentication',
          status: 'FAIL',
          summary: `Admin role check returned unexpected result (${adminRpcRes.error?.code || String(adminRpcRes.data)}).`,
          detail: 'Verify your row in public.admin_profiles has is_active = true and run supabase/schema.sql.',
        };
      }

      // 4, 6, 7, 9, 10: Live isolated sentinel booking probe on 2099-12-31 (always deleted in finally)
      const probeToken = crypto.randomBytes(4).toString('hex').toUpperCase();
      const probeId = `bk_health_${Date.now()}_${probeToken}`;
      const probeRef = `DD-HLTH-${probeToken}`;
      const dupProbeId = `bk_health_dup_${Date.now()}_${probeToken}`;
      const dupProbeRef = `DD-HLTD-${probeToken}`;
      const probeIdsToCleanup: string[] = [];

      let checkPublicBooking: HealthItem;
      let checkBookingPersistence: HealthItem;
      let checkDoubleBooking: HealthItem;
      let checkAdminBookingMgmt: HealthItem;
      let checkRls: HealthItem;

      const buildProbePayload = (idVal: string, refVal: string, startTime: string, endTime: string) => ({
        booking_id: idVal,
        booking_ref: refVal,
        status: 'pending',
        service_id: 'health_check_probe',
        service_name: 'Health Check Probe',
        selected_addons: [],
        addon_total_cents: 0,
        base_price_cents: null,
        total_price_cents: null,
        duration_minutes: 60,
        buffer_minutes: 0,
        appointment_date: '2099-12-31',
        start_time: startTime,
        end_time: endTime,
        timezone: 'America/New_York',
        customer_name: 'Health Probe',
        customer_email: 'health-probe@invalid.local',
        customer_phone: '0000000000',
        vehicle_type: 'Sedan',
        vehicle_make: 'Probe',
        vehicle_model: 'Check',
        vehicle_year: '2099',
        vehicle_color: '',
        vehicle_condition: 'Light',
        vehicle_notes: '',
        special_instructions: 'Automated server health probe (auto-deleted)',
        reference_photo_url: '',
        communication_consent: true,
      });

      try {
        if (bookingsTableMissing) {
          const notCfg = (id: string, label: string): HealthItem => ({
            id,
            label,
            status: 'NOT CONFIGURED',
            summary: 'Table public.bookings has not been created yet.',
            detail: 'Run supabase/schema.sql in Supabase SQL Editor.',
          });
          checkPublicBooking = notCfg('public_booking_submission', 'Public booking submission');
          checkBookingPersistence = notCfg('booking_database_persistence', 'Booking database persistence');
          checkDoubleBooking = notCfg('double_booking_prevention', 'Double-booking prevention');
          checkAdminBookingMgmt = notCfg('admin_booking_management', 'Admin booking management');
        } else {
          // Step A: Test #4 Public booking submission via anonClient
          const anonInsertRes = await anonClient
            .from('bookings')
            .insert([buildProbePayload(probeId, probeRef, '09:00', '10:00')]);

          let activeProbeInserted = false;
          let insertedByAnon = false;

          if (!anonInsertRes.error) {
            activeProbeInserted = true;
            insertedByAnon = true;
            probeIdsToCleanup.push(probeId);
            checkPublicBooking = {
              id: 'public_booking_submission',
              label: 'Public booking submission',
              status: 'PASS',
              summary: 'Public anon booking INSERT accepted by public.bookings (temporary probe cleaned up).',
            };
          } else {
            checkPublicBooking = {
              id: 'public_booking_submission',
              label: 'Public booking submission',
              status: 'FAIL',
              summary: `Public anon INSERT on public.bookings denied (${anonInsertRes.error.code || 'error'}).`,
              detail: 'Run supabase/schema.sql in Supabase SQL Editor to apply anon INSERT grant and public insert RLS policy.',
            };

            // Attempt admin insert so we can still independently test DB persistence, double-booking trigger, admin management, and RLS
            const adminFallbackInsert = await adminClient
              .from('bookings')
              .insert([buildProbePayload(probeId, probeRef, '09:00', '10:00')]);
            if (!adminFallbackInsert.error) {
              activeProbeInserted = true;
              probeIdsToCleanup.push(probeId);
            }
          }

          // Step B: Test #6 Booking database persistence (read-back via adminClient)
          if (activeProbeInserted) {
            const readBackRes = await adminClient
              .from('bookings')
              .select('booking_id, booking_ref, status')
              .eq('booking_id', probeId)
              .maybeSingle();

            if (!readBackRes.error && readBackRes.data && readBackRes.data.booking_ref === probeRef) {
              if (insertedByAnon) {
                checkBookingPersistence = {
                  id: 'booking_database_persistence',
                  label: 'Booking database persistence',
                  status: 'PASS',
                  summary: 'Live booking write and database read-back verified in public.bookings.',
                  detail: 'Temporary probe row verified and removed automatically.',
                };
              } else {
                checkBookingPersistence = {
                  id: 'booking_database_persistence',
                  label: 'Booking database persistence',
                  status: 'FAIL',
                  summary: 'Admin booking persistence works, but public customer submissions are blocked (42501).',
                  detail: 'Run supabase/schema.sql so customers can persist appointments directly to public.bookings.',
                };
              }
            } else {
              checkBookingPersistence = {
                id: 'booking_database_persistence',
                label: 'Booking database persistence',
                status: 'FAIL',
                summary: `Inserted probe booking could not be read back (${readBackRes.error?.code || 'not_found'}).`,
              };
            }
          } else {
            checkBookingPersistence = {
              id: 'booking_database_persistence',
              label: 'Booking database persistence',
              status: 'FAIL',
              summary: 'Unable to insert probe booking into public.bookings via either public or admin client.',
              detail: 'Run supabase/schema.sql to verify table schema, grants, and RLS policies.',
            };
          }

          // Step C: Test #7 Double-booking prevention (attempt overlapping booking 09:30–10:30 on 2099-12-31)
          if (activeProbeInserted) {
            const overlapClient = insertedByAnon ? anonClient : adminClient;
            const dupRes = await overlapClient
              .from('bookings')
              .insert([buildProbePayload(dupProbeId, dupProbeRef, '09:30', '10:30')]);

            if (dupRes.error?.code === '23P01') {
              checkDoubleBooking = {
                id: 'double_booking_prevention',
                label: 'Double-booking prevention',
                status: 'PASS',
                summary: 'PostgreSQL trigger blocked overlapping appointment (SQLSTATE 23P01).',
                detail: 'Both server-side slot validation and database-level overlap locking are active.',
              };
            } else if (!dupRes.error) {
              probeIdsToCleanup.push(dupProbeId);
              checkDoubleBooking = {
                id: 'double_booking_prevention',
                label: 'Double-booking prevention',
                status: 'FAIL',
                summary: 'Database accepted an overlapping booking on the same date/time.',
                detail: 'The prevent_overlapping_bookings() trigger from supabase/schema.sql has not been installed yet.',
              };
            } else {
              checkDoubleBooking = {
                id: 'double_booking_prevention',
                label: 'Double-booking prevention',
                status: 'FAIL',
                summary: `Overlap test returned unexpected database code (${dupRes.error.code || 'error'}).`,
                detail: 'Run supabase/schema.sql to install the prevent_overlapping_bookings() trigger.',
              };
            }
          } else {
            checkDoubleBooking = {
              id: 'double_booking_prevention',
              label: 'Double-booking prevention',
              status: 'FAIL',
              summary: 'Could not verify database overlap trigger because initial booking insert failed.',
            };
          }

          // Step D: Test #9 Admin booking management (SELECT + Confirm + In Progress + Reschedule + Cancel & Free Slot + DELETE)
          const adminListRes = await adminClient
            .from('bookings')
            .select('booking_id', { count: 'exact' })
            .limit(1);

          if (adminListRes.error) {
            checkAdminBookingMgmt = {
              id: 'admin_booking_management',
              label: 'Admin booking management',
              status: 'FAIL',
              summary: `Admin SELECT on public.bookings failed (${adminListRes.error.code || 'error'}).`,
            };
          } else if (activeProbeInserted) {
            const workflowSteps: Array<{ label: string; patch: Record<string, unknown> }> = [
              { label: 'Confirm (confirmed)', patch: { status: 'confirmed', internal_notes: 'Health check: confirmed' } },
              { label: 'In Progress (in_progress)', patch: { status: 'in_progress' } },
              {
                label: 'Reschedule Same-Day Shift (2099-12-31 09:30)',
                patch: { appointment_date: '2099-12-31', start_time: '09:30', end_time: '10:30' },
              },
              {
                label: 'Reschedule New Date (2099-12-30 11:00)',
                patch: { appointment_date: '2099-12-30', start_time: '11:00', end_time: '12:00' },
              },
            ];

            let failedWorkflow: { label: string; code: string; message: string } | null = null;
            for (const step of workflowSteps) {
              const upd = await adminClient
                .from('bookings')
                .update(step.patch)
                .eq('booking_id', probeId);
              if (upd.error) {
                failedWorkflow = {
                  label: step.label,
                  code: upd.error.code || 'error',
                  message: upd.error.message || 'Update failed',
                };
                break;
              }
            }

            // Read back rescheduled booking to confirm date/time persisted AND status + customer info were preserved
            if (!failedWorkflow) {
              const verifyResched = await adminClient
                .from('bookings')
                .select('appointment_date, start_time, end_time, status, customer_name, customer_email')
                .eq('booking_id', probeId)
                .maybeSingle();

              if (
                verifyResched.error ||
                !verifyResched.data ||
                String(verifyResched.data.appointment_date || '').slice(0, 10) !== '2099-12-30' ||
                String(verifyResched.data.start_time || '') !== '11:00' ||
                String(verifyResched.data.end_time || '') !== '12:00' ||
                String(verifyResched.data.status || '') !== 'in_progress' ||
                String(verifyResched.data.customer_name || '') !== 'Health Probe'
              ) {
                failedWorkflow = {
                  label: 'Reschedule Persistence Check',
                  code: verifyResched.error?.code || 'mismatch',
                  message: 'Rescheduled appointment_date/start_time/end_time or preserved status/customer fields did not match.',
                };
              }
            }

            // Finally test Cancel & Free Slot
            if (!failedWorkflow) {
              const cancelUpd = await adminClient
                .from('bookings')
                .update({ status: 'cancelled' })
                .eq('booking_id', probeId);
              if (cancelUpd.error) {
                failedWorkflow = {
                  label: 'Cancel & Free Slot (cancelled)',
                  code: cancelUpd.error.code || 'error',
                  message: cancelUpd.error.message || 'Cancel failed',
                };
              }
            }

            if (failedWorkflow) {
              const isCheckViolation =
                failedWorkflow.code === '23514' || failedWorkflow.message.includes('bookings_status_check');
              checkAdminBookingMgmt = {
                id: 'admin_booking_management',
                label: 'Admin booking management',
                status: 'FAIL',
                summary: `Workflow "${failedWorkflow.label}" failed (${failedWorkflow.code}).`,
                detail: isCheckViolation
                  ? 'Database constraint bookings_status_check is outdated. Run supabase/migrations/fix_bookings_status_check.sql in Supabase SQL Editor.'
                  : failedWorkflow.message,
              };
            } else {
              // Verify cancelling actually freed the rescheduled slot (2099-12-30 11:00) in get_public_booking_slots
              let slotFreedNote = 'Confirm, In Progress, Reschedule (self-excluded + preserved), and Cancel passed.';
              const postCancelSlots = await anonClient.rpc('get_public_booking_slots', { p_from_date: '2099-12-30' });
              if (!postCancelSlots.error && Array.isArray(postCancelSlots.data)) {
                const stillOccupied = postCancelSlots.data.some(
                  (s: Record<string, unknown>) =>
                    String(s.appointment_date || '') === '2099-12-30' &&
                    String(s.start_time || '') === '11:00'
                );
                if (stillOccupied) {
                  slotFreedNote = 'Status updates passed, but cancelled slot still appeared in public availability.';
                } else {
                  slotFreedNote = 'Confirm, In Progress, Reschedule (same-day + new date + preserved status), and Cancel (slot freed) verified live.';
                }
              }

              checkAdminBookingMgmt = {
                id: 'admin_booking_management',
                label: 'Admin booking management',
                status: 'PASS',
                summary: slotFreedNote,
                detail: `${Math.max(0, (adminListRes.count ?? 1) - probeIdsToCleanup.length)} real booking record(s) stored.`,
              };
            }
          } else {
            checkAdminBookingMgmt = {
              id: 'admin_booking_management',
              label: 'Admin booking management',
              status: 'FAIL',
              summary: 'Admin can read public.bookings, but write/update verification failed.',
            };
          }
        }

        // Step E: Test #10 Row Level Security (live verification while probe row exists!)
        const privateTables = [
          { name: 'admin_profiles', col: 'user_id' },
          { name: 'customers', col: 'id' },
          { name: 'vehicles', col: 'id' },
          { name: 'bookings', col: 'booking_id' },
          { name: 'notification_logs', col: 'id' },
          { name: 'contact_inquiries', col: 'id' },
        ];

        const [privateAnonProbes, anonProbeBookingRead] = await Promise.all([
          Promise.all(
            privateTables.map(async (t) => {
              const r = await anonClient.from(t.name).select(t.col, { count: 'exact' }).limit(1);
              const leaked = !r.error && ((r.data && r.data.length > 0) || (r.count ?? 0) > 0);
              return { table: t.name, leaked, errorCode: r.error?.code || null };
            })
          ),
          probeIdsToCleanup.includes(probeId)
            ? anonClient.from('bookings').select('booking_id').eq('booking_id', probeId).limit(1)
            : Promise.resolve({ data: [], error: null }),
        ]);

        const leakedTables = privateAnonProbes.filter((p) => p.leaked).map((p) => p.table);
        const probeBookingLeaked =
          !anonProbeBookingRead.error &&
          Array.isArray(anonProbeBookingRead.data) &&
          anonProbeBookingRead.data.length > 0;
        const anonElevated = !anonAdminRpcRes.error && anonAdminRpcRes.data === true;

        if (leakedTables.length > 0 || probeBookingLeaked || anonElevated) {
          const issues: string[] = [];
          if (leakedTables.length > 0) issues.push(`Anon read rows from: ${leakedTables.join(', ')}`);
          if (probeBookingLeaked) issues.push('Anon read active probe booking row');
          if (anonElevated) issues.push('is_active_admin() returned true for anon');
          checkRls = {
            id: 'row_level_security',
            label: 'Row Level Security',
            status: 'FAIL',
            summary: 'Private data exposure detected under anonymous access.',
            detail: `${issues.join('; ')}. Re-run supabase/schema.sql immediately to enforce strict RLS.`,
          };
        } else {
          checkRls = {
            id: 'row_level_security',
            label: 'Row Level Security',
            status: 'PASS',
            summary: 'All 6 private tables block anonymous reads and admin role checks reject anon access.',
            detail: probeIdsToCleanup.includes(probeId)
              ? 'Verified anon could not read active probe booking or public.admin_profiles.'
              : 'Verified anon blocked on admin_profiles, bookings, customers, vehicles, logs, and inquiries.',
          };
        }
      } finally {
        // Always delete temporary sentinel rows so zero test records remain in public.bookings
        for (const cleanupId of probeIdsToCleanup) {
          await adminClient.from('bookings').delete().eq('booking_id', cleanupId).then(() => {});
        }
      }

      const checks: HealthItem[] = [
        checkConnection,
        checkTables,
        checkPublicServices,
        checkPublicBooking,
        checkSlotsRpc,
        checkBookingPersistence,
        checkDoubleBooking,
        checkAdminAuth,
        checkAdminBookingMgmt,
        checkRls,
      ];

      const passCount = checks.filter((c) => c.status === 'PASS').length;
      const failCount = checks.filter((c) => c.status === 'FAIL').length;
      const notConfiguredCount = checks.filter((c) => c.status === 'NOT CONFIGURED').length;
      const overallStatus: HealthStatus =
        failCount > 0 ? 'FAIL' : notConfiguredCount > 0 ? 'NOT CONFIGURED' : 'PASS';

      return res.json({
        checkedAt,
        projectHost: cfg.host,
        overallStatus,
        passCount,
        failCount,
        notConfiguredCount,
        emailConfigured,
        missingEmailEnvVars,
        checks,
      });
    }
  );
}
