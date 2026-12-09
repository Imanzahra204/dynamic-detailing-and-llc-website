import React, { useState } from 'react';
import {
  Phone,
  MapPin,
  Clock,
  Instagram,
  Facebook,
  ExternalLink,
  CheckCircle2,
  Send,
  AlertCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { isHoursConfigured } from '../lib/availability';
import { formatTimeStr12Hour } from '../lib/timezone';
import { dispatchEmailNotification, syncContactInquiryToSupabase } from '../lib/bookingService';

export function ContactPage() {
  const { settings, hours } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hoursReady = isHoursConfigured(hours);
  const cleanPhoneHref = `tel:${settings.phone.replace(/[^0-9+]/g, '')}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (name.trim().length < 2) {
      setErrorMsg('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 5) {
      setErrorMsg('Please include a brief message about how we can help.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await syncContactInquiryToSupabase({
        name: name.trim().slice(0, 120),
        email: email.trim().toLowerCase().slice(0, 200),
        phone: phone.trim().slice(0, 32),
        vehicleInfo: vehicleInfo.trim().slice(0, 160),
        message: message.trim().slice(0, 2000),
      });

      if (!result.synced) {
        throw new Error(result.message || 'Unable to save inquiry to Supabase.');
      }

      // Notify owner via Resend if configured (non-blocking)
      void dispatchEmailNotification({
        template: 'admin_contact_inquiry',
        to: settings.email || '',
        data: {
          customerName: name.trim(),
          customerEmail: email.trim(),
          customerPhone: phone.trim(),
          vehicleSummary: vehicleInfo.trim(),
          note: message.trim(),
          businessPhone: settings.phone,
        },
      });

      setSubmitted(true);
      setName('');
      setEmail('');
      setPhone('');
      setVehicleInfo('');
      setMessage('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'We could not send your message right now. Please call us directly.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#050505] text-white">
      <section className="border-b border-[#292C34] bg-[#101114] py-16 md:py-22">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-medium text-[#176BFF]">Contact &amp; Location</p>
          <h1 className="font-display text-4xl sm:text-6xl font-bold uppercase tracking-tight text-white">
            Get In Touch
          </h1>
          <p className="text-base text-[#A1A1AA] max-w-2xl leading-relaxed">
            Have questions about interior restoration, pet hair removal, RV detailing, or mobile availability in Altoona, PA? Reach us by phone or send a message below.
          </p>
        </div>
      </section>

      <section className="py-16 md:py-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Left Column: Direct Details, Dynamic Hours, Socials, Google Maps */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 sm:p-7 space-y-6">
              <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
                Direct Contact
              </h2>

              <div className="space-y-4 text-sm">
                <a
                  href={cleanPhoneHref}
                  className="flex items-start gap-3.5 group"
                >
                  <Phone className="w-5 h-5 text-[#0755FF] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs text-[#A1A1AA]">Phone (Tap to Call)</div>
                    <div className="font-mono text-base font-semibold text-white group-hover:text-[#176BFF] transition-colors tabular-nums">
                      {settings.phone}
                    </div>
                  </div>
                </a>

                <div className="flex items-start gap-3.5">
                  <MapPin className="w-5 h-5 text-[#0755FF] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs text-[#A1A1AA]">Service Area &amp; Location</div>
                    <div className="text-base text-white">
                      {settings.addressConfirmed && settings.address
                        ? settings.address
                        : `${settings.cityState} (Exact drop-off address confirmed upon booking)`}
                    </div>
                  </div>
                </div>

                {settings.email && (
                  <div className="pt-2 border-t border-[#292C34]">
                    <div className="text-xs text-[#A1A1AA]">Email</div>
                    <a
                      href={`mailto:${settings.email}`}
                      className="text-white hover:text-[#176BFF] transition-colors break-all"
                    >
                      {settings.email}
                    </a>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#292C34] flex flex-wrap gap-3">
                <a
                  href={settings.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs font-medium text-white transition-colors"
                >
                  <Instagram className="w-4 h-4 text-[#0755FF]" />
                  {settings.instagramHandle}
                </a>
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs font-medium text-white transition-colors"
                >
                  <Facebook className="w-4 h-4 text-[#0755FF]" />
                  Facebook
                </a>
                <a
                  href={settings.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs font-medium text-white transition-colors"
                >
                  <ExternalLink className="w-4 h-4 text-[#0755FF]" />
                  Google Maps
                </a>
              </div>
            </div>

            {/* Dynamic Business Hours */}
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 sm:p-7 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-white flex items-center gap-2.5">
                  <Clock className="w-5 h-5 text-[#0755FF]" />
                  Business Hours
                </h2>
                <span className="text-xs text-[#A1A1AA]">Eastern Time</span>
              </div>

              {hoursReady ? (
                <dl className="divide-y divide-[#292C34] text-sm">
                  {hours.map((day) => (
                    <div key={day.id} className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-white font-medium">{day.dayName}</dt>
                      <dd className="font-mono text-xs sm:text-sm text-[#A1A1AA] tabular-nums text-right">
                        {!day.isConfigured
                          ? 'By appointment'
                          : day.isOpen && day.openTime && day.closeTime
                            ? `${formatTimeStr12Hour(day.openTime)} – ${formatTimeStr12Hour(day.closeTime)}`
                            : 'Closed'}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Operating hours are by appointment and will be published here once confirmed in the owner schedule. Please call{' '}
                  <a href={cleanPhoneHref} className="text-[#176BFF] hover:underline font-mono">
                    {settings.phone}
                  </a>{' '}
                  for current availability.
                </p>
              )}
            </div>

            {/* Google Maps Integration Card */}
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
              <div className="aspect-[16/10] bg-[#101114] relative">
                <iframe
                  title="Dynamic Detailing & Custom's LLC — Altoona, PA Map"
                  src={`https://www.google.com/maps?q=${encodeURIComponent(
                    settings.addressConfirmed && settings.address
                      ? settings.address
                      : 'Altoona, PA 16602'
                  )}&output=embed`}
                  className="w-full h-full border-0 grayscale invert contrast-90 opacity-85"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
              <div className="p-4 flex items-center justify-between gap-4 border-t border-[#292C34]">
                <span className="text-xs text-[#A1A1AA]">
                  Altoona, Pennsylvania Service Area
                </span>
                <a
                  href={settings.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176BFF] hover:text-white transition-colors"
                >
                  Open In Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Right Column: Contact Form */}
          <div className="lg:col-span-7">
            <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 sm:p-10">
              <div className="space-y-2 mb-8">
                <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
                  Send A Message
                </h2>
                <p className="text-sm text-[#A1A1AA]">
                  Ask about custom detailing quotes, RV sizing, pet hair removal, or mobile detailing requests.
                </p>
              </div>

              {submitted ? (
                <div className="bg-[#101114] border border-[#0755FF]/60 rounded-xl p-8 space-y-4 text-center">
                  <CheckCircle2 className="w-10 h-10 text-[#176BFF] mx-auto" />
                  <h3 className="font-display text-2xl font-bold uppercase text-white">
                    Message Received
                  </h3>
                  <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                    Thank you for contacting Dynamic Detailing &amp; Custom’s LLC. Our team will review your inquiry and follow up promptly. For urgent requests, call {settings.phone}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="inline-flex items-center justify-center px-5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Send Another Message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                  {errorMsg && (
                    <div className="flex items-start gap-2.5 p-4 bg-red-950/40 border border-red-500/40 rounded-lg text-sm text-red-200">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                        Full Name *
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        maxLength={120}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white placeholder:text-zinc-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-phone" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                        Phone Number
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        maxLength={32}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(814) 555-0199"
                        className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white placeholder:text-zinc-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                        Email Address *
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        maxLength={200}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white placeholder:text-zinc-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-vehicle" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                        Vehicle (Year / Make / Model)
                      </label>
                      <input
                        id="contact-vehicle"
                        type="text"
                        maxLength={160}
                        value={vehicleInfo}
                        onChange={(e) => setVehicleInfo(e.target.value)}
                        placeholder="e.g. 2021 Ford F-150 or 32ft Camper"
                        className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white placeholder:text-zinc-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="contact-message" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                      Message &amp; Detailing Needs *
                    </label>
                    <textarea
                      id="contact-message"
                      rows={5}
                      required
                      maxLength={2000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Tell us about your vehicle condition, desired services, or mobile detailing location..."
                      className="w-full px-4 py-3 bg-[#101114] border border-[#292C34] focus:border-[#0755FF] focus:outline-none rounded-lg text-sm text-white placeholder:text-zinc-600 resize-y"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-60 text-white text-sm font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {submitting ? 'Sending...' : 'Send Inquiry'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
