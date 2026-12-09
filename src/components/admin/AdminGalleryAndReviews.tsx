import React, { useState } from 'react';
import { Image as ImageIcon, Star, Upload, Trash2, Plus, MessageSquare } from 'lucide-react';
import { adminApi } from '../../lib/adminApi';
import { uploadImageFile } from '../../lib/bookingService';
import {
  GALLERY_CATEGORIES,
  type ContactInquiryRecord,
  type GalleryCategory,
  type GalleryImageRecord,
  type TestimonialRecord,
} from '../../types';
import { SmartImage } from '../SmartImage';
import { BeforeAfterSlider } from '../BeforeAfterSlider';

interface AdminGalleryAndReviewsProps {
  gallery: GalleryImageRecord[];
  testimonials: TestimonialRecord[];
  inquiries: ContactInquiryRecord[];
  onRefresh: () => Promise<void>;
}

export function AdminGalleryAndReviews({
  gallery,
  testimonials,
  inquiries,
  onRefresh,
}: AdminGalleryAndReviewsProps) {
  const [subTab, setSubTab] = useState<'gallery' | 'reviews' | 'inquiries'>('gallery');

  // Gallery upload form
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<GalleryCategory>('Before & After');
  const [imageUrl, setImageUrl] = useState('');
  const [beforeImageUrl, setBeforeImageUrl] = useState('');
  const [isBeforeAfter, setIsBeforeAfter] = useState(false);
  const [isFeatured, setIsFeatured] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  // Testimonial form
  const [authorName, setAuthorName] = useState('');
  const [vehicleLabel, setVehicleLabel] = useState('');
  const [rating, setRating] = useState(5);
  const [quote, setQuote] = useState('');
  const [source, setSource] = useState<'Google' | 'Facebook' | 'Direct'>('Google');
  const [savingReview, setSavingReview] = useState(false);

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'main' | 'before'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(file);
      if (target === 'main') setImageUrl(url);
      else setBeforeImageUrl(url);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveGalleryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !imageUrl.trim()) return;
    setSavingPhoto(true);
    const id = `gal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await adminApi.createGalleryItem({
        id,
        title: title.trim().slice(0, 140),
        caption: caption.trim().slice(0, 600),
        category,
        imageUrl: imageUrl.trim().slice(0, 1000),
        beforeImageUrl: isBeforeAfter ? beforeImageUrl.trim().slice(0, 1000) : '',
        isBeforeAfter: isBeforeAfter && Boolean(beforeImageUrl.trim()),
        isFeatured,
        isPublished: true,
        displayOrder: gallery.length,
      });
      await onRefresh();
      setTitle('');
      setCaption('');
      setImageUrl('');
      setBeforeImageUrl('');
      setIsBeforeAfter(false);
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleToggleGalleryField = async (
    item: GalleryImageRecord,
    field: 'isPublished' | 'isFeatured'
  ) => {
    await adminApi.updateGalleryItem(item.id, { [field]: !item[field] });
    await onRefresh();
  };

  const handleDeleteGallery = async (id: string) => {
    await adminApi.deleteGalleryItem(id);
    await onRefresh();
  };

  const handleAddTestimonial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authorName.trim().length < 2 || quote.trim().length < 10) return;
    setSavingReview(true);
    const id = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await adminApi.createTestimonial({
        id,
        authorName: authorName.trim().slice(0, 100),
        vehicleLabel: vehicleLabel.trim().slice(0, 120),
        rating: Math.max(1, Math.min(5, Number(rating) || 5)),
        quote: quote.trim().slice(0, 1200),
        source,
        isApproved: true,
        isFeatured: true,
      });
      await onRefresh();
      setAuthorName('');
      setVehicleLabel('');
      setQuote('');
      setRating(5);
    } finally {
      setSavingReview(false);
    }
  };

  const handleToggleReviewApproval = async (item: TestimonialRecord) => {
    await adminApi.updateTestimonial(item.id, { isApproved: !item.isApproved });
    await onRefresh();
  };

  const handleDeleteReview = async (id: string) => {
    await adminApi.deleteTestimonial(id);
    await onRefresh();
  };

  const handleUpdateInquiryStatus = async (
    inq: ContactInquiryRecord,
    status: 'new' | 'replied' | 'archived'
  ) => {
    await adminApi.updateInquiryStatus(inq.id, status);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap p-1 bg-[#101114] border border-[#292C34] rounded-lg gap-1">
        <button
          type="button"
          onClick={() => setSubTab('gallery')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
            subTab === 'gallery' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          Gallery &amp; Before/After ({gallery.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('reviews')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
            subTab === 'reviews' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          Testimonials ({testimonials.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('inquiries')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
            subTab === 'inquiries' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          Contact Inquiries ({inquiries.filter((i) => i.status === 'new').length} new)
        </button>
      </div>

      {/* GALLERY TAB */}
      {subTab === 'gallery' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveGalleryItem}
            className="lg:col-span-5 bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-xl font-bold uppercase text-white">
              Upload Vehicle Work
            </h2>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. F-150 Deep Interior & Pet Hair Reset"
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GalleryCategory)}
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              >
                {GALLERY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Caption</label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Briefly describe the detailing transformation..."
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={isBeforeAfter}
                onChange={(e) => setIsBeforeAfter(e.target.checked)}
                className="accent-[#0755FF]"
              />
              Enable interactive Before &amp; After comparison slider
            </label>

            <div className="space-y-2">
              <label className="block text-xs text-[#A1A1AA]">
                {isBeforeAfter ? 'After Photo *' : 'Photo *'}
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 bg-[#101114] border border-dashed border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs text-white cursor-pointer">
                <Upload className="w-4 h-4 text-[#0755FF]" />
                {uploading ? 'Uploading...' : imageUrl ? 'Replace Photo' : 'Upload JPEG / PNG / WebP'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleUpload(e, 'main')}
                  className="sr-only"
                />
              </label>
              {imageUrl && (
                <SmartImage src={imageUrl} alt="Preview" className="w-full h-36 object-cover rounded-lg" />
              )}
            </div>

            {isBeforeAfter && (
              <div className="space-y-2">
                <label className="block text-xs text-[#A1A1AA]">Before Photo *</label>
                <label className="flex items-center justify-center gap-2 px-4 py-3 bg-[#101114] border border-dashed border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs text-white cursor-pointer">
                  <Upload className="w-4 h-4 text-[#0755FF]" />
                  {beforeImageUrl ? 'Replace Before Photo' : 'Upload Before Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleUpload(e, 'before')}
                    className="sr-only"
                  />
                </label>
                {beforeImageUrl && (
                  <SmartImage
                    src={beforeImageUrl}
                    alt="Before preview"
                    className="w-full h-36 object-cover rounded-lg"
                  />
                )}
              </div>
            )}

            <label className="flex items-center gap-2.5 text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="accent-[#0755FF]"
              />
              Feature on Homepage gallery preview
            </label>

            <button
              type="submit"
              disabled={savingPhoto || uploading || !imageUrl}
              className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-40 text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {savingPhoto ? 'Publishing...' : 'Publish To Gallery'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {gallery.length === 0 ? (
              <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-10 text-center text-sm text-[#A1A1AA]">
                No client photos uploaded yet. Upload your first real vehicle transformation on the left.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {gallery.map((item) => (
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
                      <div className="aspect-[4/3] bg-[#101114]">
                        <SmartImage
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-4 space-y-2 flex-1 flex flex-col">
                      <div className="text-xs text-[#176BFF]">{item.category}</div>
                      <h4 className="font-display text-lg font-bold uppercase text-white">
                        {item.title}
                      </h4>
                      <div className="mt-auto pt-3 border-t border-[#292C34] flex items-center justify-between gap-2 text-xs">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleGalleryField(item, 'isPublished')}
                            className="px-2.5 py-1 bg-[#101114] border border-[#292C34] rounded text-white cursor-pointer"
                          >
                            {item.isPublished ? 'Published' : 'Hidden'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleGalleryField(item, 'isFeatured')}
                            className={`px-2.5 py-1 border rounded cursor-pointer ${
                              item.isFeatured
                                ? 'bg-[#0755FF]/20 border-[#0755FF] text-[#176BFF]'
                                : 'bg-[#101114] border-[#292C34] text-[#A1A1AA]'
                            }`}
                          >
                            Featured
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteGallery(item.id)}
                          className="p-1.5 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TESTIMONIALS TAB */}
      {subTab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddTestimonial}
            className="lg:col-span-5 bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-xl font-bold uppercase text-white">
              Add Verified Customer Review
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Paste genuine reviews from Google, Facebook, or direct client feedback.
            </p>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Customer Name *</label>
              <input
                type="text"
                required
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Customer name"
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Vehicle (Optional)</label>
                <input
                  type="text"
                  value={vehicleLabel}
                  onChange={(e) => setVehicleLabel(e.target.value)}
                  placeholder="e.g. Chevy Silverado"
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Source</label>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as 'Google' | 'Facebook' | 'Direct')}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
                >
                  <option value="Google">Google</option>
                  <option value="Facebook">Facebook</option>
                  <option value="Direct">Direct</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Star Rating (1–5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Review Quote *</label>
              <textarea
                rows={4}
                required
                minLength={10}
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder="Actual customer review text..."
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingReview}
              className="w-full py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
            >
              {savingReview ? 'Saving...' : 'Approve & Publish Review'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {testimonials.length === 0 ? (
              <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-10 text-center text-sm text-[#A1A1AA]">
                No testimonials added yet. Add verified reviews from your Google Maps or Facebook profiles.
              </div>
            ) : (
              testimonials.map((t) => (
                <div
                  key={t.id}
                  className="bg-[#17191E] border border-[#292C34] rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-sm font-semibold text-white">{t.authorName}</span>
                      {t.vehicleLabel && (
                        <span className="text-xs text-[#A1A1AA]"> &middot; {t.vehicleLabel}</span>
                      )}
                      <span className="text-xs text-[#176BFF]"> &middot; {t.source} ({t.rating}/5)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleReviewApproval(t)}
                        className="px-3 py-1 bg-[#101114] border border-[#292C34] rounded text-xs text-white cursor-pointer"
                      >
                        {t.isApproved ? 'Visible' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(t.id)}
                        className="p-1.5 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-[#A1A1AA]">&ldquo;{t.quote}&rdquo;</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CONTACT INQUIRIES TAB */}
      {subTab === 'inquiries' && (
        <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
          {inquiries.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#A1A1AA]">
              No contact inquiries submitted yet.
            </div>
          ) : (
            <div className="divide-y divide-[#292C34]">
              {inquiries.map((inq) => (
                <div key={inq.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-semibold text-white text-sm">{inq.name}</span>
                      <span className="text-xs text-[#A1A1AA]">
                        {' '}
                        &middot; {inq.email}
                        {inq.phone ? ` · ${inq.phone}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={inq.status}
                        onChange={(e) =>
                          handleUpdateInquiryStatus(
                            inq,
                            e.target.value as 'new' | 'replied' | 'archived'
                          )
                        }
                        className="px-2.5 py-1 bg-[#101114] border border-[#292C34] rounded text-xs text-white"
                      >
                        <option value="new">New</option>
                        <option value="replied">Replied</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                  </div>
                  {inq.vehicleInfo && (
                    <div className="text-xs text-[#176BFF]">Vehicle: {inq.vehicleInfo}</div>
                  )}
                  <p className="text-sm text-[#A1A1AA] whitespace-pre-line">{inq.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
