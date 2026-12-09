import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, X, ArrowRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { GALLERY_CATEGORIES, type GalleryImageRecord } from '../types';
import { SmartImage } from '../components/SmartImage';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';

export function GalleryPage() {
  const { galleryImages, settings, loading } = useStore();
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [lightboxItem, setLightboxItem] = useState<GalleryImageRecord | null>(null);

  const filtered =
    activeCategory === 'All'
      ? galleryImages
      : galleryImages.filter((g) => g.category === activeCategory);

  return (
    <div className="bg-[#050505] text-white">
      <section className="border-b border-[#292C34] bg-[#101114] py-16 md:py-22">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-medium text-[#176BFF]">Portfolio</p>
          <h1 className="font-display text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white">
            Our Work &amp; Transformations
          </h1>
          <p className="text-base text-[#A1A1AA] max-w-2xl leading-relaxed">
            Interior restorations, exterior wash and wax finishes, wheel and chrome detailing, daily drivers, trucks, and RVs uploaded directly by Dynamic Detailing &amp; Custom’s LLC.
          </p>
        </div>
      </section>

      <section className="py-14 md:py-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 pb-10 mb-10 border-b border-[#292C34]">
            {['All', ...GALLERY_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activeCategory === cat
                    ? 'bg-[#0755FF] text-white'
                    : 'bg-[#101114] text-[#A1A1AA] border border-[#292C34] hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="columns-1 md:columns-2 lg:columns-3 gap-6 space-y-6">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-72 bg-[#17191E] border border-[#292C34] rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filtered.length > 0 ? (
            <div className="columns-1 md:columns-2 lg:columns-3 gap-6 space-y-6">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  className="break-inside-avoid bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden"
                >
                  {item.isBeforeAfter && item.beforeImageUrl ? (
                    <BeforeAfterSlider
                      beforeUrl={item.beforeImageUrl}
                      afterUrl={item.imageUrl}
                      title={item.title}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setLightboxItem(item)}
                      className="block w-full text-left overflow-hidden bg-[#101114] cursor-pointer group"
                    >
                      <SmartImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-auto object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    </button>
                  )}
                  <div className="p-5 space-y-1.5">
                    <div className="text-xs text-[#176BFF]">{item.category}</div>
                    <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-white">
                      {item.title}
                    </h2>
                    {item.caption && (
                      <p className="text-sm text-[#A1A1AA] leading-relaxed">{item.caption}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="bg-[#101114] border border-[#292C34] rounded-2xl p-8 md:p-14 text-center max-w-3xl mx-auto space-y-5">
              <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
                {activeCategory === 'All'
                  ? 'Real Client Photos Coming Soon'
                  : `No Published Photos In ${activeCategory} Yet`}
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                We only display authentic vehicle detailing photos uploaded by Dynamic Detailing &amp; Custom’s LLC—never fabricated client work. In the meantime, browse our recent work on Instagram and Facebook.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                <a
                  href={settings.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  Instagram ({settings.instagramHandle})
                  <ExternalLink className="w-4 h-4" />
                </a>
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  Facebook Gallery
                  <ExternalLink className="w-4 h-4" />
                </a>
                <Link
                  to="/book"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white hover:text-[#176BFF] transition-colors"
                >
                  Book Your Detail
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Lightbox Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title}
        >
          <div
            className="max-w-4xl w-full bg-[#101114] border border-[#292C34] rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#292C34]">
              <div>
                <p className="text-xs text-[#176BFF]">{lightboxItem.category}</p>
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  {lightboxItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Close image preview"
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#292C34] text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#050505] max-h-[70vh] overflow-hidden flex items-center justify-center">
              <SmartImage
                src={lightboxItem.imageUrl}
                alt={lightboxItem.title}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            {lightboxItem.caption && (
              <div className="px-5 py-4 text-sm text-[#A1A1AA] border-t border-[#292C34]">
                {lightboxItem.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
