import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Phone, Clock, Car, Plus } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatCents, formatDuration } from '../lib/timezone';
import { STUDIO_MEDIA, type ServiceAddonRecord } from '../types';
import { SmartImage } from '../components/SmartImage';

export function ServicesPage() {
  const { effectiveServices: services, serviceAddons, settings, loading } = useStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = ['All', ...Array.from(new Set(services.map((s) => s.category)))];

  const filteredServices =
    selectedCategory === 'All'
      ? services
      : services.filter((s) => s.category === selectedCategory);

  const addonsByService = useMemo(() => {
    const map: Record<string, ServiceAddonRecord[]> = {};
    for (const addon of serviceAddons) {
      if (!addon.isActive || !addon.isPublished) continue;
      if (!map[addon.serviceId]) map[addon.serviceId] = [];
      map[addon.serviceId].push(addon);
    }
    return map;
  }, [serviceAddons]);

  const cleanPhoneHref = `tel:${settings.phone.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="bg-[#050505] text-white">
      {/* Page Header */}
      <section className="border-b border-[#292C34] bg-[#101114] py-16 md:py-22">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-medium text-[#176BFF]">Services &amp; Capabilities</p>
          <h1 className="font-display text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white max-w-3xl">
            Automotive &amp; RV Detailing Services
          </h1>
          <p className="text-base text-[#A1A1AA] max-w-2xl leading-relaxed">
            Browse our published detailing packages, estimated appointment durations, eligible vehicle classes, and optional add-ons. All services are managed live from our studio database.
          </p>
        </div>
      </section>

      {/* Filter Bar + Catalog */}
      <section className="py-14 md:py-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          {categories.length > 1 && (
            <div
              className="flex flex-wrap items-center gap-2 pb-10 mb-10 border-b border-[#292C34]"
              role="tablist"
              aria-label="Filter services by category"
            >
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'bg-[#0755FF] text-white'
                      : 'bg-[#101114] text-[#A1A1AA] border border-[#292C34] hover:text-white hover:border-[#3F4452]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="bg-[#17191E] border border-[#292C34] rounded-xl h-80 animate-pulse"
                />
              ))}
            </div>
          ) : filteredServices.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {filteredServices.map((service) => {
                const addons = addonsByService[service.id] || [];
                return (
                  <article
                    key={service.id}
                    className="bg-[#17191E] border border-[#292C34] hover:border-[#0755FF]/70 rounded-xl overflow-hidden flex flex-col transition-colors"
                  >
                    <div className="aspect-[16/9] bg-[#101114] overflow-hidden">
                      <SmartImage
                        src={service.imageUrl || STUDIO_MEDIA.exteriorPaint}
                        alt={service.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-6 sm:p-8 flex-1 flex flex-col">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A1A1AA] mb-2">
                        <span className="text-[#176BFF] font-medium">{service.category}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {formatDuration(service.durationMinutes)}
                        </span>
                      </div>

                      <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white mb-3">
                        {service.name}
                      </h2>

                      <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed whitespace-pre-line mb-6">
                        {service.description || service.shortDescription}
                      </p>

                      {/* Eligible Vehicles */}
                      {service.eligibleVehicleTypes.length > 0 && (
                        <div className="mb-5 text-xs text-[#A1A1AA]">
                          <span className="inline-flex items-center gap-1.5 text-white font-medium mr-2">
                            <Car className="w-3.5 h-3.5 text-[#0755FF]" />
                            Eligible Vehicles:
                          </span>
                          <span>{service.eligibleVehicleTypes.join(' · ')}</span>
                        </div>
                      )}

                      {/* Available Add-ons */}
                      {addons.length > 0 && (
                        <div className="mb-6 pt-4 border-t border-[#292C34]">
                          <p className="text-xs font-semibold uppercase tracking-wider text-white mb-2.5">
                            Available Add-Ons
                          </p>
                          <ul className="space-y-2">
                            {addons.map((addon) => (
                              <li
                                key={addon.id}
                                className="flex items-center justify-between gap-4 text-xs text-[#A1A1AA]"
                              >
                                <span className="inline-flex items-center gap-1.5 text-white/90">
                                  <Plus className="w-3 h-3 text-[#0755FF]" />
                                  {addon.name}
                                  {addon.durationMinutes > 0 && (
                                    <span className="text-[#A1A1AA]">
                                      (+{addon.durationMinutes} min)
                                    </span>
                                  )}
                                </span>
                                <span className="font-mono text-white tabular-nums">
                                  +{formatCents(addon.priceCents)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="mt-auto pt-5 border-t border-[#292C34] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          {service.startingPriceCents !== null ? (
                            <div>
                              <span className="block text-xs text-[#A1A1AA]">
                                {service.priceNote || 'Starting price'}
                              </span>
                              <span className="font-mono text-2xl font-bold text-white tabular-nums">
                                {formatCents(service.startingPriceCents)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-sm text-[#A1A1AA]">
                              {service.priceNote || 'Pricing confirmed by vehicle size & condition'}
                            </span>
                          )}
                        </div>

                        {service.onlineBookingEnabled ? (
                          <Link
                            to={`/book?service=${service.id}`}
                            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors whitespace-nowrap"
                          >
                            Book This Service
                            <ArrowRight className="w-4 h-4" />
                          </Link>
                        ) : (
                          <a
                            href={cleanPhoneHref}
                            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Phone className="w-4 h-4 text-[#0755FF]" />
                            Call {settings.phone}
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-[#101114] border border-[#292C34] rounded-2xl p-8 md:p-14 text-center max-w-3xl mx-auto space-y-5">
              <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
                No Services In This Category
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                Select another category filter to view all detailing packages, or call us directly for custom interior, exterior, RV, and mobile detailing requests.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Show All Services
                </button>
                <a
                  href={cleanPhoneHref}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  <Phone className="w-4 h-4 text-[#0755FF]" />
                  Call {settings.phone}
                </a>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
