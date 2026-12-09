import type { Timestamp } from 'firebase/firestore';

export const BRAND_LOGO_URL = '/assets/aistudio/image_94f6860d.png';

export const STUDIO_MEDIA = {
  heroCar: '/src/assets/images/hero_black_performance_car_1795768274462.jpg',
  studioBay: '/src/assets/images/studio_detailing_bay_1795768273864.jpg',
  interiorLeather: '/src/assets/images/detail_interior_leather_1795768275560.jpg',
  exteriorPaint: '/src/assets/images/detail_exterior_paint_1795768276234.jpg',
  wheelChrome: '/src/assets/images/detail_wheel_chrome_1795768276477.jpg',
} as const;

export const VEHICLE_TYPES = [
  'Sedan',
  'Coupe',
  'SUV',
  'Truck',
  'Van',
  'RV / Camper',
  'Other',
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const VEHICLE_CONDITIONS = [
  'Showroom Maintenance',
  'Light',
  'Moderate',
  'Heavy',
] as const;

export type VehicleCondition = (typeof VEHICLE_CONDITIONS)[number];

export const SUGGESTED_SERVICE_CATEGORIES = [
  'Interior Detailing',
  'Exterior Detailing',
  'Full Interior & Exterior Detail',
  'Pet Hair Removal',
  'Wash & Wax',
  'Wheel & Chrome Cleaning',
  'RV / Camper Detailing',
  'Mobile Detailing',
  'Custom Detailing Requests',
] as const;

export const GALLERY_CATEGORIES = [
  'Before & After',
  'Interior Detailing',
  'Exterior Detailing',
  'Cars & Trucks',
  'RVs & Campers',
  'Wheel & Chrome',
] as const;

export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];

export const BOOKING_STATUSES = [
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'rejected',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type PaymentStatus = 'unpaid' | 'deposit_paid' | 'paid' | 'refunded';

export interface ServiceRecord {
  id: string;
  name: string;
  slug: string;
  category: string;
  shortDescription: string;
  description: string;
  startingPriceCents: number | null;
  priceNote: string;
  durationMinutes: number;
  bufferMinutes: number;
  imageUrl: string;
  eligibleVehicleTypes: VehicleType[];
  isActive: boolean;
  isPublished: boolean;
  onlineBookingEnabled: boolean;
  displayOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ServiceAddonRecord {
  id: string;
  serviceId: string;
  name: string;
  description: string;
  priceCents: number;
  durationMinutes: number;
  isActive: boolean;
  isPublished: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BookingRecord {
  id: string;
  bookingRef: string;
  status: BookingStatus;
  serviceId: string;
  serviceName: string;
  selectedAddons: string[];
  addonTotalCents: number;
  basePriceCents: number | null;
  totalPriceCents: number | null;
  paidAmountCents: number;
  paymentStatus: PaymentStatus;
  durationMinutes: number;
  bufferMinutes: number;
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  startMinute: number;
  endMinute: number;
  timezone: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  vehicleType: VehicleType;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleColor?: string;
  vehicleCondition: VehicleCondition;
  vehicleNotes: string;
  specialInstructions: string;
  referencePhotoUrl: string;
  communicationConsent: boolean;
  internalNotes: string;
  expiresAtMs: number | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminUserRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin' | 'staff';
  createdAt?: Timestamp;
}

export interface BookingSlotRecord {
  id: string;
  bookingId: string;
  appointmentDate: string;
  startMinute: number;
  endMinute: number;
  status: BookingStatus;
  expiresAtMs: number | null;
}

export interface BusinessHourRecord {
  id: string;
  dayOfWeek: number; // 0=Sunday .. 6=Saturday
  dayName: string;
  isOpen: boolean;
  isConfigured: boolean;
  openTime: string;
  closeTime: string;
  breakStart: string;
  breakEnd: string;
  secondOpenTime: string;
  secondCloseTime: string;
  updatedAt?: Timestamp;
}

export type BlockedDateType =
  | 'single_date'
  | 'date_range'
  | 'time_slot'
  | 'holiday'
  | 'special_hours';

export interface BlockedDateRecord {
  id: string;
  type: BlockedDateType;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  reason: string;
  isHoliday: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GalleryImageRecord {
  id: string;
  title: string;
  caption: string;
  category: GalleryCategory;
  imageUrl: string;
  beforeImageUrl: string;
  isBeforeAfter: boolean;
  isFeatured: boolean;
  isPublished: boolean;
  displayOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TestimonialRecord {
  id: string;
  authorName: string;
  vehicleLabel: string;
  rating: number;
  quote: string;
  source: 'Google' | 'Facebook' | 'Direct';
  isApproved: boolean;
  isFeatured: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomerNoteRecord {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  internalNotes: string;
  preferredVehicle: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ContactInquiryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  vehicleInfo: string;
  message: string;
  status: 'new' | 'replied' | 'archived';
  createdAt?: Timestamp;
}

export interface NotificationLogRecord {
  id: string;
  bookingId: string;
  recipientEmail: string;
  template: string;
  status: 'sent' | 'skipped_unconfigured' | 'failed';
  detail: string;
  createdAt?: Timestamp;
}

export interface StaffMemberRecord {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
  workingDays: number[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BusinessSettingsRecord {
  businessName: string;
  phone: string;
  email: string;
  address: string;
  addressConfirmed: boolean;
  cityState: string;
  instagramUrl: string;
  instagramHandle: string;
  facebookUrl: string;
  googleMapsUrl: string;
  logoUrl: string;
  publicRating: number;
  publicReviewCount: number;
  timezone: string;
  slotIntervalMinutes: number;
  defaultBufferMinutes: number;
  minNoticeHours: number;
  maxHorizonDays: number;
  autoConfirmBookings: boolean;
  pendingHoldMinutes: number;
  cancellationPolicy: string;
  heroHeadline: string;
  heroSubheadline: string;
  seoTitle: string;
  seoDescription: string;
}

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettingsRecord = {
  businessName: "Dynamic Detailing & Custom’s LLC",
  phone: '(814) 232-7863',
  email: '',
  address: '215 Union Ave, Altoona, PA 16602',
  addressConfirmed: false,
  cityState: 'Altoona, Pennsylvania',
  instagramUrl: 'https://www.instagram.com/dynamic_detailing24/',
  instagramHandle: '@dynamic_detailing24',
  facebookUrl: 'https://www.facebook.com/people/Dynamic-Detailing-Customs-LLC/61560536350500/',
  googleMapsUrl: 'https://www.google.com/maps/place/Dynamic+Detailing+%26+Custom%E2%80%99s+LLC/',
  logoUrl: BRAND_LOGO_URL,
  publicRating: 4.8,
  publicReviewCount: 33,
  timezone: 'America/New_York',
  slotIntervalMinutes: 30,
  defaultBufferMinutes: 30,
  minNoticeHours: 24,
  maxHorizonDays: 60,
  autoConfirmBookings: false,
  pendingHoldMinutes: 60,
  cancellationPolicy:
    'Please notify us by phone at (814) 232-7863 as early as possible if you need to reschedule or cancel your detailing appointment.',
  heroHeadline: 'YOUR VEHICLE. OUR PASSION. PERFECTION IN EVERY DETAIL.',
  heroSubheadline:
    'Professional automotive detailing that brings back the shine, restores the interior, and makes every vehicle stand out.',
  seoTitle: "Dynamic Detailing & Custom’s LLC | Auto & RV Detailing in Altoona, PA",
  seoDescription:
    'Professional interior, exterior, RV, and mobile automotive detailing in Altoona, Pennsylvania. Schedule your appointment online.',
};

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const DEFAULT_UNCONFIGURED_HOURS: BusinessHourRecord[] = DAY_NAMES.map((dayName, idx) => ({
  id: `day_${idx}`,
  dayOfWeek: idx,
  dayName,
  isOpen: false,
  isConfigured: false,
  openTime: '',
  closeTime: '',
  breakStart: '',
  breakEnd: '',
  secondOpenTime: '',
  secondCloseTime: '',
}));
