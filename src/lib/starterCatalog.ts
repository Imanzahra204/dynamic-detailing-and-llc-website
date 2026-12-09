import {
  STUDIO_MEDIA,
  type BusinessHourRecord,
  type ServiceRecord,
} from '../types';

export const STARTER_SERVICE_IDS = [
  'starter-full-detail',
  'starter-deep-interior',
  'starter-exterior-wash-wax',
  'starter-pet-hair-removal',
  'starter-wheel-chrome',
  'starter-rv-camper',
  'starter-mobile-detail',
] as const;

export const STARTER_BOOKING_SERVICES: ServiceRecord[] = [
  {
    id: 'starter-full-detail',
    name: 'Full Interior & Exterior Detail',
    slug: 'full-interior-exterior-detail',
    category: 'Full Interior & Exterior Detail',
    shortDescription:
      'Complete inside-and-out restoration including deep cabin cleaning, hand wash, wax protection, and wheel detailing.',
    description:
      'Comprehensive interior and exterior vehicle detailing for cars, trucks, and SUVs. Includes thorough vacuuming, surface cleaning and conditioning, hand exterior wash, protective wax application, wheel and tire cleaning, and glass polishing. Final rate confirmed upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 240,
    bufferMinutes: 30,
    imageUrl: STUDIO_MEDIA.exteriorPaint,
    eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck', 'Van', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 0,
  },
  {
    id: 'starter-deep-interior',
    name: 'Deep Interior Cleaning',
    slug: 'deep-interior-cleaning',
    category: 'Interior Detailing',
    shortDescription:
      'Intensive cabin restoration covering carpets, upholstery, leather, vents, crevices, stains, and odor-causing buildup.',
    description:
      'Thorough interior deep clean tailored to daily drivers, family vehicles, and work trucks. Covers vacuuming, steam and extraction cleaning, dash/console/door panel detailing, leather cleaning and conditioning, and streak-free interior glass. Final rate confirmed upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 180,
    bufferMinutes: 30,
    imageUrl: STUDIO_MEDIA.interiorLeather,
    eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck', 'Van', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 1,
  },
  {
    id: 'starter-exterior-wash-wax',
    name: 'Exterior Wash & Wax',
    slug: 'exterior-wash-wax',
    category: 'Wash & Wax',
    shortDescription:
      'Safe hand wash, bug and road-film removal, wheel face cleaning, tire dressing, and glossy protective wax.',
    description:
      'Detailed hand exterior wash and protective wax treatment designed to restore deep gloss and shield paintwork from road grime and weather. Includes hand drying, exterior trim refresh, wheel cleaning, and glass finish. Final rate confirmed upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 90,
    bufferMinutes: 30,
    imageUrl: STUDIO_MEDIA.heroCar,
    eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck', 'Van', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 2,
  },
  {
    id: 'starter-pet-hair-removal',
    name: 'Pet Hair Removal & Cabin Refresh',
    slug: 'pet-hair-removal-cabin-refresh',
    category: 'Pet Hair Removal',
    shortDescription:
      'Dedicated extraction of embedded pet hair from carpets, seats, and cargo areas paired with a thorough interior clean.',
    description:
      'Specialized multi-stage pet hair extraction using detail brushes, rubber agitation tools, and deep vacuuming to lift stubborn hair from fabric seats, floor mats, and cargo liners, finished with surface wipe-down and glass cleaning. Final rate confirmed upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 120,
    bufferMinutes: 30,
    imageUrl: STUDIO_MEDIA.interiorLeather,
    eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck', 'Van', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 3,
  },
  {
    id: 'starter-wheel-chrome',
    name: 'Wheel & Chrome Cleaning',
    slug: 'wheel-chrome-cleaning',
    category: 'Wheel & Chrome Cleaning',
    shortDescription:
      'Deep brake-dust decontamination for wheels, barrels, lug nuts, tires, and bright chrome trim.',
    description:
      'Focused wheel, tire, and chrome restoration removing baked-on brake dust and road tar from wheel faces, inner barrels, calipers, and brightwork, finished with a clean satin tire dressing. Final rate confirmed upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 60,
    bufferMinutes: 15,
    imageUrl: STUDIO_MEDIA.wheelChrome,
    eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck', 'Van', 'RV / Camper', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 4,
  },
  {
    id: 'starter-rv-camper',
    name: 'RV & Camper Detailing',
    slug: 'rv-camper-detailing',
    category: 'RV / Camper Detailing',
    shortDescription:
      'Exterior wash, oxidation and grime removal, and interior cabin care for RVs, motorhomes, and travel trailers.',
    description:
      'Specialized detailing service for RVs, campers, and fifth-wheels. Specify your RV length and whether you need interior, exterior, or full detailing in the vehicle notes. Final rate confirmed upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 300,
    bufferMinutes: 30,
    imageUrl: STUDIO_MEDIA.studioBay,
    eligibleVehicleTypes: ['RV / Camper', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 5,
  },
  {
    id: 'starter-mobile-detail',
    name: 'Mobile Detailing Appointment',
    slug: 'mobile-detailing-appointment',
    category: 'Mobile Detailing',
    shortDescription:
      'On-site interior and/or exterior detailing brought to your home or workplace in the Altoona, PA area.',
    description:
      'Convenient mobile detailing at your Altoona-area location. Include your service address and preferred interior/exterior focus in the booking instructions so our team can confirm mobile coverage and pricing upon inspection.',
    startingPriceCents: null,
    priceNote: 'Price upon inspection',
    durationMinutes: 180,
    bufferMinutes: 30,
    imageUrl: STUDIO_MEDIA.studioBay,
    eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck', 'Van', 'RV / Camper', 'Other'],
    isActive: true,
    isPublished: true,
    onlineBookingEnabled: true,
    displayOrder: 6,
  },
];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/**
 * Fallback scheduling window used only when no custom business_hours documents
 * have been saved by the admin yet, so customers are never blocked from selecting
 * dates and times while the owner finalizes exact hours in /admin.
 */
export const DEFAULT_FALLBACK_HOURS: BusinessHourRecord[] = WEEKDAY_NAMES.map((dayName, idx) => {
  const isOpen = idx >= 1 && idx <= 6; // Mon-Sat 8:00 AM - 5:00 PM
  return {
    id: `day_${idx}`,
    dayOfWeek: idx,
    dayName,
    isOpen,
    isConfigured: true,
    openTime: isOpen ? '08:00' : '',
    closeTime: isOpen ? '17:00' : '',
    breakStart: '',
    breakEnd: '',
    secondOpenTime: '',
    secondCloseTime: '',
  };
});
