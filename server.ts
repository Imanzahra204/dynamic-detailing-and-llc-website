import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import {
  getSupabaseServerConfig,
  registerSupabaseAdminRoutes,
} from './server/supabaseAdminRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const UPLOADS_DIR = path.resolve(__dirname, 'public', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Strictly validate binary image magic bytes to block disguised uploads
function detectImageExtension(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return '.png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

const ALLOWED_TEMPLATES = new Set([
  'booking_received',
  'booking_confirmed',
  'booking_rejected',
  'booking_cancelled',
  'booking_rescheduled',
  'booking_reminder',
  'admin_new_booking',
  'admin_booking_cancelled',
  'admin_contact_inquiry',
]);

interface EmailPayload {
  template: string;
  to: string;
  data: Record<string, unknown>;
}

function buildBrandedEmail(template: string, data: Record<string, unknown>): { subject: string; html: string } {
  const ref = escapeHtml(data.bookingRef || '');
  const customerName = escapeHtml(data.customerName || 'Valued Customer');
  const serviceName = escapeHtml(data.serviceName || 'Automotive Detailing');
  const dateStr = escapeHtml(data.appointmentDate || '');
  const timeStr = escapeHtml(data.startTime || '');
  const vehicle = escapeHtml(data.vehicleSummary || '');
  const priceDisplay = escapeHtml(data.priceDisplay || 'Confirmed upon inspection');
  const businessPhone = escapeHtml(data.businessPhone || '(814) 232-7863');
  const note = escapeHtml(data.note || '');

  const templateCopy: Record<string, { subject: string; heading: string; intro: string }> = {
    booking_received: {
      subject: `Appointment Request Received (${ref}) — Dynamic Detailing & Custom’s LLC`,
      heading: 'APPOINTMENT REQUEST RECEIVED',
      intro: `Thank you, ${customerName}. We have received your detailing request and reserved your time window while our team reviews the details.`,
    },
    booking_confirmed: {
      subject: `Appointment Confirmed (${ref}) — Dynamic Detailing & Custom’s LLC`,
      heading: 'YOUR DETAIL IS CONFIRMED',
      intro: `Great news, ${customerName}. Your appointment with Dynamic Detailing & Custom’s LLC is confirmed.`,
    },
    booking_rejected: {
      subject: `Appointment Update (${ref}) — Dynamic Detailing & Custom’s LLC`,
      heading: 'APPOINTMENT REQUEST DECLINED',
      intro: `Hello ${customerName}, unfortunately we are unable to accommodate your requested time slot. Please call us at ${businessPhone} or select another date online.`,
    },
    booking_cancelled: {
      subject: `Appointment Cancelled (${ref}) — Dynamic Detailing & Custom’s LLC`,
      heading: 'APPOINTMENT CANCELLED',
      intro: `Hello ${customerName}, this email confirms that appointment ${ref} has been cancelled.`,
    },
    booking_rescheduled: {
      subject: `Appointment Rescheduled (${ref}) — Dynamic Detailing & Custom’s LLC`,
      heading: 'APPOINTMENT RESCHEDULED',
      intro: `Hello ${customerName}, your detailing appointment has been moved to a new date and time shown below.`,
    },
    booking_reminder: {
      subject: `Upcoming Detail Reminder (${ref}) — Dynamic Detailing & Custom’s LLC`,
      heading: 'APPOINTMENT REMINDER',
      intro: `Hello ${customerName}, this is a reminder of your upcoming vehicle detailing appointment with Dynamic Detailing & Custom’s LLC.`,
    },
    admin_new_booking: {
      subject: `[New Booking] ${ref} — ${serviceName}`,
      heading: 'NEW ONLINE BOOKING RECEIVED',
      intro: `A new appointment request was submitted by ${customerName}. Open the Admin Dashboard to review and confirm.`,
    },
    admin_booking_cancelled: {
      subject: `[Booking Cancelled] ${ref} — ${serviceName}`,
      heading: 'APPOINTMENT CANCELLED',
      intro: `Appointment ${ref} for ${customerName} has been marked as cancelled and its time slot has been released.`,
    },
    admin_contact_inquiry: {
      subject: `[Website Inquiry] Message from ${customerName}`,
      heading: 'NEW CONTACT INQUIRY',
      intro: `${customerName} sent a message through the Dynamic Detailing & Custom’s LLC website.`,
    },
  };

  const copy = templateCopy[template] || templateCopy.booking_received;

  const detailsRows =
    template === 'admin_contact_inquiry'
      ? `
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">From</td><td style="padding:10px 0;color:#FFFFFF;text-align:right;border-bottom:1px solid #292C34;">${customerName} (${escapeHtml(data.customerEmail || '')})</td></tr>
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">Phone</td><td style="padding:10px 0;color:#FFFFFF;text-align:right;border-bottom:1px solid #292C34;">${escapeHtml(data.customerPhone || 'Not provided')}</td></tr>
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">Vehicle</td><td style="padding:10px 0;color:#FFFFFF;text-align:right;border-bottom:1px solid #292C34;">${vehicle || 'Not specified'}</td></tr>
        <tr><td style="padding:12px 0;color:#A1A1AA;" colspan="2"><div style="color:#FFFFFF;line-height:1.6;">${note}</div></td></tr>
      `
      : `
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">Reference</td><td style="padding:10px 0;color:#176BFF;font-weight:700;text-align:right;border-bottom:1px solid #292C34;">${ref}</td></tr>
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">Service</td><td style="padding:10px 0;color:#FFFFFF;text-align:right;border-bottom:1px solid #292C34;">${serviceName}</td></tr>
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">Vehicle</td><td style="padding:10px 0;color:#FFFFFF;text-align:right;border-bottom:1px solid #292C34;">${vehicle}</td></tr>
        <tr><td style="padding:10px 0;color:#A1A1AA;border-bottom:1px solid #292C34;">Date &amp; Time</td><td style="padding:10px 0;color:#FFFFFF;text-align:right;border-bottom:1px solid #292C34;">${dateStr} at ${timeStr} (ET)</td></tr>
        <tr><td style="padding:10px 0;color:#A1A1AA;">Estimated Total</td><td style="padding:10px 0;color:#FFFFFF;font-weight:600;text-align:right;">${priceDisplay}</td></tr>
        ${note ? `<tr><td colspan="2" style="padding-top:14px;color:#A1A1AA;font-size:13px;">Note: ${note}</td></tr>` : ''}
      `;

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background-color:#050505;color:#FFFFFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#050505;padding:32px 16px;">
      <tr>
        <td align="center">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#101114;border:1px solid #292C34;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;background-color:#050505;border-bottom:2px solid #0755FF;">
                <div style="font-size:20px;font-weight:800;letter-spacing:0.08em;color:#FFFFFF;">DYNAMIC DETAILING &amp; CUSTOM’S LLC</div>
                <div style="font-size:12px;color:#A1A1AA;margin-top:4px;">Altoona, Pennsylvania &middot; ${businessPhone}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 12px 0;font-size:22px;letter-spacing:0.04em;color:#FFFFFF;">${copy.heading}</h1>
                <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#A1A1AA;">${copy.intro}</p>
                <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#17191E;border:1px solid #292C34;border-radius:8px;padding:16px 20px;">
                  ${detailsRows}
                </table>
                <p style="margin:24px 0 0 0;font-size:13px;line-height:1.6;color:#A1A1AA;">
                  Questions or need to adjust your appointment? Call us directly at <a href="tel:8142327863" style="color:#176BFF;text-decoration:none;font-weight:600;">${businessPhone}</a>.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;background-color:#050505;border-top:1px solid #292C34;font-size:12px;color:#71717A;">
                Dynamic Detailing &amp; Custom’s LLC &middot; Altoona, PA &middot; All times in Eastern Time (America/New_York)
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject: copy.subject, html };
}

// Lightweight in-memory sliding-window rate limiter per IP
function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.' });
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 1000) {
      for (const [key, timestamps] of hits.entries()) {
        if (timestamps.every((ts) => now - ts >= windowMs)) {
          hits.delete(key);
        }
      }
    }
    return next();
  };
}

let cachedSupabase: { cacheKey: string; client: SupabaseClient } | null = null;
function getSupabaseClient(): { client: SupabaseClient; host: string } | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return null;
  const cacheKey = `${cfg.url}:${cfg.key.length}`;
  if (!cachedSupabase || cachedSupabase.cacheKey !== cacheKey) {
    cachedSupabase = {
      cacheKey,
      client: createClient(cfg.url, cfg.key, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    };
  }
  return { client: cachedSupabase.client, host: cfg.host };
}

function isSafeMediaUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const uploadLimiter = createRateLimiter(20, 10 * 60 * 1000);
  const emailLimiter = createRateLimiter(25, 10 * 60 * 1000);
  const supabaseLimiter = createRateLimiter(25, 10 * 60 * 1000);

  // Serve uploaded files safely
  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d', dotfiles: 'deny' }));

  // Health & integration readiness check (never reveals key values)
  app.get('/api/health', (_req, res) => {
    const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
    const supabaseCfg = getSupabaseServerConfig();
    res.json({
      ok: true,
      emailConfigured,
      adminEmailConfigured: Boolean(process.env.ADMIN_NOTIFICATION_EMAIL),
      supabaseConfigured: Boolean(supabaseCfg),
      supabaseHost: supabaseCfg?.host || null,
    });
  });

  // Register Supabase-only Admin Authentication & RLS-protected Admin API routes
  registerSupabaseAdminRoutes(app, createRateLimiter);

  // Supabase connection & table readiness check (never exposes API keys)
  app.get('/api/supabase/status', async (_req, res) => {
    const sb = getSupabaseClient();
    if (!sb) {
      return res.json({
        configured: false,
        projectHost: null,
        bookingsTableReady: false,
        inquiriesTableReady: false,
        adminProfilesTableReady: false,
      });
    }
    try {
      const [bookingsCheck, inquiriesCheck, adminProfilesCheck] = await Promise.all([
        sb.client.from('bookings').select('id', { head: true, count: 'exact' }),
        sb.client.from('contact_inquiries').select('id', { head: true, count: 'exact' }),
        sb.client.from('admin_profiles').select('user_id', { head: true, count: 'exact' }),
      ]);
      const bookingsTableReady = bookingsCheck.error?.code !== 'PGRST205';
      const inquiriesTableReady = inquiriesCheck.error?.code !== 'PGRST205';
      const adminProfilesTableReady = adminProfilesCheck.error?.code !== 'PGRST205';
      return res.json({
        configured: true,
        projectHost: sb.host,
        bookingsTableReady,
        inquiriesTableReady,
        adminProfilesTableReady,
      });
    } catch {
      return res.json({
        configured: true,
        projectHost: sb.host,
        bookingsTableReady: false,
        inquiriesTableReady: false,
        adminProfilesTableReady: false,
      });
    }
  });

  // Server-side booking validation using server clock (prevents client clock/UI bypasses)
  app.post('/api/bookings/validate', supabaseLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const appointmentDate = typeof body.appointmentDate === 'string' ? body.appointmentDate.trim() : '';
    const startMinute = typeof body.startMinute === 'number' ? body.startMinute : -1;
    const durationMinutes = typeof body.durationMinutes === 'number' ? body.durationMinutes : 0;
    const bufferMinutes = typeof body.bufferMinutes === 'number' ? Math.max(0, body.bufferMinutes) : 0;
    const minNoticeHours = typeof body.minNoticeHours === 'number' ? Math.max(0, body.minNoticeHours) : 0;
    const maxHorizonDays = typeof body.maxHorizonDays === 'number' ? Math.max(7, Math.min(365, body.maxHorizonDays)) : 60;
    const rawTz = typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim() : 'America/New_York';

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) ||
      !Number.isInteger(startMinute) ||
      startMinute < 0 ||
      startMinute > 1439 ||
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 15 ||
      durationMinutes > 1440
    ) {
      return res.status(400).json({ valid: false, reason: 'Invalid appointment date, time, or duration.' });
    }

    let resolvedTz = 'America/New_York';
    try {
      Intl.DateTimeFormat('en-US', { timeZone: rawTz });
      resolvedTz = rawTz;
    } catch {
      resolvedTz = 'America/New_York';
    }

    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: resolvedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const getPart = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const nowDateStr = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
    let nowHour = parseInt(getPart('hour'), 10);
    if (nowHour === 24) nowHour = 0;
    const nowMinuteOfDay = nowHour * 60 + parseInt(getPart('minute'), 10);

    const [yA, mA, dA] = appointmentDate.split('-').map(Number);
    const [yB, mB, dB] = nowDateStr.split('-').map(Number);
    const dayDiff = Math.round(
      (Date.UTC(yA, mA - 1, dA, 12) - Date.UTC(yB, mB - 1, dB, 12)) / 86400000
    );

    if (dayDiff < 0) {
      return res.status(400).json({ valid: false, reason: 'Cannot book appointments in the past.' });
    }
    if (dayDiff > maxHorizonDays) {
      return res.status(400).json({ valid: false, reason: `Appointments can only be booked up to ${maxHorizonDays} days in advance.` });
    }
    const minutesFromNow = dayDiff * 1440 + (startMinute - nowMinuteOfDay);
    if (minutesFromNow < minNoticeHours * 60) {
      return res.status(400).json({ valid: false, reason: `Appointments require at least ${minNoticeHours} hours advance notice.` });
    }

    const serviceEnd = startMinute + durationMinutes;
    const blockedEnd = Math.min(1440, serviceEnd + bufferMinutes);
    if (serviceEnd > 1440) {
      return res.status(400).json({ valid: false, reason: 'Selected time extends past end of day.' });
    }

    const parseMin = (t: unknown): number | null => {
      if (typeof t !== 'string' || !/^\d{2}:\d{2}$/.test(t)) return null;
      const [h, m] = t.split(':').map(Number);
      return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : null;
    };

    const blockedDates = Array.isArray(body.blockedDates)
      ? (body.blockedDates as Array<Record<string, unknown>>)
      : [];
    for (const blk of blockedDates) {
      const sDate = typeof blk.startDate === 'string' ? blk.startDate : '';
      const eDate = typeof blk.endDate === 'string' ? blk.endDate : '';
      const bType = typeof blk.type === 'string' ? blk.type : '';
      if (appointmentDate >= sDate && appointmentDate <= eDate) {
        if (bType === 'single_date' || bType === 'date_range' || bType === 'holiday') {
          return res.status(409).json({ valid: false, reason: 'Selected date is blocked or closed for a holiday.' });
        }
        if (bType === 'time_slot') {
          const bStart = parseMin(blk.startTime);
          const bEnd = parseMin(blk.endTime);
          if (bStart !== null && bEnd !== null && startMinute < bEnd && bStart < serviceEnd) {
            return res.status(409).json({ valid: false, reason: 'Selected time overlaps a blocked time period.' });
          }
        }
      }
    }

    // Verify operating hours window
    const special = blockedDates.find(
      (b) =>
        b.type === 'special_hours' &&
        typeof b.startDate === 'string' &&
        typeof b.endDate === 'string' &&
        appointmentDate >= b.startDate &&
        appointmentDate <= b.endDate
    );
    const windows: Array<{ start: number; end: number }> = [];
    if (special) {
      const sStart = parseMin(special.startTime);
      const sEnd = parseMin(special.endTime);
      if (sStart !== null && sEnd !== null && sEnd > sStart) {
        windows.push({ start: sStart, end: sEnd });
      }
    } else if (Array.isArray(body.hours)) {
      const dow = new Date(Date.UTC(yA, mA - 1, dA, 12)).getUTCDay();
      const dayRule = (body.hours as Array<Record<string, unknown>>).find((h) => h.dayOfWeek === dow);
      if (dayRule && dayRule.isConfigured === true && dayRule.isOpen === true) {
        const openMin = parseMin(dayRule.openTime);
        const closeMin = parseMin(dayRule.closeTime);
        if (openMin !== null && closeMin !== null && closeMin > openMin) {
          const bStart = parseMin(dayRule.breakStart);
          const bEnd = parseMin(dayRule.breakEnd);
          if (bStart !== null && bEnd !== null && bStart > openMin && bEnd < closeMin && bEnd > bStart) {
            windows.push({ start: openMin, end: bStart }, { start: bEnd, end: closeMin });
          } else {
            windows.push({ start: openMin, end: closeMin });
          }
        }
        const s2Open = parseMin(dayRule.secondOpenTime);
        const s2Close = parseMin(dayRule.secondCloseTime);
        if (s2Open !== null && s2Close !== null && s2Close > s2Open) {
          windows.push({ start: s2Open, end: s2Close });
        }
      }
    }

    if (windows.length === 0 || !windows.some((w) => startMinute >= w.start && serviceEnd <= w.end)) {
      return res.status(409).json({ valid: false, reason: 'Selected time falls outside configured business operating hours.' });
    }

    const existingSlots = Array.isArray(body.existingSlots)
      ? (body.existingSlots as Array<Record<string, unknown>>)
      : [];
    const nowMs = Date.now();
    for (const slot of existingSlots) {
      if (slot.appointmentDate !== appointmentDate) continue;
      if (slot.status === 'cancelled' || slot.status === 'rejected') continue;
      if (slot.status === 'pending' && typeof slot.expiresAtMs === 'number' && slot.expiresAtMs < nowMs) {
        continue;
      }
      const sMin = typeof slot.startMinute === 'number' ? slot.startMinute : -1;
      const eMin = typeof slot.endMinute === 'number' ? slot.endMinute : -1;
      if (sMin >= 0 && eMin > sMin && startMinute < eMin && sMin < blockedEnd) {
        return res.status(409).json({ valid: false, reason: 'Selected time conflicts with an existing appointment.' });
      }
    }

    return res.json({ valid: true });
  });

  // Authoritative appointment booking endpoint backed by Supabase public.bookings
  app.post('/api/supabase/bookings', supabaseLimiter, async (req, res) => {
    const sb = getSupabaseClient();
    if (!sb) {
      return res.status(503).json({
        synced: false,
        configured: false,
        status: 'skipped_unconfigured',
        message:
          'Supabase backend is not configured. Set SUPABASE_PROJECT_ID (or SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY in environment secrets.',
      });
    }

    const body = req.body as Record<string, unknown>;
    const bookingId =
      typeof body.bookingId === 'string' && body.bookingId.trim()
        ? body.bookingId.trim().slice(0, 120)
        : `bk_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    let bookingRef =
      typeof body.bookingRef === 'string' && body.bookingRef.trim()
        ? body.bookingRef.trim().slice(0, 60)
        : '';
    const requestedStatus = body.status === 'confirmed' ? 'confirmed' : 'pending';
    const serviceId = typeof body.serviceId === 'string' ? body.serviceId.trim().slice(0, 120) : '';
    const serviceName = typeof body.serviceName === 'string' ? body.serviceName.trim().slice(0, 120) : '';
    const selectedAddons = Array.isArray(body.selectedAddons)
      ? body.selectedAddons
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 80))
          .slice(0, 15)
      : [];
    const addonTotalCents =
      typeof body.addonTotalCents === 'number' && Number.isInteger(body.addonTotalCents) && body.addonTotalCents >= 0
        ? body.addonTotalCents
        : 0;
    const basePriceCents =
      body.basePriceCents === null || body.basePriceCents === undefined
        ? null
        : typeof body.basePriceCents === 'number' && Number.isInteger(body.basePriceCents) && body.basePriceCents >= 0
          ? body.basePriceCents
          : null;
    const totalPriceCents =
      body.totalPriceCents === null || body.totalPriceCents === undefined
        ? null
        : typeof body.totalPriceCents === 'number' && Number.isInteger(body.totalPriceCents) && body.totalPriceCents >= 0
          ? body.totalPriceCents
          : null;
    const durationMinutes =
      typeof body.durationMinutes === 'number' && Number.isInteger(body.durationMinutes) && body.durationMinutes > 0
        ? Math.min(body.durationMinutes, 1440)
        : 0;
    const bufferMinutes =
      typeof body.bufferMinutes === 'number' && Number.isInteger(body.bufferMinutes) && body.bufferMinutes >= 0
        ? Math.min(body.bufferMinutes, 480)
        : 0;
    const appointmentDate =
      typeof body.appointmentDate === 'string' ? body.appointmentDate.trim() : '';
    const startTime = typeof body.startTime === 'string' ? body.startTime.trim() : '';
    const endTime = typeof body.endTime === 'string' ? body.endTime.trim() : '';
    const timezone =
      typeof body.timezone === 'string' && body.timezone.trim()
        ? body.timezone.trim().slice(0, 64)
        : 'America/New_York';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().toLowerCase().slice(0, 200) : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim().slice(0, 32) : '';
    const vehicleType = typeof body.vehicleType === 'string' ? body.vehicleType.trim().slice(0, 40) : '';
    const vehicleMake = typeof body.vehicleMake === 'string' ? body.vehicleMake.trim().slice(0, 60) : '';
    const vehicleModel = typeof body.vehicleModel === 'string' ? body.vehicleModel.trim().slice(0, 60) : '';
    const vehicleYear = typeof body.vehicleYear === 'string' ? body.vehicleYear.trim().slice(0, 10) : '';
    const vehicleColor = typeof body.vehicleColor === 'string' ? body.vehicleColor.trim().slice(0, 40) : '';
    const vehicleCondition = typeof body.vehicleCondition === 'string' ? body.vehicleCondition.trim().slice(0, 40) : '';
    const vehicleNotes = typeof body.vehicleNotes === 'string' ? body.vehicleNotes.trim().slice(0, 600) : '';
    const specialInstructions =
      typeof body.specialInstructions === 'string' ? body.specialInstructions.trim().slice(0, 1000) : '';
    const referencePhotoUrl =
      typeof body.referencePhotoUrl === 'string' ? body.referencePhotoUrl.trim().slice(0, 1000) : '';
    const communicationConsent = body.communicationConsent === true;

    const parseMin = (t: string): number | null => {
      if (!/^\d{2}:\d{2}$/.test(t)) return null;
      const [h, m] = t.split(':').map(Number);
      return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : null;
    };

    const startMinute = parseMin(startTime);
    const serviceEndMinute = parseMin(endTime);

    if (
      !bookingId ||
      !serviceId ||
      !serviceName ||
      durationMinutes < 15 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) ||
      startMinute === null ||
      serviceEndMinute === null ||
      serviceEndMinute <= startMinute ||
      customerName.length < 2 ||
      !isValidEmail(customerEmail) ||
      customerPhone.replace(/\D/g, '').length < 7 ||
      !vehicleType ||
      !vehicleMake ||
      !vehicleModel ||
      !/^\d{4}$/.test(vehicleYear) ||
      !vehicleCondition ||
      !communicationConsent ||
      !isSafeMediaUrl(referencePhotoUrl)
    ) {
      return res.status(400).json({
        synced: false,
        configured: true,
        status: 'failed',
        message: 'Invalid booking payload.',
      });
    }

    if (!bookingRef) {
      const cleanDate = appointmentDate.replace(/-/g, '').slice(2);
      bookingRef = `DD-${cleanDate}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    }

    try {
      // Authoritative server-side availability & anti-double-booking validation from Supabase
      const [settingsRes, hoursRes, blockedRes, slotsRes] = await Promise.all([
        sb.client.from('business_settings').select('*').eq('id', 'main').maybeSingle(),
        sb.client.from('business_hours').select('*').order('day_of_week', { ascending: true }),
        sb.client.from('blocked_dates').select('*'),
        sb.client.rpc('get_public_booking_slots', { p_from_date: appointmentDate }),
      ]);

      const dbSettings = !settingsRes.error && settingsRes.data ? settingsRes.data : null;
      const effectiveTz = String(dbSettings?.timezone || timezone || 'America/New_York');
      const minNoticeHours = Number(dbSettings?.min_notice_hours ?? 0);
      const maxHorizonDays = Math.max(7, Math.min(365, Number(dbSettings?.max_horizon_days ?? 60)));
      const effectiveStatus = dbSettings
        ? dbSettings.auto_confirm_bookings
          ? 'confirmed'
          : 'pending'
        : requestedStatus;

      // Validate against server clock (blocks past dates, notice violations, horizon violations)
      let resolvedTz = 'America/New_York';
      try {
        Intl.DateTimeFormat('en-US', { timeZone: effectiveTz });
        resolvedTz = effectiveTz;
      } catch {
        resolvedTz = 'America/New_York';
      }
      const nowParts = new Intl.DateTimeFormat('en-US', {
        timeZone: resolvedTz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      const gp = (t: string) => nowParts.find((p) => p.type === t)?.value || '';
      const nowDateStr = `${gp('year')}-${gp('month')}-${gp('day')}`;
      let nowH = parseInt(gp('hour'), 10);
      if (nowH === 24) nowH = 0;
      const nowMin = nowH * 60 + parseInt(gp('minute'), 10);
      const [yA, mA, dA] = appointmentDate.split('-').map(Number);
      const [yB, mB, dB] = nowDateStr.split('-').map(Number);
      const dayDiff = Math.round(
        (Date.UTC(yA, mA - 1, dA, 12) - Date.UTC(yB, mB - 1, dB, 12)) / 86400000
      );
      if (dayDiff < 0) {
        return res.status(400).json({
          synced: false,
          configured: true,
          status: 'failed',
          message: 'Cannot book appointments in the past.',
        });
      }
      if (dayDiff > maxHorizonDays) {
        return res.status(400).json({
          synced: false,
          configured: true,
          status: 'failed',
          message: `Appointments can only be booked up to ${maxHorizonDays} days in advance.`,
        });
      }
      if (dayDiff * 1440 + (startMinute - nowMin) < minNoticeHours * 60) {
        return res.status(400).json({
          synced: false,
          configured: true,
          status: 'failed',
          message: `Appointments require at least ${minNoticeHours} hours advance notice.`,
        });
      }

      const blockedEndMinute = Math.min(1440, Math.max(serviceEndMinute, startMinute + durationMinutes) + bufferMinutes);

      // Check blocked dates & blocked time slots from Supabase
      if (!blockedRes.error && Array.isArray(blockedRes.data)) {
        for (const blk of blockedRes.data as Array<Record<string, unknown>>) {
          const sDate = String(blk.start_date || '');
          const eDate = String(blk.end_date || '');
          const bType = String(blk.rule_type || '');
          if (appointmentDate >= sDate && appointmentDate <= eDate) {
            if (bType === 'single_date' || bType === 'date_range' || bType === 'holiday') {
              return res.status(409).json({
                synced: false,
                configured: true,
                status: 'conflict',
                message: 'Selected date is blocked or closed for a holiday.',
              });
            }
            if (bType === 'time_slot') {
              const bStart = parseMin(String(blk.start_time || ''));
              const bEnd = parseMin(String(blk.end_time || ''));
              if (bStart !== null && bEnd !== null && startMinute < bEnd && bStart < serviceEndMinute) {
                return res.status(409).json({
                  synced: false,
                  configured: true,
                  status: 'conflict',
                  message: 'Selected time overlaps a blocked time period.',
                });
              }
            }
          }
        }
      }

      // Check configured business hours from Supabase (if configured)
      if (!hoursRes.error && Array.isArray(hoursRes.data) && hoursRes.data.some((h) => h.is_configured)) {
        const special = (!blockedRes.error && Array.isArray(blockedRes.data) ? blockedRes.data : []).find(
          (b) =>
            b.rule_type === 'special_hours' &&
            appointmentDate >= String(b.start_date || '') &&
            appointmentDate <= String(b.end_date || '')
        );
        const windows: Array<{ start: number; end: number }> = [];
        if (special) {
          const sStart = parseMin(String(special.start_time || ''));
          const sEnd = parseMin(String(special.end_time || ''));
          if (sStart !== null && sEnd !== null && sEnd > sStart) {
            windows.push({ start: sStart, end: sEnd });
          }
        } else {
          const dow = new Date(Date.UTC(yA, mA - 1, dA, 12)).getUTCDay();
          const dayRule = (hoursRes.data as Array<Record<string, unknown>>).find(
            (h) => Number(h.day_of_week) === dow
          );
          if (dayRule && dayRule.is_configured === true && dayRule.is_open === true) {
            const openMin = parseMin(String(dayRule.open_time || ''));
            const closeMin = parseMin(String(dayRule.close_time || ''));
            if (openMin !== null && closeMin !== null && closeMin > openMin) {
              const bStart = parseMin(String(dayRule.break_start || ''));
              const bEnd = parseMin(String(dayRule.break_end || ''));
              if (bStart !== null && bEnd !== null && bStart > openMin && bEnd < closeMin && bEnd > bStart) {
                windows.push({ start: openMin, end: bStart }, { start: bEnd, end: closeMin });
              } else {
                windows.push({ start: openMin, end: closeMin });
              }
            }
            const s2Open = parseMin(String(dayRule.second_open_time || ''));
            const s2Close = parseMin(String(dayRule.second_close_time || ''));
            if (s2Open !== null && s2Close !== null && s2Close > s2Open) {
              windows.push({ start: s2Open, end: s2Close });
            }
          }
        }
        if (windows.length === 0 || !windows.some((w) => startMinute >= w.start && serviceEndMinute <= w.end)) {
          return res.status(409).json({
            synced: false,
            configured: true,
            status: 'conflict',
            message: 'Selected time falls outside configured business operating hours.',
          });
        }
      }

      // Check existing active bookings overlap via PII-free Supabase RPC
      if (!slotsRes.error && Array.isArray(slotsRes.data)) {
        for (const slot of slotsRes.data as Array<Record<string, unknown>>) {
          if (String(slot.appointment_date || '') !== appointmentDate) continue;
          const sStart = parseMin(String(slot.start_time || ''));
          const sEndRaw = parseMin(String(slot.end_time || ''));
          const sDur = Math.max(15, Number(slot.duration_minutes || 60));
          const sBuf = Math.max(0, Number(slot.buffer_minutes || 0));
          if (sStart === null) continue;
          const sEnd = Math.min(1440, Math.max(sEndRaw ?? sStart + sDur, sStart + sDur) + sBuf);
          if (startMinute < sEnd && sStart < blockedEndMinute) {
            return res.status(409).json({
              synced: false,
              configured: true,
              status: 'conflict',
              message: 'This time slot was just reserved by another customer. Please choose another available time.',
            });
          }
        }
      }

      const insertBooking = async (refCode: string) =>
        sb.client.from('bookings').insert([
          {
            booking_id: bookingId,
            booking_ref: refCode,
            status: effectiveStatus,
            service_id: serviceId,
            service_name: serviceName,
            selected_addons: selectedAddons,
            addon_total_cents: addonTotalCents,
            base_price_cents: basePriceCents,
            total_price_cents: totalPriceCents,
            duration_minutes: durationMinutes,
            buffer_minutes: bufferMinutes,
            appointment_date: appointmentDate,
            start_time: startTime,
            end_time: endTime,
            timezone: resolvedTz,
            customer_name: customerName,
            customer_email: customerEmail,
            customer_phone: customerPhone,
            vehicle_type: vehicleType,
            vehicle_make: vehicleMake,
            vehicle_model: vehicleModel,
            vehicle_year: vehicleYear,
            vehicle_color: vehicleColor,
            vehicle_condition: vehicleCondition,
            vehicle_notes: vehicleNotes,
            special_instructions: specialInstructions,
            reference_photo_url: referencePhotoUrl,
            communication_consent: communicationConsent,
          },
        ]);

      let { error } = await insertBooking(bookingRef);

      // Retry once with a fresh booking reference if booking_ref collided
      if (error && error.code === '23505' && (error.message || '').includes('booking_ref')) {
        const cleanDate = appointmentDate.replace(/-/g, '').slice(2);
        bookingRef = `DD-${cleanDate}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const retry = await insertBooking(bookingRef);
        error = retry.error;
      }

      if (error) {
        if (error.code === '23P01') {
          return res.status(409).json({
            synced: false,
            configured: true,
            status: 'conflict',
            message: 'This time slot was just reserved by another customer. Please choose another available time.',
          });
        }
        if (error.code === '23505') {
          return res.json({
            synced: true,
            configured: true,
            status: 'synced',
            bookingId,
            bookingRef,
            bookingStatus: effectiveStatus,
            message: 'Booking already recorded in Supabase.',
          });
        }
        if (error.code === 'PGRST205') {
          return res.status(503).json({
            synced: false,
            configured: true,
            status: 'table_missing',
            errorCode: error.code,
            message: 'Supabase table public.bookings has not been created yet. Run supabase/schema.sql in Supabase SQL Editor.',
          });
        }
        if (error.code === '42501') {
          return res.status(503).json({
            synced: false,
            configured: true,
            status: 'permission_denied',
            errorCode: error.code,
            message:
              'Supabase denied public booking insert (42501). Run supabase/schema.sql in Supabase SQL Editor to apply public INSERT grants and RLS policies.',
          });
        }
        console.error('Supabase booking insert error:', error.code, error.message);
        return res.status(502).json({
          synced: false,
          configured: true,
          status: 'failed',
          errorCode: error.code || null,
          message: 'Unable to save booking to Supabase. Please try again or call us directly.',
        });
      }

      return res.json({
        synced: true,
        configured: true,
        status: 'synced',
        bookingId,
        bookingRef,
        bookingStatus: effectiveStatus,
        message: 'Booking saved to Supabase.',
      });
    } catch (err) {
      console.error('Supabase booking sync error:', err);
      return res.status(500).json({
        synced: false,
        configured: true,
        status: 'failed',
        message: 'Unexpected error while saving booking to Supabase.',
      });
    }
  });

  // Authoritative contact/booking inquiry endpoint backed by Supabase public.contact_inquiries
  app.post('/api/supabase/inquiries', supabaseLimiter, async (req, res) => {
    const sb = getSupabaseClient();
    if (!sb) {
      return res.status(503).json({
        synced: false,
        configured: false,
        status: 'skipped_unconfigured',
        message:
          'Supabase backend is not configured. Set SUPABASE_PROJECT_ID (or SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY in environment secrets.',
      });
    }

    const body = req.body as Record<string, unknown>;
    const inquiryId =
      typeof body.inquiryId === 'string' && body.inquiryId.trim()
        ? body.inquiryId.trim().slice(0, 120)
        : `inq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const vehicleInfo = typeof body.vehicleInfo === 'string' ? body.vehicleInfo.trim().slice(0, 160) : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';

    if (name.length < 2 || !isValidEmail(email) || message.length < 5) {
      return res.status(400).json({
        synced: false,
        configured: true,
        status: 'failed',
        message: 'Invalid contact inquiry payload.',
      });
    }

    try {
      const { error } = await sb.client.from('contact_inquiries').insert([
        {
          inquiry_id: inquiryId,
          name,
          email,
          phone,
          vehicle_info: vehicleInfo,
          message,
          status: 'new',
        },
      ]);

      if (error) {
        if (error.code === '23505') {
          return res.json({
            synced: true,
            configured: true,
            status: 'synced',
            inquiryId,
            message: 'Inquiry already recorded in Supabase.',
          });
        }
        if (error.code === 'PGRST205') {
          return res.status(503).json({
            synced: false,
            configured: true,
            status: 'table_missing',
            errorCode: error.code,
            message:
              'Supabase table public.contact_inquiries has not been created yet. Run supabase/schema.sql in Supabase SQL Editor.',
          });
        }
        if (error.code === '42501') {
          return res.status(503).json({
            synced: false,
            configured: true,
            status: 'permission_denied',
            errorCode: error.code,
            message:
              'Supabase denied public inquiry insert (42501). Run supabase/schema.sql in Supabase SQL Editor to apply public INSERT grants and RLS policies.',
          });
        }
        console.error('Supabase inquiry insert error:', error.code, error.message);
        return res.status(502).json({
          synced: false,
          configured: true,
          status: 'failed',
          errorCode: error.code || null,
          message: 'Unable to save inquiry to Supabase.',
        });
      }

      return res.json({
        synced: true,
        configured: true,
        status: 'synced',
        inquiryId,
        message: 'Inquiry saved to Supabase.',
      });
    } catch (err) {
      console.error('Supabase inquiry sync error:', err);
      return res.status(500).json({
        synced: false,
        configured: true,
        status: 'failed',
        message: 'Unexpected error while saving inquiry to Supabase.',
      });
    }
  });

  // Safe image upload endpoint (JPEG, PNG, WebP up to 5MB)
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  app.post('/api/uploads', uploadLimiter, (req, res) => {
    upload.single('file')(req, res, (uploadErr) => {
      if (uploadErr) {
        const message =
          uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'Image exceeds the 5MB maximum size.'
            : 'Invalid file upload request.';
        return res.status(400).json({ error: message });
      }
      try {
        if (!req.file || !req.file.buffer) {
          return res.status(400).json({ error: 'No image file provided.' });
        }
        const ext = detectImageExtension(req.file.buffer);
        if (!ext) {
          return res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are supported.' });
        }
        const filename = `${crypto.randomUUID()}${ext}`;
        const destination = path.resolve(UPLOADS_DIR, filename);
        if (!destination.startsWith(UPLOADS_DIR + path.sep)) {
          return res.status(400).json({ error: 'Invalid upload destination.' });
        }
        fs.writeFileSync(destination, req.file.buffer);
        return res.json({ url: `/uploads/${filename}`, size: req.file.size });
      } catch (err) {
        console.error('Upload failed:', err);
        return res.status(500).json({ error: 'Failed to store uploaded image.' });
      }
    });
  });

  // Transactional email dispatch via Resend (honestly reports when unconfigured)
  app.post('/api/notifications/email', emailLimiter, async (req, res) => {
    try {
      const { template, to, data } = req.body as EmailPayload;
      if (!template || !ALLOWED_TEMPLATES.has(template)) {
        return res.status(400).json({ sent: false, configured: false, error: 'Unsupported email template.' });
      }

      const apiKey = process.env.RESEND_API_KEY?.trim();
      const from = process.env.EMAIL_FROM?.trim();
      const recipient =
        template.startsWith('admin_') && (!to || !isValidEmail(to))
          ? process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || ''
          : (to || '').trim();

      if (!apiKey || !from) {
        return res.status(200).json({
          sent: false,
          configured: false,
          status: 'skipped_unconfigured',
          message:
            'Transactional email is not yet configured. Set RESEND_API_KEY and EMAIL_FROM in environment variables to send emails.',
        });
      }

      if (!recipient || !isValidEmail(recipient)) {
        return res.status(400).json({
          sent: false,
          configured: true,
          status: 'failed',
          message: 'Valid recipient email address is required.',
        });
      }

      const { subject, html } = buildBrandedEmail(template, data || {});
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [recipient],
          subject,
          html,
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        console.error('Resend API failure:', response.status, text);
        return res.status(502).json({
          sent: false,
          configured: true,
          status: 'failed',
          message: 'Email provider rejected the delivery request.',
        });
      }

      const result = (await response.json()) as { id?: string };
      return res.json({
        sent: true,
        configured: true,
        status: 'sent',
        providerId: result.id || null,
        message: 'Confirmation email sent.',
      });
    } catch (err) {
      console.error('Email dispatch error:', err);
      return res.status(500).json({
        sent: false,
        configured: Boolean(process.env.RESEND_API_KEY),
        status: 'failed',
        message: 'Unexpected error while attempting email delivery.',
      });
    }
  });

  // Dynamic robots.txt and sitemap.xml for local SEO
  app.get('/robots.txt', (req, res) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const routes = ['/', '/services', '/gallery', '/about', '/contact', '/book'];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes
      .map(
        (r) =>
          `  <url><loc>${baseUrl}${r}</loc><changefreq>${r === '/' || r === '/services' ? 'weekly' : 'monthly'}</changefreq></url>`
      )
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dynamic Detailing server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
