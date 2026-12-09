import React, { useEffect, useState } from 'react';
import { CalendarOff, Clock, Plus, Save, Trash2, CheckCircle2 } from 'lucide-react';
import { adminApi } from '../../lib/adminApi';
import type {
  BlockedDateRecord,
  BlockedDateType,
  BusinessHourRecord,
  BusinessSettingsRecord,
} from '../../types';
import { formatReadableDate, formatTimeStr12Hour, getNowInNY } from '../../lib/timezone';

interface AdminHoursAndBlocksProps {
  hours: BusinessHourRecord[];
  blockedDates: BlockedDateRecord[];
  settings: BusinessSettingsRecord;
  initialTab?: 'hours' | 'blocks';
  onRefresh: () => Promise<void>;
}

export function AdminHoursAndBlocks({
  hours,
  blockedDates,
  settings,
  initialTab = 'hours',
  onRefresh,
}: AdminHoursAndBlocksProps) {
  const [activeSubTab, setActiveSubTab] = useState<'hours' | 'blocks'>(initialTab);
  const [draftHours, setDraftHours] = useState<BusinessHourRecord[]>(hours);
  const [slotInterval, setSlotInterval] = useState(settings.slotIntervalMinutes);
  const [defaultBuffer, setDefaultBuffer] = useState(settings.defaultBufferMinutes);
  const [minNotice, setMinNotice] = useState(settings.minNoticeHours);
  const [maxHorizon, setMaxHorizon] = useState(settings.maxHorizonDays);
  const [autoConfirm, setAutoConfirm] = useState(settings.autoConfirmBookings);
  const [pendingHold, setPendingHold] = useState(settings.pendingHoldMinutes);
  const [savingHours, setSavingHours] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Blocked date form
  const activeTimezone = settings.timezone || 'America/New_York';
  const todayStr = getNowInNY(new Date(), activeTimezone).dateStr;
  const [blockType, setBlockType] = useState<BlockedDateType>('single_date');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [reason, setReason] = useState('');
  const [isHoliday, setIsHoliday] = useState(false);
  const [savingBlock, setSavingBlock] = useState(false);

  useEffect(() => {
    setActiveSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraftHours(hours);
  }, [hours]);

  useEffect(() => {
    setSlotInterval(settings.slotIntervalMinutes);
    setDefaultBuffer(settings.defaultBufferMinutes);
    setMinNotice(settings.minNoticeHours);
    setMaxHorizon(settings.maxHorizonDays);
    setAutoConfirm(settings.autoConfirmBookings);
    setPendingHold(settings.pendingHoldMinutes);
  }, [settings]);

  const updateDay = (dayOfWeek: number, patch: Partial<BusinessHourRecord>) => {
    setDraftHours((prev) =>
      prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...patch, isConfigured: true } : d))
    );
  };

  const applyWeekdayTemplate = () => {
    setDraftHours((prev) =>
      prev.map((d) => ({
        ...d,
        isConfigured: true,
        isOpen: d.dayOfWeek >= 1 && d.dayOfWeek <= 5,
        openTime: d.dayOfWeek >= 1 && d.dayOfWeek <= 5 ? '08:00' : '',
        closeTime: d.dayOfWeek >= 1 && d.dayOfWeek <= 5 ? '17:00' : '',
        breakStart: '',
        breakEnd: '',
        secondOpenTime: '',
        secondCloseTime: '',
      }))
    );
    setSavedNotice('Template loaded into editor. Review and click Save Operating Hours to publish.');
  };

  const handleSaveHoursAndRules = async () => {
    setSavingHours(true);
    setSavedNotice(null);
    try {
      await adminApi.saveHoursAndRules({
        hours: draftHours.map((day) => ({
          ...day,
          isConfigured: true,
          openTime: day.isOpen ? day.openTime || '09:00' : '',
          closeTime: day.isOpen ? day.closeTime || '17:00' : '',
          breakStart: day.isOpen ? day.breakStart || '' : '',
          breakEnd: day.isOpen ? day.breakEnd || '' : '',
          secondOpenTime: day.isOpen ? day.secondOpenTime || '' : '',
          secondCloseTime: day.isOpen ? day.secondCloseTime || '' : '',
        })),
        settings: {
          ...settings,
          slotIntervalMinutes: Math.max(15, Math.min(120, Number(slotInterval) || 30)),
          defaultBufferMinutes: Math.max(0, Math.min(180, Number(defaultBuffer) || 0)),
          minNoticeHours: Math.max(0, Math.min(168, Number(minNotice) || 0)),
          maxHorizonDays: Math.max(7, Math.min(365, Number(maxHorizon) || 60)),
          autoConfirmBookings: autoConfirm,
          pendingHoldMinutes: Math.max(0, Math.min(1440, Number(pendingHold) || 0)),
        },
      });
      await onRefresh();
      setSavedNotice('Operating hours and booking rules saved. Public calendar availability updated immediately.');
    } catch (err) {
      setSavedNotice(err instanceof Error ? err.message : 'Unable to save operating hours.');
    } finally {
      setSavingHours(false);
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate) return;
    setSavingBlock(true);
    const id = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const resolvedEndDate = blockType === 'date_range' && endDate >= startDate ? endDate : startDate;
    const needsTime = blockType === 'time_slot' || blockType === 'special_hours';

    try {
      await adminApi.addBlockedDate({
        id,
        type: blockType,
        startDate,
        endDate: resolvedEndDate,
        startTime: needsTime ? startTime : '',
        endTime: needsTime ? endTime : '',
        reason: reason.trim().slice(0, 240),
        isHoliday: blockType === 'holiday' || isHoliday,
      });
      await onRefresh();
      setReason('');
      setIsHoliday(false);
    } catch (err) {
      setSavedNotice(err instanceof Error ? err.message : 'Unable to save blocked date.');
    } finally {
      setSavingBlock(false);
    }
  };

  const handleDeleteBlock = async (blockId: string) => {
    try {
      await adminApi.deleteBlockedDate(blockId);
      await onRefresh();
    } catch (err) {
      setSavedNotice(err instanceof Error ? err.message : 'Unable to remove blocked date.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1 bg-[#101114] border border-[#292C34] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveSubTab('hours')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
              activeSubTab === 'hours' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Operating Hours &amp; Rules
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('blocks')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
              activeSubTab === 'blocks' ? 'bg-[#0755FF] text-white' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <CalendarOff className="w-3.5 h-3.5" />
            Blocked Dates &amp; Holidays ({blockedDates.length})
          </button>
        </div>

        {activeSubTab === 'hours' && (
          <button
            type="button"
            onClick={applyWeekdayTemplate}
            className="px-4 py-2 bg-[#17191E] border border-[#292C34] hover:border-[#0755FF] text-xs text-white rounded-lg cursor-pointer"
          >
            Load Mon–Fri 8 AM – 5 PM Draft
          </button>
        )}
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2.5 p-4 bg-emerald-950/40 border border-emerald-600/40 rounded-xl text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {activeSubTab === 'hours' ? (
        <div className="space-y-6">
          {/* Weekly Schedule Editor */}
          <div className="bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#292C34]">
              <h2 className="font-display text-xl font-bold uppercase text-white">
                Weekly Operating Schedule ({activeTimezone})
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Configure open/closed status, primary hours, optional lunch break, and optional second working shift for each day.
              </p>
            </div>
            <div className="divide-y divide-[#292C34]">
              {draftHours.map((day) => (
                <div
                  key={day.dayOfWeek}
                  className="p-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
                >
                  <div className="lg:col-span-3 flex items-center justify-between lg:justify-start gap-3">
                    <span className="font-semibold text-sm text-white w-24">{day.dayName}</span>
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={day.isOpen}
                        onChange={(e) =>
                          updateDay(day.dayOfWeek, {
                            isOpen: e.target.checked,
                            openTime: e.target.checked ? day.openTime || '09:00' : '',
                            closeTime: e.target.checked ? day.closeTime || '17:00' : '',
                          })
                        }
                        className="accent-[#0755FF] w-4 h-4"
                      />
                      <span className={day.isOpen ? 'text-emerald-400 font-medium' : 'text-[#A1A1AA]'}>
                        {day.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </label>
                  </div>

                  {day.isOpen ? (
                    <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
                      <div>
                        <span className="text-[#A1A1AA] block mb-1">Open</span>
                        <input
                          type="time"
                          value={day.openTime}
                          onChange={(e) => updateDay(day.dayOfWeek, { openTime: e.target.value })}
                          className="w-full px-2.5 py-2 bg-[#101114] border border-[#292C34] rounded-md text-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#A1A1AA] block mb-1">Close</span>
                        <input
                          type="time"
                          value={day.closeTime}
                          onChange={(e) => updateDay(day.dayOfWeek, { closeTime: e.target.value })}
                          className="w-full px-2.5 py-2 bg-[#101114] border border-[#292C34] rounded-md text-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#A1A1AA] block mb-1">Break Start (Opt)</span>
                        <input
                          type="time"
                          value={day.breakStart}
                          onChange={(e) => updateDay(day.dayOfWeek, { breakStart: e.target.value })}
                          className="w-full px-2.5 py-2 bg-[#101114] border border-[#292C34] rounded-md text-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#A1A1AA] block mb-1">Break End (Opt)</span>
                        <input
                          type="time"
                          value={day.breakEnd}
                          onChange={(e) => updateDay(day.dayOfWeek, { breakEnd: e.target.value })}
                          className="w-full px-2.5 py-2 bg-[#101114] border border-[#292C34] rounded-md text-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#A1A1AA] block mb-1">Shift 2 Open (Opt)</span>
                        <input
                          type="time"
                          value={day.secondOpenTime}
                          onChange={(e) => updateDay(day.dayOfWeek, { secondOpenTime: e.target.value })}
                          className="w-full px-2.5 py-2 bg-[#101114] border border-[#292C34] rounded-md text-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#A1A1AA] block mb-1">Shift 2 Close (Opt)</span>
                        <input
                          type="time"
                          value={day.secondCloseTime}
                          onChange={(e) => updateDay(day.dayOfWeek, { secondCloseTime: e.target.value })}
                          className="w-full px-2.5 py-2 bg-[#101114] border border-[#292C34] rounded-md text-white font-mono"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="lg:col-span-9 text-xs text-[#A1A1AA]">
                      {day.isConfigured ? 'Closed for online bookings' : 'Not yet configured'}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Slot & Booking Policy Engine Settings */}
          <div className="bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-5">
            <h3 className="font-display text-xl font-bold uppercase text-white">
              Booking Engine Policies
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Slot Interval (min)</label>
                <select
                  value={slotInterval}
                  onChange={(e) => setSlotInterval(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                >
                  {[15, 30, 45, 60].map((v) => (
                    <option key={v} value={v}>
                      Every {v} min
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Default Buffer (min)</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  step={15}
                  value={defaultBuffer}
                  onChange={(e) => setDefaultBuffer(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Min Notice (hours)</label>
                <input
                  type="number"
                  min={0}
                  max={168}
                  value={minNotice}
                  onChange={(e) => setMinNotice(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Max Horizon (days)</label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={maxHorizon}
                  onChange={(e) => setMaxHorizon(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Pending Hold (min)</label>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={pendingHold}
                  onChange={(e) => setPendingHold(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-3 p-3.5 bg-[#101114] border border-[#292C34] rounded-lg text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={autoConfirm}
                onChange={(e) => setAutoConfirm(e.target.checked)}
                className="accent-[#0755FF] w-4 h-4"
              />
              <span>
                Automatically confirm new online appointments (leave unchecked to require manual admin approval)
              </span>
            </label>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingHours}
                onClick={handleSaveHoursAndRules}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingHours ? 'Saving...' : 'Save Operating Hours & Rules'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* BLOCKED DATES, HOLIDAYS & SPECIAL HOURS */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddBlock}
            className="lg:col-span-5 bg-[#17191E] border border-[#292C34] rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-xl font-bold uppercase text-white">
              Add Block / Holiday / Override
            </h2>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Rule Type</label>
              <select
                value={blockType}
                onChange={(e) => setBlockType(e.target.value as BlockedDateType)}
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              >
                <option value="single_date">Block Single Date</option>
                <option value="date_range">Block Date Range</option>
                <option value="holiday">Holiday Closure</option>
                <option value="time_slot">Block Specific Time Slot</option>
                <option value="special_hours">Special Opening Hours Override</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">
                  {blockType === 'date_range' ? 'Start Date *' : 'Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                />
              </div>
              {blockType === 'date_range' && (
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">End Date *</label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                  />
                </div>
              )}
            </div>

            {(blockType === 'time_slot' || blockType === 'special_hours') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">Closure / Override Reason</label>
              <input
                type="text"
                maxLength={240}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Thanksgiving, Mobile Fleet Job, Equipment Maintenance"
                className="w-full px-3 py-2.5 bg-[#101114] border border-[#292C34] rounded-lg text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingBlock}
              className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#0755FF] hover:bg-[#176BFF] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {savingBlock ? 'Saving...' : 'Block Date / Save Rule'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#17191E] border border-[#292C34] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#292C34]">
              <h3 className="font-display text-lg font-bold uppercase text-white">
                Active Blocks &amp; Closures
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                All entries below immediately update public calendar availability.
              </p>
            </div>
            {blockedDates.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#A1A1AA]">
                No blocked dates or holidays configured.
              </div>
            ) : (
              <ul className="divide-y divide-[#292C34]">
                {blockedDates.map((blk) => (
                  <li key={blk.id} className="px-6 py-4 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs text-[#176BFF] uppercase font-medium">
                        {blk.type.replace('_', ' ')}
                      </div>
                      <div className="text-sm font-semibold text-white font-mono tabular-nums">
                        {formatReadableDate(blk.startDate)}
                        {blk.endDate !== blk.startDate && ` – ${formatReadableDate(blk.endDate)}`}
                        {blk.startTime && blk.endTime && (
                          <span className="text-[#A1A1AA] font-normal">
                            {' '}
                            ({formatTimeStr12Hour(blk.startTime)} – {formatTimeStr12Hour(blk.endTime)})
                          </span>
                        )}
                      </div>
                      {blk.reason && <div className="text-xs text-[#A1A1AA]">{blk.reason}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBlock(blk.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101114] border border-[#292C34] hover:border-red-500 text-xs text-red-300 rounded-md cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Reopen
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
