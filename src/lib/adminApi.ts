import type {
  AdminUserRecord,
  BlockedDateRecord,
  BookingRecord,
  BookingStatus,
  BusinessHourRecord,
  BusinessSettingsRecord,
  ContactInquiryRecord,
  CustomerNoteRecord,
  GalleryImageRecord,
  NotificationLogRecord,
  PaymentStatus,
  ServiceAddonRecord,
  ServiceRecord,
  StaffMemberRecord,
  TestimonialRecord,
} from '../types';

export interface AdminDashboardPayload {
  bookings: BookingRecord[];
  services: ServiceRecord[];
  hours: BusinessHourRecord[];
  blockedDates: BlockedDateRecord[];
  settings: BusinessSettingsRecord | null;
  gallery: GalleryImageRecord[];
  testimonials: TestimonialRecord[];
  customerNotes: CustomerNoteRecord[];
  inquiries: ContactInquiryRecord[];
  notificationLogs: NotificationLogRecord[];
  staff: StaffMemberRecord[];
  adminUsers: AdminUserRecord[];
  missingTables: string[];
}

export type HealthCheckStatus = 'PASS' | 'FAIL' | 'NOT CONFIGURED';

export interface BackendHealthCheckItem {
  id: string;
  label: string;
  status: HealthCheckStatus;
  summary: string;
  detail?: string;
}

export interface BackendHealthAuditReport {
  checkedAt: string;
  projectHost: string | null;
  overallStatus: HealthCheckStatus;
  passCount: number;
  failCount: number;
  notConfiguredCount: number;
  emailConfigured: boolean;
  missingEmailEnvVars: string[];
  checks: BackendHealthCheckItem[];
}

async function adminRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Admin request failed (${res.status}).`);
  }
  return data;
}

export const adminApi = {
  fetchDashboardData: () => adminRequest<AdminDashboardPayload>('/api/admin/data'),

  fetchBackendHealth: () => adminRequest<BackendHealthAuditReport>('/api/admin/backend-health'),

  updateBooking: (
    bookingId: string,
    payload: {
      status?: BookingStatus;
      paidAmountCents?: number;
      paymentStatus?: PaymentStatus;
      internalNotes?: string;
      appointmentDate?: string;
      startTime?: string;
      endTime?: string;
    }
  ) =>
    adminRequest<{ ok: boolean }>(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  logNotification: (payload: {
    bookingId: string;
    recipientEmail: string;
    template: string;
    status: 'sent' | 'skipped_unconfigured' | 'failed';
    detail: string;
  }) => adminRequest<{ ok: boolean }>('/api/admin/notification-logs', { method: 'POST', body: payload }),

  saveService: (payload: Omit<ServiceRecord, 'createdAt' | 'updatedAt'>) =>
    adminRequest<{ ok: boolean }>('/api/admin/services', { method: 'POST', body: payload }),

  toggleServicePublish: (serviceId: string, isPublished: boolean) =>
    adminRequest<{ ok: boolean }>(`/api/admin/services/${encodeURIComponent(serviceId)}`, {
      method: 'PATCH',
      body: { isPublished },
    }),

  updateService: (
    serviceId: string,
    patch: {
      isPublished?: boolean;
      isActive?: boolean;
      onlineBookingEnabled?: boolean;
      startingPriceCents?: number | null;
      durationMinutes?: number;
      bufferMinutes?: number;
      priceNote?: string;
    }
  ) =>
    adminRequest<{ ok: boolean }>(`/api/admin/services/${encodeURIComponent(serviceId)}`, {
      method: 'PATCH',
      body: patch,
    }),

  deleteService: (serviceId: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/services/${encodeURIComponent(serviceId)}`, {
      method: 'DELETE',
    }),

  importStarterServices: (services: Array<Omit<ServiceRecord, 'createdAt' | 'updatedAt'>>) =>
    adminRequest<{ ok: boolean }>('/api/admin/services/import-starters', {
      method: 'POST',
      body: { services },
    }),

  listServiceAddons: (serviceId: string) =>
    adminRequest<{ addons: ServiceAddonRecord[] }>(
      `/api/admin/services/${encodeURIComponent(serviceId)}/addons`
    ),

  createServiceAddon: (serviceId: string, payload: Omit<ServiceAddonRecord, 'createdAt' | 'updatedAt'>) =>
    adminRequest<{ ok: boolean }>(`/api/admin/services/${encodeURIComponent(serviceId)}/addons`, {
      method: 'POST',
      body: payload,
    }),

  deleteServiceAddon: (serviceId: string, addonId: string) =>
    adminRequest<{ ok: boolean }>(
      `/api/admin/services/${encodeURIComponent(serviceId)}/addons/${encodeURIComponent(addonId)}`,
      { method: 'DELETE' }
    ),

  saveHoursAndRules: (payload: {
    hours: BusinessHourRecord[];
    settings: BusinessSettingsRecord;
  }) => adminRequest<{ ok: boolean }>('/api/admin/hours', { method: 'PUT', body: payload }),

  addBlockedDate: (payload: Omit<BlockedDateRecord, 'createdAt' | 'updatedAt'>) =>
    adminRequest<{ ok: boolean }>('/api/admin/blocked-dates', { method: 'POST', body: payload }),

  deleteBlockedDate: (blockId: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/blocked-dates/${encodeURIComponent(blockId)}`, {
      method: 'DELETE',
    }),

  saveCustomerNote: (payload: {
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    preferredVehicle: string;
    internalNotes: string;
  }) => adminRequest<{ ok: boolean }>('/api/admin/customers', { method: 'POST', body: payload }),

  createGalleryItem: (payload: Omit<GalleryImageRecord, 'createdAt' | 'updatedAt'>) =>
    adminRequest<{ ok: boolean }>('/api/admin/gallery', { method: 'POST', body: payload }),

  updateGalleryItem: (id: string, patch: { isPublished?: boolean; isFeatured?: boolean }) =>
    adminRequest<{ ok: boolean }>(`/api/admin/gallery/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    }),

  deleteGalleryItem: (id: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/gallery/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createTestimonial: (payload: Omit<TestimonialRecord, 'createdAt' | 'updatedAt'>) =>
    adminRequest<{ ok: boolean }>('/api/admin/testimonials', { method: 'POST', body: payload }),

  updateTestimonial: (id: string, patch: { isApproved?: boolean; isFeatured?: boolean }) =>
    adminRequest<{ ok: boolean }>(`/api/admin/testimonials/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    }),

  deleteTestimonial: (id: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/testimonials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  updateInquiryStatus: (id: string, status: 'new' | 'replied' | 'archived') =>
    adminRequest<{ ok: boolean }>(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { status },
    }),

  saveSettings: (settings: BusinessSettingsRecord) =>
    adminRequest<{ ok: boolean }>('/api/admin/settings', { method: 'PUT', body: settings }),

  addStaffMember: (payload: Omit<StaffMemberRecord, 'createdAt' | 'updatedAt'>) =>
    adminRequest<{ ok: boolean }>('/api/admin/staff', { method: 'POST', body: payload }),

  deleteStaffMember: (id: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  upsertAdminUser: (payload: {
    userId: string;
    email: string;
    displayName: string;
    role: 'owner' | 'admin' | 'staff';
  }) => adminRequest<{ ok: boolean }>('/api/admin/admin-users', { method: 'POST', body: payload }),

  deleteAdminUser: (userId: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/admin-users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    }),
};
