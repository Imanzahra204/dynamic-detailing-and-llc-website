import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Phone, Star, ExternalLink } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BRAND_LOGO_URL, STUDIO_MEDIA } from '../types';
import { SmartImage } from '../components/SmartImage';

const STANDARDS = [
  {
    index: '01',
    title: 'Thorough Interior Restoration',
    text: 'We focus on restoring comfort and cleanliness inside your cabin—removing stubborn pet hair, embedded dirt, grime, and odors with careful attention to every surface.',
  },
  {
    index: '02',
    title: 'Safe, High-Gloss Exterior Care',
    text: 'From hand washing and waxing to wheel barrels and chrome polishing, our exterior work is designed to protect finishes and restore deep visual clarity.',
  },
  {
    index: '03',
    title: 'Full-Size & Recreational Vehicles',
    text: 'In addition to daily-driven sedans, coupes, trucks, and SUVs, we service campers and RVs—plus mobile detailing options when on-site convenience matters most.',
  },
  {
    index: '04',
    title: 'Direct Local Accountability',
    text: 'Serving Altoona, Pennsylvania by appointment means clear expectations, honest assessments, and personal pride in every vehicle we hand back.',
  },
];

export function AboutPage() {
  const { settings } = useStore();
  const cleanPhoneHref = `tel:${settings.phone.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="bg-[#050505] text-white">
      {/* Editorial Intro */}
      <section className="border-b border-[#292C34] bg-[#101114] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-5">
              <p className="text-sm font-medium text-[#176BFF]">About Dynamic Detailing &amp; Custom’s LLC</p>
              <h1 className="font-display text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white leading-[1.04]">
                Dedicated Vehicle Appearance Care In Altoona, Pennsylvania
              </h1>
              <p className="text-base text-[#A1A1AA] leading-relaxed max-w-2xl">
                Dynamic Detailing &amp; Custom’s LLC is a local automotive detailing business focused on quality workmanship, honest customer care, and meticulous attention to detail across cars, trucks, SUVs, and RVs.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  to="/book"
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors"
                >
                  Book An Appointment
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a
                  href={cleanPhoneHref}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors font-mono tabular-nums"
                >
                  <Phone className="w-4 h-4 text-[#0755FF]" />
                  {settings.phone}
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="aspect-[16/10] rounded-xl overflow-hidden border border-[#292C34] bg-[#050505]">
                <SmartImage
                  src={STUDIO_MEDIA.studioBay}
                  alt="Automotive detailing studio bay"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Standards Grid */}
      <section className="py-20 md:py-28 border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-3 mb-12">
            <p className="text-sm font-medium text-[#176BFF]">Our Approach</p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white">
              What Defines Every Appointment
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {STANDARDS.map((item) => (
              <div
                key={item.index}
                className="bg-[#17191E] border border-[#292C34] rounded-xl p-7 space-y-3"
              >
                <span className="font-mono text-xs text-[#176BFF]">{item.index}.</span>
                <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
                  {item.title}
                </h3>
                <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Brand Identity & Community Proof */}
      <section className="py-20 md:py-24 bg-[#101114]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#17191E] border border-[#292C34] rounded-2xl p-8 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-3 flex justify-center">
              <img
                src={settings.logoUrl || BRAND_LOGO_URL}
                alt={settings.businessName}
                className="w-40 h-40 object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="lg:col-span-6 space-y-3 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 text-sm text-[#176BFF] font-medium">
                <Star className="w-4 h-4 fill-[#0755FF] text-[#0755FF]" />
                <span>
                  {settings.publicRating.toFixed(1)}/5 Rating (~{settings.publicReviewCount} Public Reviews)
                </span>
              </div>
              <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
                Trusted Around Altoona, PA
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                Whether your vehicle needs a deep interior reset, pet hair extraction, fresh hand wash and wax, wheel cleaning, or RV detailing before your next trip, we welcome the chance to earn your trust.
              </p>
            </div>
            <div className="lg:col-span-3 flex flex-col gap-3">
              <Link
                to="/book"
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors"
              >
                Schedule Detail
              </Link>
              <a
                href={settings.googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-xs font-semibold rounded-lg transition-colors"
              >
                Google Maps Profile
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
