import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isHoursConfigured } from '../lib/availability';
import { DEFAULT_FALLBACK_HOURS, STARTER_BOOKING_SERVICES } from '../lib/starterCatalog';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_UNCONFIGURED_HOURS,
  type BlockedDateRecord,
  type BookingSlotRecord,
  type BusinessHourRecord,
  type BusinessSettingsRecord,
  type GalleryImageRecord,
  type ServiceAddonRecord,
  type ServiceRecord,
  type StaffMemberRecord,
  type TestimonialRecord,
} from '../types';

interface StoreContextValue {
  settings: BusinessSettingsRecord;
  services: ServiceRecord[];
  serviceAddons: ServiceAddonRecord[];
  effectiveServices: ServiceRecord[];
  usingStarterServices: boolean;
  hours: BusinessHourRecord[];
  effectiveHours: BusinessHourRecord[];
  usingFallbackHours: boolean;
  blockedDates: BlockedDateRecord[];
  bookingSlots: BookingSlotRecord[];
  galleryImages: GalleryImageRecord[];
  testimonials: TestimonialRecord[];
  staff: StaffMemberRecord[];
  loading: boolean;
  error: string | null;
  retry: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<BusinessSettingsRecord>(DEFAULT_BUSINESS_SETTINGS);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [serviceAddons, setServiceAddons] = useState<ServiceAddonRecord[]>([]);
  const [hours, setHours] = useState<BusinessHourRecord[]>(DEFAULT_UNCONFIGURED_HOURS);
  const [blockedDates, setBlockedDates] = useState<BlockedDateRecord[]>([]);
  const [bookingSlots, setBookingSlots] = useState<BookingSlotRecord[]>([]);
  const [galleryImages, setGalleryImages] = useState<GalleryImageRecord[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialRecord[]>([]);
  const [staff, setStaff] = useState<StaffMemberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadPublicStore() {
      try {
        const res = await fetch('/api/public/store', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Storefront API returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          configured?: boolean;
          services?: ServiceRecord[] | null;
          serviceAddons?: ServiceAddonRecord[] | null;
          hours?: BusinessHourRecord[] | null;
          blockedDates?: BlockedDateRecord[] | null;
          bookingSlots?: BookingSlotRecord[] | null;
          settings?: BusinessSettingsRecord | null;
          gallery?: GalleryImageRecord[] | null;
          testimonials?: TestimonialRecord[] | null;
          staff?: StaffMemberRecord[] | null;
        };

        if (cancelled) return;

        if (data.configured) {
          if (data.settings) {
            setSettings({ ...DEFAULT_BUSINESS_SETTINGS, ...data.settings });
          } else {
            setSettings(DEFAULT_BUSINESS_SETTINGS);
          }

          if (Array.isArray(data.services)) {
            setServices(data.services);
          }

          if (Array.isArray(data.serviceAddons)) {
            setServiceAddons(data.serviceAddons);
          }

          if (Array.isArray(data.hours) && data.hours.length > 0) {
            const map = new Map<number, BusinessHourRecord>();
            DEFAULT_UNCONFIGURED_HOURS.forEach((h) => map.set(h.dayOfWeek, h));
            data.hours.forEach((h) => map.set(h.dayOfWeek, h));
            setHours(Array.from(map.values()).sort((a, b) => a.dayOfWeek - b.dayOfWeek));
          } else if (Array.isArray(data.hours)) {
            setHours(DEFAULT_UNCONFIGURED_HOURS);
          }

          if (Array.isArray(data.blockedDates)) {
            setBlockedDates(data.blockedDates);
          }

          if (Array.isArray(data.bookingSlots)) {
            setBookingSlots(data.bookingSlots);
          }

          if (Array.isArray(data.gallery)) {
            setGalleryImages(data.gallery);
          }

          if (Array.isArray(data.testimonials)) {
            setTestimonials(data.testimonials);
          }

          if (Array.isArray(data.staff)) {
            setStaff(data.staff);
          }
        }
        setError(null);
      } catch (err) {
        if (!cancelled) {
          console.warn('Supabase storefront load warning:', err);
          setError(
            'Unable to reach the live service catalog. Showing standard detailing services—you can retry or continue booking.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadPublicStore();

    const handleFocus = () => {
      void loadPublicStore();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocus);
    };
  }, [reloadNonce]);

  const usingStarterServices = services.length === 0;
  const effectiveServices = useMemo(
    () => (services.length > 0 ? services : STARTER_BOOKING_SERVICES),
    [services]
  );

  const usingFallbackHours = useMemo(() => !isHoursConfigured(hours), [hours]);
  const effectiveHours = useMemo(
    () => (usingFallbackHours ? DEFAULT_FALLBACK_HOURS : hours),
    [hours, usingFallbackHours]
  );

  return (
    <StoreContext.Provider
      value={{
        settings,
        services,
        serviceAddons,
        effectiveServices,
        usingStarterServices,
        hours,
        effectiveHours,
        usingFallbackHours,
        blockedDates,
        bookingSlots,
        galleryImages,
        testimonials,
        staff,
        loading,
        error,
        retry,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
