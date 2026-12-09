/**
 * Security Rules Verification Specification — Dynamic Detailing & Custom's LLC
 * Covers all 12 adversarial payloads ("Dirty Dozen") from security_spec.md.
 * Run against Firebase Firestore Emulator with @firebase/rules-unit-testing when available.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid?: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'PII scrape on bookings by public visitor',
    operation: 'list',
    path: 'bookings',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unpublished service read by public visitor',
    operation: 'get',
    path: 'services/draft-service',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Ghost field injection on booking creation',
    operation: 'create',
    path: 'bookings/bk_ghost_1',
    auth: null,
    payload: { isPaid: true, adminOverride: true, status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Non-admin self-escalation in admins collection',
    operation: 'create',
    path: 'admins/attacker_uid',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'attacker_uid', email: 'attacker@example.com', displayName: 'Attacker', role: 'owner' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified email spoofing admin email',
    operation: 'list',
    path: 'bookings',
    auth: { uid: 'spoof_uid', email: 'teamcrevant@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Document ID poisoning with illegal characters',
    operation: 'create',
    path: 'contact_inquiries/bad..id$123',
    auth: null,
    payload: { name: 'Test', email: 'a@b.com', phone: '', vehicleInfo: '', message: 'Hello world', status: 'new' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned booking without atomic booking_slots doc',
    operation: 'create',
    path: 'bookings/bk_orphan',
    auth: null,
    payload: { serviceId: 'non_existent_service', status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Fake paid status and completed state on public booking create',
    operation: 'create',
    path: 'bookings/bk_fake_paid',
    auth: null,
    payload: { status: 'completed', paymentStatus: 'paid', paidAmountCents: 25000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Double-book overwrite of active unexpired slot lock',
    operation: 'update',
    path: 'slot_locks/2026-12-10_540',
    auth: null,
    payload: { status: 'active', bookingId: 'bk_hijack' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable createdAt tampering on service update',
    operation: 'update',
    path: 'services/svc_1',
    auth: { uid: 'admin_uid', email: 'teamcrevant@gmail.com', email_verified: true },
    payload: { createdAt: new Date(0) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized vehicle eligibility array / DoW payload',
    operation: 'create',
    path: 'services/svc_dow',
    auth: { uid: 'admin_uid', email: 'teamcrevant@gmail.com', email_verified: true },
    payload: { eligibleVehicleTypes: Array.from({ length: 50 }, () => 'Sedan') },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Public read/list of contact inquiries PII',
    operation: 'list',
    path: 'contact_inquiries',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
];
