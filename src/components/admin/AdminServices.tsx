import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Upload, X, Check, Layers, Sparkles } from 'lucide-react';
import { adminApi } from '../../lib/adminApi';
import { formatCents, formatDuration, slugify } from '../../lib/timezone';
import { uploadImageFile } from '../../lib/bookingService';
import { STARTER_BOOKING_SERVICES } from '../../lib/starterCatalog';
import {
  STUDIO_MEDIA,
  SUGGESTED_SERVICE_CATEGORIES,
  VEHICLE_TYPES,
  type ServiceAddonRecord,
  type ServiceRecord,
  type VehicleType,
} from '../../types';
import { SmartImage } from '../SmartImage';

interface AdminServicesProps {
  services: ServiceRecord[];
  onRefresh: () => Promise<void>;
}

interface ServiceFormState {
  id: string | null;
  name: string;
  category: string;
  shortDescription: string;
  description: string;
  startingPriceDollars: string;
  priceNote: string;
  durationMinutes: number;
  bufferMinutes: number;
  imageUrl: string;
  eligibleVehicleTypes: VehicleType[];
  isActive: boolean;
  isPublished: boolean;
  onlineBookingEnabled: boolean;
  displayOrder: number;
}

const EMPTY_FORM: ServiceFormState = {
  id: null,
  name: '',
  category: SUGGESTED_SERVICE_CATEGORIES[0],
  shortDescription: '',
  description: '',
  startingPriceDollars: '',
  priceNote: 'Starting at',
  durationMinutes: 120,
  bufferMinutes: 30,
  imageUrl: STUDIO_MEDIA.exteriorPaint,
  eligibleVehicleTypes: ['Sedan', 'Coupe', 'SUV', 'Truck'],
  isActive: true,
  isPublished: false,
  onlineBookingEnabled: true,
  displayOrder: 0,
};

export function AdminServices({ services, onRefresh }: AdminServicesProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [importingStarters, setImportingStarters] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add-on management modal
  const [addonService, setAddonService] = useState<ServiceRecord | null>(null);
  const [addons, setAddons] = useState<ServiceAddonRecord[]>([]);
  const [addonName, setAddonName] = useState('');
  const [addonDesc, setAddonDesc] = useState('');
  const [addonPriceDollars, setAddonPriceDollars] = useState('');
  const [addonDuration, setAddonDuration] = useState(30);

  const openCreate = (presetCategory?: string) => {
    setForm({
      ...EMPTY_FORM,
      name: presetCategory || '',
      category: presetCategory || SUGGESTED_SERVICE_CATEGORIES[0],
      displayOrder: services.length,
      imageUrl:
        presetCategory?.toLowerCase().includes('interior') || presetCategory?.toLowerCase().includes('pet')
          ? STUDIO_MEDIA.interiorLeather
          : presetCategory?.toLowerCase().includes('wheel')
            ? STUDIO_MEDIA.wheelChrome
            : STUDIO_MEDIA.exteriorPaint,
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (svc: ServiceRecord) => {
    setForm({
      id: svc.id,
      name: svc.name,
      category: svc.category,
      shortDescription: svc.shortDescription,
      description: svc.description,
      startingPriceDollars:
        svc.startingPriceCents !== null ? (svc.startingPriceCents / 100).toString() : '',
      priceNote: svc.priceNote,
      durationMinutes: svc.durationMinutes,
      bufferMinutes: svc.bufferMinutes,
      imageUrl: svc.imageUrl,
      eligibleVehicleTypes: svc.eligibleVehicleTypes,
      isActive: svc.isActive,
      isPublished: svc.isPublished,
      onlineBookingEnabled: svc.onlineBookingEnabled,
      displayOrder: svc.displayOrder,
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const toggleVehicle = (vt: VehicleType) => {
    setForm((prev) => ({
      ...prev,
      eligibleVehicleTypes: prev.eligibleVehicleTypes.includes(vt)
        ? prev.eligibleVehicleTypes.filter((v) => v !== vt)
        : [...prev.eligibleVehicleTypes, vt],
    }));
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(file);
      setForm((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (form.name.trim().length < 2) {
      setErrorMsg('Service name must be at least 2 characters.');
      return;
    }
    if (form.durationMinutes < 15 || form.durationMinutes > 1440) {
      setErrorMsg('Duration must be between 15 and 1440 minutes.');
      return;
    }

    const parsedPrice =
      form.startingPriceDollars.trim() === ''
        ? null
        : Math.max(0, Math.round(Number.parseFloat(form.startingPriceDollars) * 100));

    if (parsedPrice !== null && Number.isNaN(parsedPrice)) {
      setErrorMsg('Enter a valid numeric price or leave blank for custom quote.');
      return;
    }

    setSaving(true);
    const id = form.id || `svc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await adminApi.saveService({
        id,
        name: form.name.trim().slice(0, 120),
        slug: slugify(form.name),
        category: form.category.trim().slice(0, 80),
        shortDescription: form.shortDescription.trim().slice(0, 300),
        description: form.description.trim().slice(0, 3000),
        startingPriceCents: parsedPrice,
        priceNote: form.priceNote.trim().slice(0, 120),
        durationMinutes: Number(form.durationMinutes),
        bufferMinutes: Math.max(0, Number(form.bufferMinutes)),
        imageUrl: form.imageUrl.trim().slice(0, 1000),
        eligibleVehicleTypes: form.eligibleVehicleTypes,
        isActive: form.isActive,
        isPublished: form.isPublished,
        onlineBookingEnabled: form.onlineBookingEnabled,
        displayOrder: Number(form.displayOrder) || 0,
      });
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save service.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (svc: ServiceRecord) => {
    setErrorMsg(null);
    try {
      await adminApi.toggleServicePublish(svc.id, !svc.isPublished);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update service.');
    }
  };

  const handleToggleActive = async (svc: ServiceRecord) => {
    setErrorMsg(null);
    try {
      await adminApi.updateService(svc.id, { isActive: !svc.isActive });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update service status.');
    }
  };

  const handleDeleteService = async (svc: ServiceRecord) => {
    try {
      await adminApi.deleteService(svc.id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete service.');
    }
  };

  const handleImportStarterDrafts = async () => {
    setImportingStarters(true);
    try {
      await adminApi.importStarterServices(STARTER_BOOKING_SERVICES);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import starter services.');
    } finally {
      setImportingStarters(false);
    }
  };

  // Load add-ons for a selected service
  useEffect(() => {
    if (!addonService) return;
    let cancelled = false;
    async function load() {
      try {
        const res = await adminApi.listServiceAddons(addonService!.id);
        if (!cancelled) {
          setAddons(res.addons);
        }
      } catch {
        if (!cancelled) setAddons([]);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [addonService]);

  const handleAddAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addonService || addonName.trim().length < 2) return;
    const priceCents = Math.max(0, Math.round((Number.parseFloat(addonPriceDollars) || 0) * 100));
    const addonId = `add_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newAddon: ServiceAddonRecord = {
      id: addonId,
      serviceId: addonService.id,
      name: addonName.trim().slice(0, 120),
      description: addonDesc.trim().slice(0, 400),
      priceCents,
      durationMinutes: Math.max(0, Number(addonDuration) || 0),
      isActive: true,
      isPublished: true,
    };
    try {
      await adminApi.createServiceAddon(addonService.id, newAddon);
      setAddons((prev) => [...prev, newAddon]);
      setAddonName('');
      setAddonDesc('');
      setAddonPriceDollars('');
      setAddonDuration(30);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add option.');
    }
  };

  const handleDeleteAddon = async (addon: ServiceAddonRecord) => {
    if (!addonService) return;
    try {
      await adminApi.deleteServiceAddon(addonService.id, addon.id);
      setAddons((prev) => prev.filter((a) => a.id !== addon.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete add-on.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold uppercase text-white">
            Service Catalog &amp; Pricing
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            Only active, published services appear on the public website and online booking engine.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreate()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Service
        </button>
      </div>

      {!modalOpen && errorMsg && (
        <div className="p-3.5 bg-red-950/50 border border-red-500/40 rounded-lg text-xs text-red-200 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-300 hover:text-white cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Category Starters (Owner explicitly creates & prices them—never auto-published) */}
      <div className="bg-[#101114] border border-[#292C34] rounded-xl p-4 space-y-2.5">
        <div className="text-xs text-[#A1A1AA]">
          Suggested Categories (click to draft a new service with your own verified prices &amp; durations):
        </div>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_SERVICE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => openCreate(cat)}
              className="px-3 py-1.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-xs text-white rounded-md transition-colors cursor-pointer"
            >
              + {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Services List */}
      {services.length === 0 ? (
        <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-10 text-center space-y-4">
          <p className="text-base text-white font-semibold">No custom database services created yet</p>
          <p className="text-xs text-[#A1A1AA] max-w-lg mx-auto leading-relaxed">
            Your public booking flow is currently showing the 7 core advertised services priced &ldquo;upon inspection&rdquo; so customers can book right away. Import them into your database as drafts below to set your verified prices, durations, and add-ons, then publish live.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              disabled={importingStarters}
              onClick={handleImportStarterDrafts}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] disabled:opacity-50 text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {importingStarters ? 'Importing Drafts...' : 'Import 7 Starter Services As Drafts'}
            </button>
            <button
              type="button"
              onClick={() => openCreate()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#101114] border border-[#292C34] hover:border-[#0755FF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Blank Service
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {services.map((svc) => (
            <div
              key={svc.id}
              className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="flex gap-4 p-5">
                <div className="w-24 h-20 rounded-lg overflow-hidden shrink-0 bg-[#101114]">
                  <SmartImage
                    src={svc.imageUrl || STUDIO_MEDIA.exteriorPaint}
                    alt={svc.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#176BFF] truncate">{svc.category}</span>
                    <span
                      className={`font-semibold shrink-0 ${
                        svc.isPublished && svc.isActive ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {svc.isPublished && svc.isActive ? 'Published' : 'Draft / Hidden'}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-bold uppercase text-white truncate">
                    {svc.name}
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-[#A1A1AA] font-mono tabular-nums">
                    <span className="text-white">{formatCents(svc.startingPriceCents)}</span>
                    <span>&middot;</span>
                    <span>{formatDuration(svc.durationMinutes)}</span>
                    <span>&middot;</span>
                    <span>+{svc.bufferMinutes}m buf</span>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 bg-[#101114] border-t border-[#292C34] flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(svc)}
                    className="px-3 py-1.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-xs text-white rounded-md cursor-pointer"
                  >
                    {svc.isPublished ? 'Unpublish' : 'Publish Live'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(svc)}
                    className="px-3 py-1.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-xs text-[#A1A1AA] hover:text-white rounded-md cursor-pointer"
                  >
                    {svc.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddonService(svc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-xs text-white rounded-md cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#0755FF]" />
                    Add-Ons
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(svc)}
                    aria-label={`Edit ${svc.name}`}
                    className="p-2 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteService(svc)}
                    aria-label={`Delete ${svc.name}`}
                    className="p-2 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Service Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveService}
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full max-h-[90vh] overflow-y-auto bg-[#101114] border border-[#292C34] rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#292C34]">
              <h3 className="font-display text-2xl font-bold uppercase text-white">
                {form.id ? 'Edit Service' : 'Create Detailing Service'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-950/50 border border-red-500/40 rounded-lg text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Service Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Full Interior Reset"
                  className="w-full px-3.5 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white"
                >
                  {SUGGESTED_SERVICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Short Card Summary</label>
              <input
                type="text"
                maxLength={300}
                value={form.shortDescription}
                onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                placeholder="One-sentence summary displayed on service cards"
                className="w-full px-3.5 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Full Service Description</label>
              <textarea
                rows={4}
                maxLength={3000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Detailed breakdown of what is included in this detailing service..."
                className="w-full px-3.5 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Starting Price ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.startingPriceDollars}
                  onChange={(e) => setForm({ ...form, startingPriceDollars: e.target.value })}
                  placeholder="Blank = Quote"
                  className="w-full px-3 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Price Label</label>
                <input
                  type="text"
                  value={form.priceNote}
                  onChange={(e) => setForm({ ...form, priceNote: e.target.value })}
                  placeholder="Starting at"
                  className="w-full px-3 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Duration (min) *</label>
                <input
                  type="number"
                  min="15"
                  max="1440"
                  step="15"
                  required
                  value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Buffer (min)</label>
                <input
                  type="number"
                  min="0"
                  max="240"
                  step="15"
                  value={form.bufferMinutes}
                  onChange={(e) => setForm({ ...form, bufferMinutes: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 bg-[#17191E] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
            </div>

            {/* Service Image Upload + Studio Presets */}
            <div className="space-y-2">
              <label className="block text-xs text-[#A1A1AA]">Service Image</label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] rounded-lg text-xs text-white cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#0755FF]" />
                  {uploading ? 'Uploading...' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleUploadImage}
                    className="sr-only"
                  />
                </label>
                {[
                  { label: 'Paint', url: STUDIO_MEDIA.exteriorPaint },
                  { label: 'Interior', url: STUDIO_MEDIA.interiorLeather },
                  { label: 'Wheel', url: STUDIO_MEDIA.wheelChrome },
                  { label: 'Studio', url: STUDIO_MEDIA.studioBay },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setForm({ ...form, imageUrl: preset.url })}
                    className={`px-3 py-1.5 rounded text-xs border cursor-pointer ${
                      form.imageUrl === preset.url
                        ? 'bg-[#0755FF] border-[#0755FF] text-white'
                        : 'bg-[#17191E] border-[#292C34] text-[#A1A1AA]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Eligible Vehicles */}
            <div className="space-y-2">
              <label className="block text-xs text-[#A1A1AA]">Eligible Vehicle Types</label>
              <div className="flex flex-wrap gap-2">
                {VEHICLE_TYPES.map((vt) => {
                  const active = form.eligibleVehicleTypes.includes(vt);
                  return (
                    <button
                      key={vt}
                      type="button"
                      onClick={() => toggleVehicle(vt)}
                      className={`px-3 py-1.5 rounded-md border text-xs cursor-pointer ${
                        active
                          ? 'bg-[#0755FF] border-[#0755FF] text-white'
                          : 'bg-[#17191E] border-[#292C34] text-[#A1A1AA]'
                      }`}
                    >
                      {vt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Publishing Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <label className="flex items-center gap-2.5 p-3 bg-[#17191E] border border-[#292C34] rounded-lg text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="accent-[#0755FF]"
                />
                Service Active
              </label>
              <label className="flex items-center gap-2.5 p-3 bg-[#17191E] border border-[#292C34] rounded-lg text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                  className="accent-[#0755FF]"
                />
                Publish To Website
              </label>
              <label className="flex items-center gap-2.5 p-3 bg-[#17191E] border border-[#292C34] rounded-lg text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.onlineBookingEnabled}
                  onChange={(e) => setForm({ ...form, onlineBookingEnabled: e.target.checked })}
                  className="accent-[#0755FF]"
                />
                Allow Online Booking
              </label>
            </div>

            <div className="pt-4 border-t border-[#292C34] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 bg-[#17191E] border border-[#292C34] text-xs text-white rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Service'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add-Ons Subcollection Modal */}
      {addonService && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAddonService(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full bg-[#101114] border border-[#292C34] rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#292C34]">
              <div>
                <p className="text-xs text-[#176BFF]">Service Add-Ons</p>
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  {addonService.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAddonService(null)}
                className="p-2 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddAddon} className="space-y-3 bg-[#17191E] border border-[#292C34] rounded-xl p-4">
              <div className="text-xs font-semibold uppercase text-white">Add New Option</div>
              <input
                type="text"
                required
                value={addonName}
                onChange={(e) => setAddonName(e.target.value)}
                placeholder="e.g. Heavy Pet Hair Extraction, Engine Bay Clean"
                className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
              <input
                type="text"
                value={addonDesc}
                onChange={(e) => setAddonDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={addonPriceDollars}
                  onChange={(e) => setAddonPriceDollars(e.target.value)}
                  placeholder="Price ($)"
                  className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
                <input
                  type="number"
                  min="0"
                  step="15"
                  value={addonDuration}
                  onChange={(e) => setAddonDuration(Number(e.target.value))}
                  placeholder="Extra mins"
                  className="w-full px-3 py-2 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase rounded-lg cursor-pointer"
              >
                Add Option
              </button>
            </form>

            {addons.length === 0 ? (
              <p className="text-xs text-[#A1A1AA] text-center py-3">
                No add-ons attached to this service yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#292C34]">
                {addons.map((addon) => (
                  <li key={addon.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-white">{addon.name}</div>
                      <div className="text-xs text-[#A1A1AA] font-mono">
                        +{formatCents(addon.priceCents)} · +{addon.durationMinutes} min
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddon(addon)}
                      className="p-2 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
