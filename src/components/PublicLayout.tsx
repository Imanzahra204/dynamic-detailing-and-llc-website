import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X, Phone, MapPin, Instagram, Facebook, ExternalLink } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { BRAND_LOGO_URL } from '../types';

const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Services', to: '/services' },
  { label: 'Our Work', to: '/gallery' },
  { label: 'About Us', to: '/about' },
  { label: 'Contact', to: '/contact' },
];

export function PublicLayout() {
  const { settings } = useStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    const pageTitles: Record<string, string> = {
      '/': settings.seoTitle,
      '/services': `Services | ${settings.businessName}`,
      '/gallery': `Our Work & Gallery | ${settings.businessName}`,
      '/about': `About Us | ${settings.businessName}`,
      '/contact': `Contact & Hours | ${settings.businessName}`,
      '/book': `Book Appointment | ${settings.businessName}`,
    };
    document.title = pageTitles[location.pathname] || settings.seoTitle;
  }, [location.pathname, settings.businessName, settings.seoTitle]);

  const cleanPhoneHref = `tel:${settings.phone.replace(/[^0-9+]/g, '')}`;

  return (
    <div className="min-h-screen flex flex-col bg-[#050505] text-white">
      {/* Strict 3-Zone Sticky Top Bar */}
      <header className="sticky top-0 z-40 h-16 md:h-[74px] bg-[#050505]/90 backdrop-blur-md border-b border-[#292C34]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Mark */}
          <Link
            to="/"
            className="flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755FF] rounded"
          >
            <img
              src={settings.logoUrl || BRAND_LOGO_URL}
              alt={settings.businessName}
              className="h-10 md:h-11 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
            <span className="font-display text-lg md:text-xl font-bold tracking-wider uppercase text-white">
              DYNAMIC DETAILING
            </span>
          </Link>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden lg:flex items-center gap-7" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-white after:absolute after:left-0 after:right-0 after:-bottom-0.5 after:h-0.5 after:bg-[#0755FF]'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <a
              href="/#reviews"
              className="py-1 text-sm font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Reviews
            </a>
          </nav>

          {/* Zone 3: Single Primary Action + Mobile Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/book"
              className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold tracking-wide rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Book Appointment
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#292C34] bg-[#101114] text-white hover:border-[#0755FF] transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Out Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs lg:hidden"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-0 right-0 bottom-0 z-50 w-[84vw] max-w-sm bg-[#101114] border-l border-[#292C34] flex flex-col lg:hidden"
              aria-label="Mobile menu"
            >
              <div className="flex items-center justify-between px-5 h-16 border-b border-[#292C34]">
                <div className="flex items-center gap-2.5">
                  <img
                    src={settings.logoUrl || BRAND_LOGO_URL}
                    alt={settings.businessName}
                    className="h-9 w-auto object-contain"
                    referrerPolicy="no-referrer"
                  />
                  <span className="font-display text-base font-bold tracking-wider uppercase">
                    DYNAMIC DETAILING
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#292C34] text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-6 flex flex-col gap-1">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `px-4 py-3.5 rounded-lg text-base font-medium transition-colors ${
                        isActive
                          ? 'bg-[#17191E] text-white border border-[#292C34]'
                          : 'text-[#A1A1AA] hover:text-white hover:bg-[#17191E]/60'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
                <a
                  href="/#reviews"
                  onClick={() => setMobileOpen(false)}
                  className="px-4 py-3.5 rounded-lg text-base font-medium text-[#A1A1AA] hover:text-white hover:bg-[#17191E]/60 transition-colors"
                >
                  Reviews
                </a>
              </div>

              <div className="p-5 border-t border-[#292C34] space-y-3">
                <Link
                  to="/book"
                  className="w-full inline-flex items-center justify-center px-5 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] text-white font-semibold rounded-lg transition-colors"
                >
                  Book Appointment
                </Link>
                <a
                  href={cleanPhoneHref}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#17191E] border border-[#292C34] text-white text-sm font-medium rounded-lg hover:border-[#0755FF] transition-colors"
                >
                  <Phone className="w-4 h-4 text-[#176BFF]" />
                  {settings.phone}
                </a>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Route Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Quiet Agency-Grade Footer */}
      <footer className="bg-[#050505] border-t border-[#292C34]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-[#292C34]">
            {/* Column 1: Brand */}
            <div className="space-y-4">
              <Link to="/" className="inline-flex items-center gap-3">
                <img
                  src={settings.logoUrl || BRAND_LOGO_URL}
                  alt={settings.businessName}
                  className="h-12 w-auto object-contain"
                  referrerPolicy="no-referrer"
                />
                <span className="font-display text-lg font-bold tracking-wider uppercase leading-tight">
                  Dynamic Detailing
                  <span className="block text-xs font-sans font-normal tracking-normal text-[#A1A1AA] normal-case">
                    &amp; Custom’s LLC
                  </span>
                </span>
              </Link>
              <p className="text-sm text-[#A1A1AA] leading-relaxed max-w-xs">
                Interior, exterior, truck, SUV, RV, and mobile automotive detailing serving Altoona, Pennsylvania and surrounding communities.
              </p>
            </div>

            {/* Column 2: Navigation */}
            <div>
              <h3 className="font-display text-sm font-semibold tracking-wider uppercase text-white mb-4">
                Navigation
              </h3>
              <ul className="space-y-2.5 text-sm text-[#A1A1AA]">
                {NAV_ITEMS.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className="hover:text-white transition-colors">
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link to="/book" className="text-[#176BFF] hover:text-white transition-colors font-medium">
                    Book Appointment
                  </Link>
                </li>
              </ul>
            </div>

            {/* Column 3: Contact */}
            <div>
              <h3 className="font-display text-sm font-semibold tracking-wider uppercase text-white mb-4">
                Contact
              </h3>
              <ul className="space-y-3 text-sm text-[#A1A1AA]">
                <li>
                  <a
                    href={cleanPhoneHref}
                    className="inline-flex items-center gap-2.5 text-white hover:text-[#176BFF] transition-colors font-mono tabular-nums"
                  >
                    <Phone className="w-4 h-4 text-[#0755FF] shrink-0" />
                    {settings.phone}
                  </a>
                </li>
                <li className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#0755FF] shrink-0 mt-0.5" />
                  <span>
                    {settings.addressConfirmed && settings.address
                      ? settings.address
                      : settings.cityState}
                  </span>
                </li>
                {settings.email && (
                  <li>
                    <a
                      href={`mailto:${settings.email}`}
                      className="hover:text-white transition-colors break-all"
                    >
                      {settings.email}
                    </a>
                  </li>
                )}
              </ul>
            </div>

            {/* Column 4: Connect */}
            <div>
              <h3 className="font-display text-sm font-semibold tracking-wider uppercase text-white mb-4">
                Connect
              </h3>
              <div className="space-y-2.5 text-sm">
                <a
                  href={settings.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 text-[#A1A1AA] hover:text-white transition-colors"
                >
                  <Instagram className="w-4 h-4 text-[#0755FF]" />
                  <span>Instagram ({settings.instagramHandle})</span>
                </a>
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 text-[#A1A1AA] hover:text-white transition-colors"
                >
                  <Facebook className="w-4 h-4 text-[#0755FF]" />
                  <span>Facebook Page</span>
                </a>
                <a
                  href="https://www.google.com/maps/place/Dynamic+Detailing+%26+Custom%E2%80%99s+LLC/@40.4843677,-78.4055066,17z/data=!3m1!4b1!4m6!3m5!1s0x86dc6d98e8718a8d:0xe998a529dde2ef10!8m2!3d40.4843677!4d-78.4029317!16s%2Fg%2F11ld_qs_s5?entry=ttu&g_ep=EgoyMDI2MTIwMi4wIKXMDSoASAFQAw%3D%3D"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 text-[#A1A1AA] hover:text-white transition-colors"
                >
                  <ExternalLink className="w-4 h-4 text-[#0755FF]" />
                  <span>Google Maps &amp; Reviews</span>
                </a>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#A1A1AA]">
            <p>
              &copy; {new Date().getFullYear()} {settings.businessName}. All rights reserved.
            </p>
            <div className="flex items-center gap-5">
              <span>Altoona, Pennsylvania</span>
              <span aria-hidden="true">&middot;</span>
              <Link to="/admin" className="hover:text-white transition-colors">
                Owner Admin Portal
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
