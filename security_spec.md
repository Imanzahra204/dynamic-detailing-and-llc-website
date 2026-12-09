# Security Specification — Dynamic Detailing & Custom's LLC

## 1. Data Invariants
1. **Default-Deny Safety Net**: Any unmatched path is strictly denied (`allow read, write: if false`).
2. **PII Isolation**: Customer PII (`bookings`, `customers`, `contact_inquiries`, `notification_logs`, `admins`) is readable ONLY by verified administrators (`isAdmin()`). Public availability checks read ONLY PII-free projections (`booking_slots`, `slot_locks`, `business_hours`, `blocked_dates`).
3. **Unpublished Catalog Protection**: Public visitors can read `services`, `addons`, `gallery_images`, and `testimonials` ONLY when explicitly published/approved (`isPublished == true && isActive == true` or `isApproved == true`).
4. **Atomic Transactional Booking**: Creating a booking MUST atomically create its matching `booking_slots/{bookingId}` document and `slot_locks/{lockId}` documents (`existsAfter`) referencing an existing, active, published, online-bookable service.
5. **Double-Booking Immunity**: `slot_locks/{lockId}` prevents concurrent reservations of the same 15-minute bucket unless the existing lock is explicitly `released` or past its `expiresAtMs`.
6. **Admin Role Integrity**: No user can self-assign admin privileges or spoof an unverified email (`request.auth.token.email_verified == true` is mandatory).
7. **Temporal & Schema Integrity**: Every string has strict `.size()` bounds; every document ID matches `^[a-zA-Z0-9_\-]+$`; `createdAt == request.time` on create and remains immutable on update; `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **PII Scrape on Bookings**: Unauthenticated or non-admin `get`/`list` on `/bookings`.
2. **Unpublished Service Leak**: Public `get` or `list` on `/services/{id}` where `isPublished == false`.
3. **Ghost Field Injection (Shadow Write)**: Creating a booking with an extra field `{ isPaid: true, adminOverride: true }`.
4. **Admin Self-Escalation**: Non-admin user creating `/admins/{uid}` with `{ role: "owner" }`.
5. **Unverified Admin Email Spoof**: Request with `email: "teamcrevant@gmail.com"` and `email_verified: false`.
6. **ID Poisoning**: Document ID containing 200+ characters or illegal path characters (`../etc`).
7. **Orphaned Booking**: Creating `/bookings/{id}` without atomically creating `/booking_slots/{id}` or referencing a non-existent `serviceId`.
8. **Fake Paid Status on Public Create**: Public booking submission setting `status: "completed"`, `paymentStatus: "paid"`, or `paidAmountCents: 25000`.
9. **Double-Book Slot Lock Overwrite**: Overwriting an active, unexpired `/slot_locks/{lockId}` as a public customer.
10. **Immutable Timestamp Tampering**: Updating a service or booking while modifying `createdAt` or setting `updatedAt` to a client-chosen timestamp instead of `request.time`.
11. **Oversized Array / Payload DoW**: Creating a service with `eligibleVehicleTypes` containing 50 items or a 10KB `customerName`.
12. **Contact Inquiry Read/Update by Public User**: Public user attempting to `list` or `update` `/contact_inquiries`.
