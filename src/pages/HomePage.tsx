import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Star,
  Phone,
  ExternalLink,
  Clock,
  CalendarCheck,
  ShieldCheck,
  Sparkles,
  Car,
  Truck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { BRAND_LOGO_URL, STUDIO_MEDIA } from '../types';
import { formatCents, formatDuration } from '../lib/timezone';
import { SmartImage } from '../components/SmartImage';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';

const WHY_CHOOSE_FEATURES = [
  {
    number: '01',
    title: 'Attention to Detail',
    body: 'Every seam, emblem, air vent, jamb, and trim line is addressed methodically—never rushed through an automated tunnel.',
    image: STUDIO_MEDIA.exteriorPaint,
    featured: true,
  },
  {
    number: '02',
    title: 'Interior Restoration',
    body: 'Deep carpet extraction, pet hair removal, leather conditioning, and stain treatment that bring daily-driven cabins back to life.',
    image: STUDIO_MEDIA.interiorLeather,
    featured: false,
  },
  {
    number: '03',
    title: 'Exterior Shine & Wheel Care',
    body: 'Hand washing, waxing, wheel barrel cleaning, and chrome polishing built to protect paintwork and deliver deep gloss.',
    image: STUDIO_MEDIA.wheelChrome,
    featured: false,
  },
  {
    number: '04',
    title: 'Cars, Trucks, SUVs & RVs',
    body: 'Equipped for daily drivers, lifted pickups, family SUVs, performance coupes, campers, and full-size RVs.',
    featured: false,
  },
  {
    number: '05',
    title: 'Mobile Detailing Availability',
    body: 'Convenient mobile detailing options available around Altoona, Pennsylvania for vehicles that are best serviced on-site.',
    featured: false,
  },
  {
    number: '06',
    title: 'Personalized Appointment Care',
    body: 'Scheduled one-on-one appointments so your vehicle receives dedicated time, clear communication, and consistent results.',
    featured: false,
  },
];

export function HomePage() {
  const { settings, effectiveServices, galleryImages, testimonials, loading } = useStore();
  const featuredServices = effectiveServices.slice(0, 6);
  const featuredGallery = galleryImages.filter((g) => g.isFeatured).slice(0, 4);
  const displayGallery = featuredGallery.length > 0 ? featuredGallery : galleryImages.slice(0, 4);
  const approvedTestimonials = testimonials.slice(0, 3);
  const cleanPhoneHref = `tel:${settings.phone.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="bg-[#050505] text-white">
      {/* HERO SECTION */}
      <section className="relative min-h-[84vh] flex items-center overflow-hidden border-b border-[#292C34]">
        {/* Full-bleed Studio Automotive Backdrop */}
        <div className="absolute inset-0">
          <SmartImage
            src={STUDIO_MEDIA.heroCar}
            alt="Professionally detailed black performance vehicle inside dark detailing studio"
            loading="eager"
            className="w-full h-full object-cover object-center scale-[1.01]"
          />
          {/* Measured high-contrast editorial scrim */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#050505] via-[#050505]/85 to-[#050505]/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-transparent to-[#050505]/40" />
          {/* Subtle electric-blue architectural ambient edge */}
          <div
            aria-hidden="true"
            className="absolute -bottom-24 left-1/4 w-[520px] h-[220px] bg-[#0755FF]/15 blur-[110px] pointer-events-none"
          />
        </div>

        <div className="relative z-10 max-w-[1280px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-20 md:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-8 space-y-7"
            >
              <div className="flex items-center gap-3 text-sm text-[#A1A1AA]">
                <span className="text-[#176BFF] font-medium">Altoona, Pennsylvania</span>
                <span aria-hidden="true">&middot;</span>
                <span>Auto, Truck, SUV, RV &amp; Mobile Detailing</span>
              </div>

              <h1 className="font-display font-bold uppercase tracking-tight leading-[1.02] text-[clamp(2.65rem,5.4vw,4.75rem)] text-white max-w-3xl">
                {settings.heroHeadline}
              </h1>

              <p className="text-base sm:text-lg text-[#A1A1AA] leading-relaxed max-w-2xl">
                {settings.heroSubheadline}
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-2">
                <Link
                  to="/book"
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold tracking-wider uppercase rounded-lg transition-colors duration-150 whitespace-nowrap"
                >
                  Book Your Detail
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/services"
                  className="inline-flex items-center justify-center gap-2 px-7 py-4 bg-[#101114]/90 hover:bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold tracking-wider uppercase rounded-lg transition-colors duration-150 whitespace-nowrap"
                >
                  Explore Our Services
                </Link>
              </div>
            </motion.div>

            {/* Official Client Shield Crest Lockup */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-4 flex lg:justify-end"
            >
              <div className="bg-[#050505]/80 backdrop-blur-sm border border-[#292C34] rounded-2xl p-6 sm:p-7 max-w-[300px] w-full flex flex-col items-center text-center">
                <img
                  src={settings.logoUrl || BRAND_LOGO_URL}
                  alt="Dynamic Detailing & Custom's LLC official logo"
                  className="w-44 h-44 object-contain mb-4"
                  referrerPolicy="no-referrer"
                />
                <a
                  href={cleanPhoneHref}
                  className="inline-flex items-center gap-2 text-sm font-mono font-medium text-white hover:text-[#176BFF] transition-colors tabular-nums"
                >
                  <Phone className="w-4 h-4 text-[#0755FF]" />
                  {settings.phone}
                </a>
                <p className="text-xs text-[#A1A1AA] mt-1.5">
                  By Appointment &middot; Altoona, PA
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* TRUST STRIP (Full-width row below Hero) */}
      <section className="bg-[#101114] border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-white">
                  {settings.publicRating.toFixed(1)}/5
                </span>
                <div className="flex items-center text-[#176BFF]" aria-label={`${settings.publicRating} out of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} className="w-4 h-4 fill-[#0755FF] text-[#0755FF]" />
                  ))}
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                ~{settings.publicReviewCount} public listed reviews
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 text-white font-display text-xl sm:text-2xl font-semibold uppercase tracking-wide">
                <Sparkles className="w-5 h-5 text-[#0755FF] shrink-0" />
                Interior &amp; Exterior
              </div>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                Deep cabin care, pet hair, wash &amp; wax, wheels
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 text-white font-display text-xl sm:text-2xl font-semibold uppercase tracking-wide">
                <Truck className="w-5 h-5 text-[#0755FF] shrink-0" />
                Cars, Trucks &amp; RVs
              </div>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                Studio &amp; mobile detailing availability
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 text-white font-display text-xl sm:text-2xl font-semibold uppercase tracking-wide">
                <CalendarCheck className="w-5 h-5 text-[#0755FF] shrink-0" />
                Appointment-Based
              </div>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                Dedicated time reserved for your vehicle
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* DYNAMIC SERVICES PREVIEW */}
      <section className="py-20 md:py-28 border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="space-y-3 max-w-2xl">
              <p className="text-sm font-medium text-[#176BFF]">Detailing Services</p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white">
                Tailored Care For Every Vehicle
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA]">
                Published service packages, durations, and pricing are managed live by Dynamic Detailing &amp; Custom’s LLC.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-[#176BFF] transition-colors whitespace-nowrap shrink-0"
            >
              View All Services
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-[#101114]" />
                  <div className="p-6 space-y-3">
                    <div className="h-5 w-2/3 bg-[#292C34] rounded" />
                    <div className="h-4 w-full bg-[#292C34] rounded" />
                    <div className="h-10 w-full bg-[#292C34] rounded mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : featuredServices.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredServices.map((service) => (
                <article
                  key={service.id}
                  className="group bg-[#17191E] border border-[#292C34] hover:border-[#0755FF]/70 rounded-xl overflow-hidden flex flex-col transition-colors duration-200"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#101114]">
                    <SmartImage
                      src={service.imageUrl || STUDIO_MEDIA.exteriorPaint}
                      alt={service.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-[#A1A1AA] mb-2">
                      <span>{service.category}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span className="font-mono tabular-nums">{formatDuration(service.durationMinutes)}</span>
                    </div>
                    <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white mb-2">
                      {service.name}
                    </h3>
                    <p className="text-sm text-[#A1A1AA] leading-relaxed flex-1 mb-6">
                      {service.shortDescription || service.description}
                    </p>
                    <div className="pt-4 border-t border-[#292C34] flex items-center justify-between gap-4">
                      <div>
                        {service.startingPriceCents !== null ? (
                          <div>
                            <span className="block text-xs text-[#A1A1AA]">
                              {service.priceNote || 'Starting at'}
                            </span>
                            <span className="font-mono text-lg font-semibold text-white tabular-nums">
                              {formatCents(service.startingPriceCents)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-[#A1A1AA]">
                            {service.priceNote || 'Custom quote by vehicle'}
                          </span>
                        )}
                      </div>
                      {service.onlineBookingEnabled ? (
                        <Link
                          to={`/book?service=${service.id}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors whitespace-nowrap"
                        >
                          Book This Service
                        </Link>
                      ) : (
                        <a
                          href={cleanPhoneHref}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors whitespace-nowrap"
                        >
                          Call to Book
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            /* Honest Empty State when Owner Has Not Yet Published Official Packages */
            <div className="bg-[#101114] border border-[#292C34] rounded-2xl p-8 md:p-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-4">
                  <h3 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white">
                    Custom Detailing Packages Available by Request
                  </h3>
                  <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                    We provide interior and exterior detailing, deep interior cleaning, pet hair removal, wash and wax, wheel and chrome cleaning, RV/camper detailing, and mobile detailing across Altoona, PA. Official online packages and pricing are being finalized in our booking catalog—call us directly for an immediate estimate or visit the Services page.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <a
                      href={cleanPhoneHref}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                      Call {settings.phone}
                    </a>
                    <Link
                      to="/contact"
                      className="inline-flex items-center gap-2 px-6 py-3 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors"
                    >
                      Request a Quote
                    </Link>
                  </div>
                </div>
                <div className="lg:col-span-5 grid grid-cols-2 gap-3 text-sm text-[#A1A1AA]">
                  {[
                    'Interior Detailing',
                    'Exterior Detailing',
                    'Pet Hair Removal',
                    'Wash & Wax',
                    'Wheel & Chrome Care',
                    'RV & Mobile Detailing',
                  ].map((capability) => (
                    <div
                      key={capability}
                      className="px-4 py-3 bg-[#17191E] border border-[#292C34] rounded-lg text-white font-medium"
                    >
                      {capability}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* BEFORE & AFTER GALLERY PREVIEW */}
      <section className="py-20 md:py-28 bg-[#101114] border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="space-y-3 max-w-2xl">
              <p className="text-sm font-medium text-[#176BFF]">Our Work</p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white">
                Before &amp; After Transformations
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA]">
                Real vehicle transformations uploaded directly by the Dynamic Detailing &amp; Custom’s LLC team.
              </p>
            </div>
            <Link
              to="/gallery"
              className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-[#176BFF] transition-colors whitespace-nowrap shrink-0"
            >
              Open Full Gallery
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {displayGallery.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {displayGallery.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden flex flex-col"
                >
                  {item.isBeforeAfter && item.beforeImageUrl ? (
                    <BeforeAfterSlider
                      beforeUrl={item.beforeImageUrl}
                      afterUrl={item.imageUrl}
                      title={item.title}
                    />
                  ) : (
                    <div className="aspect-[4/3] overflow-hidden bg-[#050505]">
                      <SmartImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5 space-y-1.5">
                    <div className="text-xs text-[#A1A1AA]">
                      {item.category}
                      {item.isBeforeAfter && ' · Interactive Before / After'}
                    </div>
                    <h3 className="font-display text-xl font-semibold uppercase tracking-wide text-white">
                      {item.title}
                    </h3>
                    {item.caption && (
                      <p className="text-sm text-[#A1A1AA] leading-relaxed">{item.caption}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#17191E] border border-[#292C34] rounded-2xl p-8 md:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
                  Client Transformation Portfolio
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  We showcase only genuine completed vehicle photos—never stock images disguised as client work. Follow our latest finished details on Instagram or Facebook while new transformations are uploaded to the gallery.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <a
                  href={settings.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  View {settings.instagramHandle}
                  <ExternalLink className="w-4 h-4" />
                </a>
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  Facebook Photos
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* WHY CHOOSE US — Asymmetric Bento Showcase */}
      <section className="py-20 md:py-28 border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-3 mb-12">
            <p className="text-sm font-medium text-[#176BFF]">Why Choose Dynamic Detailing</p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white">
              Built On Craftsmanship &amp; Consistency
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {WHY_CHOOSE_FEATURES.map((feat, idx) => (
              <div
                key={feat.number}
                className={`bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden flex flex-col ${
                  idx === 0 ? 'lg:col-span-2 lg:grid lg:grid-cols-12' : ''
                }`}
              >
                {feat.image && (
                  <div
                    className={
                      idx === 0
                        ? 'lg:col-span-6 aspect-[4/3] lg:aspect-auto lg:h-full bg-[#101114]'
                        : 'aspect-[16/10] bg-[#101114]'
                    }
                  >
                    <SmartImage
                      src={feat.image}
                      alt={feat.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div
                  className={`p-6 sm:p-7 flex flex-col justify-between ${
                    idx === 0 ? 'lg:col-span-6' : 'flex-1'
                  }`}
                >
                  <div className="space-y-3">
                    <span className="font-mono text-xs text-[#176BFF] tabular-nums">
                      {feat.number}.
                    </span>
                    <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
                      {feat.title}
                    </h3>
                    <p className="text-sm text-[#A1A1AA] leading-relaxed">{feat.body}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CUSTOMER REVIEWS & GOOGLE RATING */}
      <section id="reviews" className="py-20 md:py-28 bg-[#101114] border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-12">
            <div className="space-y-3 max-w-2xl">
              <p className="text-sm font-medium text-[#176BFF]">Customer Feedback</p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white">
                Rated {settings.publicRating.toFixed(1)} Out Of 5 By Local Drivers
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA]">
                Based on approximately {settings.publicReviewCount} public listed reviews on Google Maps. Read verified customer reviews or share your experience after your appointment.
              </p>
            </div>
            <a
              href={settings.googleMapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#17191E] hover:bg-[#0755FF] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Read &amp; Leave Google Reviews
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          {approvedTestimonials.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {approvedTestimonials.map((review) => (
                <blockquote
                  key={review.id}
                  className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 sm:p-7 flex flex-col justify-between gap-6"
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-1 text-[#0755FF]">
                      {Array.from({ length: Math.round(review.rating) }).map((_, i) => (
                        <Star key={i} className="w-4 h-4 fill-[#0755FF] text-[#0755FF]" />
                      ))}
                    </div>
                    <p className="text-sm sm:text-base text-white/95 leading-relaxed">
                      &ldquo;{review.quote}&rdquo;
                    </p>
                  </div>
                  <footer className="pt-4 border-t border-[#292C34] text-xs text-[#A1A1AA]">
                    <span className="font-semibold text-white">{review.authorName}</span>
                    {review.vehicleLabel && (
                      <>
                        <span aria-hidden="true"> &middot; </span>
                        <span>{review.vehicleLabel}</span>
                      </>
                    )}
                    <span aria-hidden="true"> &middot; </span>
                    <span>{review.source}</span>
                  </footer>
                </blockquote>
              ))}
            </div>
          ) : (
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="flex items-center gap-5">
                <div className="w-16 h-16 rounded-xl bg-[#050505] border border-[#292C34] flex flex-col items-center justify-center shrink-0">
                  <span className="font-display text-2xl font-bold text-white tabular-nums">
                    {settings.publicRating.toFixed(1)}
                  </span>
                  <span className="text-[11px] text-[#176BFF]">Google</span>
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-xl font-semibold uppercase tracking-wide text-white">
                    Verified Public Reviews On Google Maps
                  </h3>
                  <p className="text-sm text-[#A1A1AA]">
                    Approved customer testimonials published from the admin dashboard will appear here. View all ~{settings.publicReviewCount} public reviews directly on Google.
                  </p>
                </div>
              </div>
              <a
                href={settings.googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#176BFF] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Open Google Profile
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>
      </section>

      {/* FINAL CTA SECTION */}
      <section className="relative py-24 md:py-32 overflow-hidden">
        <div className="absolute inset-0">
          <SmartImage
            src={STUDIO_MEDIA.studioBay}
            alt="Dynamic Detailing studio bay"
            className="w-full h-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-[#050505]/80 to-[#050505]" />
        </div>

        <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="font-display text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white">
            READY TO MAKE YOUR VEHICLE STAND OUT?
          </h2>
          <p className="text-base sm:text-lg text-[#A1A1AA] max-w-xl mx-auto">
            Reserve your interior, exterior, RV, or mobile detailing appointment online in minutes—or speak with our Altoona team directly.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-3">
            <Link
              to="/book"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors"
            >
              Schedule Your Detail Today
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href={cleanPhoneHref}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors font-mono tabular-nums"
            >
              <Phone className="w-4 h-4 text-[#0755FF]" />
              {settings.phone}
            </a>
          </div>
          <div className="pt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0755FF]" />
              Real-time availability
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0755FF]" />
              Eastern Time (Altoona, PA)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Car className="w-3.5 h-3.5 text-[#0755FF]" />
              Cars, Trucks, SUVs &amp; RVs
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
