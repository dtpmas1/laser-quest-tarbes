import React, { useState, useEffect } from 'react';
import { 
  Calendar as CalendarIcon, CheckCircle2, Clock, QrCode, Search, 
  ChevronLeft, ChevronRight, Lock, Unlock, CalendarDays, Grid, List,
  Settings, Trash2, Check, RefreshCw
} from 'lucide-react';
import type { BookingRecord, ArenaConfig, ScheduleOverride, TimeSlot } from '../types';
import { laserStore, getTodayString, generateDailySlots, WEEKDAYS_CONFIG } from '../services/store';

const formatLocal = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getSixMonthsLaterString = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 6);
  return formatLocal(d);
};

const getGridDays = (view: 'week' | 'month', baseDateStr: string) => {
  const d = new Date(baseDateStr);
  if (view === 'week') {
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.setDate(diff));
    return Array.from({ length: 7 }, (_, i) => {
      const nextDay = new Date(monday);
      nextDay.setDate(monday.getDate() + i);
      return formatLocal(nextDay);
    });
  }
  
  const year = d.getFullYear();
  const month = d.getMonth();
  const firstDay = new Date(year, month, 1);
  let startingDay = firstDay.getDay();
  startingDay = startingDay === 0 ? 6 : startingDay - 1;
  
  const days: string[] = [];
  for (let i = 0; i < startingDay; i++) {
    days.unshift(formatLocal(new Date(year, month, 0 - i)));
  }
  const numDays = new Date(year, month + 1, 0).getDate();
  for (let i = 1; i <= numDays; i++) {
    days.push(formatLocal(new Date(year, month, i)));
  }
  const remaining = 7 - (days.length % 7);
  if (remaining < 7) {
    for (let i = 1; i <= remaining; i++) {
      days.push(formatLocal(new Date(year, month + 1, i)));
    }
  }
  return days;
};

export const PlanningManager: React.FC = () => {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayString());
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  
  const [blockedDates, setBlockedDates] = useState<string[]>(laserStore.getBlockedDates());
  const [blockedSlotsForDate, setBlockedSlotsForDate] = useState<string[]>(laserStore.getBlockedSlotsForDate(selectedDate));
  const [scheduleOverrides, setScheduleOverrides] = useState<ScheduleOverride[]>(laserStore.getScheduleOverrides());

  const [bookings, setBookings] = useState<BookingRecord[]>(laserStore.getBookings());
  const [config, setConfig] = useState<ArenaConfig>(laserStore.getArenaConfig());
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'checked_in'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanInput, setScanInput] = useState('');
  const [scanSuccessMsg, setScanSuccessMsg] = useState<string | null>(null);

  // Réglages Horaires & Cycle de rotation intégrés au Planning
  const effectiveConfig = laserStore.getEffectiveArenaConfigForDate(selectedDate, config);
  const activeOverride = laserStore.getScheduleOverrideForDate(selectedDate);

  const [scheduleScope, setScheduleScope] = useState<'default' | 'single_day' | 'date_range'>('single_day');
  const [rangeStartDate, setRangeStartDate] = useState<string>(selectedDate);
  const [rangeEndDate, setRangeEndDate] = useState<string>(selectedDate);
  const [rangeLabel, setRangeLabel] = useState<string>('');
  const [editGameDuration, setEditGameDuration] = useState<number>(effectiveConfig.gameDurationMinutes);
  const [editBufferDuration, setEditBufferDuration] = useState<number>(effectiveConfig.bufferDurationMinutes);
  const [editOpeningHour, setEditOpeningHour] = useState<string>(effectiveConfig.openingHour);
  const [editClosingHour, setEditClosingHour] = useState<string>(effectiveConfig.closingHour);
  const [scheduleSavedMsg, setScheduleSavedMsg] = useState<string | null>(null);

  // Plage horaire pour blocage granulaire rapide
  const [blockRangeFrom, setBlockRangeFrom] = useState<string>('14:00');
  const [blockRangeTo, setBlockRangeTo] = useState<string>('17:00');

  // Outil de blocage/déblocage par lot (récurrence par jour de la semaine)
  const [batchDaysOfWeek, setBatchDaysOfWeek] = useState<number[]>([1]); // Lundi pré-sélectionné par défaut
  const [batchStartDate, setBatchStartDate] = useState<string>(getTodayString());
  const [batchEndDate, setBatchEndDate] = useState<string>(getSixMonthsLaterString());
  const [batchFeedbackMsg, setBatchFeedbackMsg] = useState<string | null>(null);

  const toggleBatchDay = (day: number) => {
    setBatchDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleBatchWeekdayAction = (shouldBlock: boolean) => {
    if (batchDaysOfWeek.length === 0) return;
    const count = laserStore.batchSetWeekdaysBlocked(
      batchDaysOfWeek,
      shouldBlock,
      batchStartDate,
      batchEndDate
    );
    const dayLabels = WEEKDAYS_CONFIG.filter((w) => batchDaysOfWeek.includes(w.day))
      .map((w) => w.long + 's')
      .join(', ');
    setBatchFeedbackMsg(
      shouldBlock
        ? `${count} date(s) bloquée(s) (${dayLabels}). Vous pouvez débloquer une date précise en un clic sur le calendrier.`
        : `${count} date(s) débloquée(s) (${dayLabels}).`
    );
    setTimeout(() => setBatchFeedbackMsg(null), 4000);
  };

  useEffect(() => {
    const unsub = laserStore.subscribe(() => {
      setBookings(laserStore.getBookings());
      setConfig(laserStore.getArenaConfig());
      setBlockedDates(laserStore.getBlockedDates());
      setBlockedSlotsForDate(laserStore.getBlockedSlotsForDate(selectedDate));
      setScheduleOverrides(laserStore.getScheduleOverrides());
    });
    return unsub;
  }, [selectedDate]);

  useEffect(() => {
    const eff = laserStore.getEffectiveArenaConfigForDate(selectedDate);
    setEditGameDuration(eff.gameDurationMinutes);
    setEditBufferDuration(eff.bufferDurationMinutes);
    setEditOpeningHour(eff.openingHour);
    setEditClosingHour(eff.closingHour);
    setBlockedSlotsForDate(laserStore.getBlockedSlotsForDate(selectedDate));
    if (scheduleScope === 'single_day') {
      setRangeStartDate(selectedDate);
      setRangeEndDate(selectedDate);
    }
  }, [selectedDate, config, scheduleOverrides, scheduleScope]);

  const handleApplySchedule = () => {
    const settings = {
      gameDurationMinutes: editGameDuration,
      bufferDurationMinutes: editBufferDuration,
      openingHour: editOpeningHour,
      closingHour: editClosingHour,
    };

    if (scheduleScope === 'default') {
      laserStore.updateArenaConfig(settings);
      setScheduleSavedMsg('Horaires & cadence par défaut mis à jour !');
    } else if (scheduleScope === 'single_day') {
      laserStore.setScheduleForDateRange(selectedDate, selectedDate, settings, `Journée du ${selectedDate}`);
      setScheduleSavedMsg(`Horaires appliqués pour le ${selectedDate} !`);
    } else {
      laserStore.setScheduleForDateRange(rangeStartDate, rangeEndDate, settings, rangeLabel);
      setScheduleSavedMsg(`Horaires appliqués du ${rangeStartDate} au ${rangeEndDate} !`);
      setRangeLabel('');
    }

    setTimeout(() => setScheduleSavedMsg(null), 2500);
  };

  const isDayBlocked = blockedDates.includes(selectedDate);
  const dailySlots: TimeSlot[] = generateDailySlots(
    selectedDate,
    config,
    bookings,
    blockedSlotsForDate,
    isDayBlocked
  );

  const dateBookings = bookings.filter((b) => b.date === selectedDate);
  const totalPlayersToday = dateBookings.reduce((sum, b) => sum + b.playersCount, 0);
  const checkedInCount = dateBookings.filter((b) => b.checkInStatus === 'checked_in').length;
  const birthdayTablesUsed = dateBookings.filter((b) => b.assignedTable).length;

  const filteredBookings = dateBookings.filter((b) => {
    if (filterStatus === 'pending' && b.checkInStatus !== 'pending') return false;
    if (filterStatus === 'checked_in' && b.checkInStatus !== 'checked_in') return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        b.bookingRef.toLowerCase().includes(q) ||
        b.customer.fullName.toLowerCase().includes(q) ||
        b.customer.phone.includes(q)
      );
    }
    return true;
  });

  const handleCheckIn = (id: string) => laserStore.checkInBooking(id);

  const handleSimulateScan = () => {
    if (!scanInput.trim()) return;
    const match = bookings.find((b) => b.bookingRef.toLowerCase() === scanInput.trim().toLowerCase());
    if (match) {
      laserStore.checkInBooking(match.id);
      setScanSuccessMsg(`Émargement réussi pour ${match.customer.fullName} (${match.playersCount} joueurs) !`);
      setTimeout(() => {
        setScanSuccessMsg(null);
        setScannerOpen(false);
        setScanInput('');
      }, 2000);
    } else {
      setScanSuccessMsg("Référence introuvable.");
    }
  };

  const navigateDate = (direction: 'prev' | 'next') => {
    const d = new Date(selectedDate);
    if (viewMode === 'day') d.setDate(d.getDate() + (direction === 'next' ? 1 : -1));
    if (viewMode === 'week') d.setDate(d.getDate() + (direction === 'next' ? 7 : -7));
    if (viewMode === 'month') d.setMonth(d.getMonth() + (direction === 'next' ? 1 : -1));
    setSelectedDate(formatLocal(d));
  };

  const toggleBlockDate = (e: React.MouseEvent, dateStr: string) => {
    e.stopPropagation();
    laserStore.toggleBlockedDate(dateStr);
  };

  const gridDays = viewMode !== 'day' ? getGridDays(viewMode, selectedDate) : [];
  const weekDaysLabels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <div className="flex items-center gap-2 mb-1">
            <CalendarIcon className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Planning & Calendrier</h2>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Gérez vos ouvertures, supervisez les créneaux et pointez les joueurs.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center p-1 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <button onClick={() => setViewMode('day')} className={`p-1.5 rounded text-xs flex items-center gap-1.5 transition-colors ${viewMode === 'day' ? 'bg-zinc-700/50 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}><List className="w-4 h-4" /> Jour</button>
            <button onClick={() => setViewMode('week')} className={`p-1.5 rounded text-xs flex items-center gap-1.5 transition-colors ${viewMode === 'week' ? 'bg-zinc-700/50 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}><CalendarDays className="w-4 h-4" /> Semaine</button>
            <button onClick={() => setViewMode('month')} className={`p-1.5 rounded text-xs flex items-center gap-1.5 transition-colors ${viewMode === 'month' ? 'bg-zinc-700/50 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}><Grid className="w-4 h-4" /> Mois</button>
          </div>
          <button onClick={() => setScannerOpen(true)} className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 16px var(--accent-glow)' }}>
            <QrCode className="w-4 h-4" /> Scanner Pass QR
          </button>
        </div>
      </div>

      {/* Barre d'outils : Actions rapides / Blocage par lot (Récurrence par jour de la semaine) */}
      <div className="p-4 rounded-xl border space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Actions Rapides · Blocage / Déblocage par Lot (Jours récurrents)
              </h3>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Fermez ou ouvrez en masse certains jours de la semaine (ex: tous les lundis) sur une période. Chaque date reste ensuite déblocable ou blocable individuellement en un clic sur le calendrier.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {WEEKDAYS_CONFIG.map((w) => {
              const active = batchDaysOfWeek.includes(w.day);
              return (
                <button
                  key={w.day}
                  type="button"
                  onClick={() => toggleBatchDay(w.day)}
                  className="px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color: active ? 'var(--accent-contrast)' : 'var(--text-muted)',
                  }}
                  title={`Tous les ${w.long}s`}
                >
                  {w.short}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>Période d'application :</span>
            <span>Du</span>
            <input
              type="date"
              value={batchStartDate}
              onChange={(e) => setBatchStartDate(e.target.value)}
              className="px-2.5 py-1 font-mono rounded-lg border"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
            <span>au</span>
            <input
              type="date"
              value={batchEndDate}
              onChange={(e) => setBatchEndDate(e.target.value)}
              className="px-2.5 py-1 font-mono rounded-lg border"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchDaysOfWeek.length === 0}
              onClick={() => handleBatchWeekdayAction(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 font-bold rounded-lg bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 transition-colors cursor-pointer disabled:opacity-40"
            >
              <Lock className="w-3.5 h-3.5" /> Bloquer ces jours
            </button>
            <button
              type="button"
              disabled={batchDaysOfWeek.length === 0}
              onClick={() => handleBatchWeekdayAction(false)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <Unlock className="w-3.5 h-3.5 text-emerald-400" /> Débloquer ces jours
            </button>
          </div>
        </div>

        {batchFeedbackMsg && (
          <div className="p-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Check className="w-4 h-4 shrink-0" />
            <span>{batchFeedbackMsg}</span>
          </div>
        )}
      </div>

      {(viewMode === 'month' || viewMode === 'week') && (
        <div className="rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}>
            <button onClick={() => navigateDate('prev')} className="p-2 rounded-lg hover:bg-zinc-700/50 cursor-pointer transition-colors text-zinc-300"><ChevronLeft className="w-5 h-5" /></button>
            <div className="text-sm font-bold uppercase tracking-widest text-zinc-100">{new Date(selectedDate).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</div>
            <button onClick={() => navigateDate('next')} className="p-2 rounded-lg hover:bg-zinc-700/50 cursor-pointer transition-colors text-zinc-300"><ChevronRight className="w-5 h-5" /></button>
          </div>

          <div className="grid grid-cols-7 border-b text-center text-xs font-bold py-2" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
            {weekDaysLabels.map(day => <div key={day}>{day}</div>)}
          </div>

          <div className="grid grid-cols-7 auto-rows-[minmax(80px,auto)]">
            {gridDays.map((dateStr) => {
              const d = new Date(dateStr);
              const isSelected = dateStr === selectedDate;
              const isBlocked = blockedDates.includes(dateStr);
              const partialBlockedCount = laserStore.getBlockedSlotsForDate(dateStr).length;
              const dayBookings = bookings.filter(b => b.date === dateStr).length;
              const isCurrentMonth = d.getMonth() === new Date(selectedDate).getMonth();

              return (
                <div 
                  key={dateStr}
                  onClick={() => { setSelectedDate(dateStr); setViewMode('day'); }}
                  className={`relative p-2 border-b border-r cursor-pointer transition-all group hover:bg-zinc-800/40 ${isSelected ? 'bg-red-900/10' : ''} ${!isCurrentMonth && viewMode === 'month' ? 'opacity-30' : 'opacity-100'}`}
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex justify-between items-start mb-2">
                    <span className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full ${isSelected ? 'bg-red-500 text-white' : 'text-zinc-300'}`}>{d.getDate()}</span>
                    <button 
                      onClick={(e) => toggleBlockDate(e, dateStr)}
                      className={`p-1.5 rounded-md transition-colors ${isBlocked ? 'bg-red-500/20 text-red-400 opacity-100' : 'text-zinc-600 hover:text-zinc-300 opacity-0 group-hover:opacity-100'}`}
                      title={isBlocked ? "Débloquer cette date" : "Bloquer cette date"}
                    >
                      {isBlocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  
                  <div className="flex flex-wrap gap-1">
                    {isBlocked ? (
                      <div className="text-[10px] font-bold text-red-400 bg-red-950/40 py-0.5 px-1.5 rounded inline-block">BLOQUÉ</div>
                    ) : (
                      <>
                        {dayBookings > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-400 bg-emerald-950/40 py-0.5 px-1.5 rounded inline-block">{dayBookings} résa.</div>
                        )}
                        {partialBlockedCount > 0 && (
                          <div className="text-[10px] font-semibold text-amber-400 bg-amber-950/40 py-0.5 px-1.5 rounded inline-block">{partialBlockedCount} crén. fermés</div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'day' && (
        <div className="flex items-center justify-between p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <button onClick={() => navigateDate('prev')} className="p-2 rounded-lg hover:bg-zinc-700/50 cursor-pointer transition-colors text-zinc-300"><ChevronLeft className="w-5 h-5" /></button>
          <div className="text-lg font-bold uppercase tracking-widest text-white">
            {new Date(selectedDate).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {blockedDates.includes(selectedDate) && (
              <span className="ml-3 text-xs bg-red-500/20 text-red-400 px-2 py-1 rounded align-middle inline-flex items-center gap-1"><Lock className="w-3 h-3" /> BLOQUÉ</span>
            )}
          </div>
          <button onClick={() => navigateDate('next')} className="p-2 rounded-lg hover:bg-zinc-700/50 cursor-pointer transition-colors text-zinc-300"><ChevronRight className="w-5 h-5" /></button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Départs Prévus</div>
          <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>{dateBookings.length}</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>Le {new Date(selectedDate).toLocaleDateString('fr-FR')}</div>
        </div>
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Vestes Engagées</div>
          <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>{totalPlayersToday} <span className="text-xs font-normal text-muted font-sans">joueurs</span></div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>Jauge max {config.maxVests} vestes</div>
        </div>
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Tables Anniversaire</div>
          <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>{birthdayTablesUsed} / {config.totalBirthdayTables}</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>Espaces occupés</div>
        </div>
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Joueurs Émargés</div>
          <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>{checkedInCount} / {dateBookings.length}</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>Pass scannés</div>
        </div>
      </div>

      {/* SECTION 1 : Cycle de Rotation & Amplitude Journalière (Journée ou Période) */}
      <div className="p-5 rounded-xl border space-y-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h3 className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Cycle de Rotation & Amplitude Journalière
              </h3>
              {activeOverride ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-400">
                  Règle active : {activeOverride.label}
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                  Horaires standards
                </span>
              )}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Cycle actuel le {selectedDate} : <strong>{effectiveConfig.gameDurationMinutes} min jeu + {effectiveConfig.bufferDurationMinutes} min briefing</strong> (départ toutes les {effectiveConfig.gameDurationMinutes + effectiveConfig.bufferDurationMinutes} min de {effectiveConfig.openingHour} à {effectiveConfig.closingHour}).
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-lg border self-start md:self-auto" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => setScheduleScope('single_day')}
              className="px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-colors"
              style={{
                backgroundColor: scheduleScope === 'single_day' ? 'var(--accent-primary)' : 'transparent',
                color: scheduleScope === 'single_day' ? 'var(--accent-contrast)' : 'var(--text-muted)',
              }}
            >
              Ce jour ({selectedDate})
            </button>
            <button
              type="button"
              onClick={() => setScheduleScope('date_range')}
              className="px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-colors"
              style={{
                backgroundColor: scheduleScope === 'date_range' ? 'var(--accent-primary)' : 'transparent',
                color: scheduleScope === 'date_range' ? 'var(--accent-contrast)' : 'var(--text-muted)',
              }}
            >
              Période (Du X au Y)
            </button>
            <button
              type="button"
              onClick={() => setScheduleScope('default')}
              className="px-2.5 py-1 text-xs font-semibold rounded cursor-pointer transition-colors"
              style={{
                backgroundColor: scheduleScope === 'default' ? 'var(--accent-primary)' : 'transparent',
                color: scheduleScope === 'default' ? 'var(--accent-contrast)' : 'var(--text-muted)',
              }}
            >
              Par défaut
            </button>
          </div>
        </div>
        {scheduleScope === 'date_range' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div>
              <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Du (Date de début)</label>
              <input type="date" value={rangeStartDate} onChange={(e) => setRangeStartDate(e.target.value)} className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Au (Date de fin)</label>
              <input type="date" value={rangeEndDate} onChange={(e) => setRangeEndDate(e.target.value)} className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Nom de la période (ex: Vacances)</label>
              <input type="text" placeholder="Vacances scolaires / Été..." value={rangeLabel} onChange={(e) => setRangeLabel(e.target.value)} className="w-full px-3 py-1.5 text-xs rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>Durée de jeu</span>
              <span className="text-sm font-bold font-mono" style={{ color: 'var(--text-primary)' }}>{editGameDuration} min</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[15, 20, 25, 30].map((val) => (
                <button key={val} type="button" onClick={() => setEditGameDuration(val)} className="py-1 text-xs font-mono font-bold rounded cursor-pointer" style={{ backgroundColor: editGameDuration === val ? 'var(--accent-primary)' : 'var(--bg-surface)', color: editGameDuration === val ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>{val}m</button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>Pause / Briefing</span>
              <span className="text-sm font-bold font-mono" style={{ color: 'var(--text-primary)' }}>{editBufferDuration} min</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[5, 10, 15, 20].map((val) => (
                <button key={val} type="button" onClick={() => setEditBufferDuration(val)} className="py-1 text-xs font-mono font-bold rounded cursor-pointer" style={{ backgroundColor: editBufferDuration === val ? 'var(--accent-primary)' : 'var(--bg-surface)', color: editBufferDuration === val ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>{val}m</button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border flex flex-col justify-between" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <span className="text-xs font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>Heure d'ouverture</span>
            <input type="time" value={editOpeningHour} onChange={(e) => setEditOpeningHour(e.target.value)} className="w-full px-3 py-1.5 text-xs font-mono rounded border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
          </div>

          <div className="p-3.5 rounded-xl border flex flex-col justify-between" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <span className="text-xs font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>Heure de fermeture</span>
            <input type="time" value={editClosingHour} onChange={(e) => setEditClosingHour(e.target.value)} className="w-full px-3 py-1.5 text-xs font-mono rounded border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {scheduleSavedMsg ? (
              <span className="text-emerald-400 font-semibold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> {scheduleSavedMsg}</span>
            ) : (
              <span>Rotation calculée : <strong>{editGameDuration + editBufferDuration} min</strong> par session complète.</span>
            )}
          </div>
          <button
            type="button"
            onClick={handleApplySchedule}
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg uppercase tracking-wider cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {scheduleScope === 'default'
              ? 'Enregistrer comme horaires par défaut'
              : scheduleScope === 'single_day'
              ? `Appliquer au ${selectedDate}`
              : `Appliquer sur la période`}
          </button>
        </div>

        {scheduleOverrides.length > 0 && (
          <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Périodes & journées personnalisées actives ({scheduleOverrides.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {scheduleOverrides.map((ov) => (
                <div key={ov.id} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{ov.label}</span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    ({ov.openingHour}-{ov.closingHour} · {ov.gameDurationMinutes}+{ov.bufferDurationMinutes}m)
                  </span>
                  <button
                    type="button"
                    onClick={() => laserStore.removeScheduleOverride(ov.id)}
                    className="text-red-400 hover:text-red-300 cursor-pointer ml-1"
                    title="Supprimer cette règle"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2 : Blocage Granulaire (Journée entière, Plage horaire ou Créneaux individuels) */}
      <div className="p-5 rounded-xl border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h3 className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Contrôle des Créneaux & Blocage Granulaire ({dailySlots.length} créneaux le {selectedDate})
              </h3>
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Cliquez sur un créneau pour le bloquer/débloquer individuellement, ou utilisez le blocage par plage horaire / journée entière.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(e) => toggleBlockDate(e, selectedDate)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border cursor-pointer transition-colors"
              style={{
                backgroundColor: isDayBlocked ? 'rgba(239, 68, 68, 0.2)' : 'var(--bg-elevated)',
                borderColor: isDayBlocked ? '#ef4444' : 'var(--border-subtle)',
                color: isDayBlocked ? '#f87171' : 'var(--text-primary)',
              }}
            >
              {isDayBlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {isDayBlocked ? 'Débloquer la journée entière' : 'Bloquer la journée entière'}
            </button>

            {blockedSlotsForDate.length > 0 && !isDayBlocked && (
              <button
                type="button"
                onClick={() => laserStore.clearBlockedSlotsForDate(selectedDate)}
                className="px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                Tout débloquer ({blockedSlotsForDate.length})
              </button>
            )}
          </div>
        </div>
        {/* Outil rapide de blocage par plage horaire */}
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
          <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>Plage horaire :</span>
          <span>De</span>
          <input type="time" value={blockRangeFrom} onChange={(e) => setBlockRangeFrom(e.target.value)} className="px-2 py-1 font-mono rounded border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
          <span>à</span>
          <input type="time" value={blockRangeTo} onChange={(e) => setBlockRangeTo(e.target.value)} className="px-2 py-1 font-mono rounded border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
          <button
            type="button"
            onClick={() => laserStore.setBlockedTimeRange(selectedDate, blockRangeFrom, blockRangeTo, true)}
            className="px-3 py-1.5 font-bold rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 cursor-pointer"
          >
            Bloquer la plage
          </button>
          <button
            type="button"
            onClick={() => laserStore.setBlockedTimeRange(selectedDate, blockRangeFrom, blockRangeTo, false)}
            className="px-3 py-1.5 font-semibold rounded-lg border cursor-pointer"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            Débloquer la plage
          </button>
        </div>

        {/* Grille interactive des créneaux de la journée */}
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
          {dailySlots.map((slot) => {
            const isSlotBlocked = isDayBlocked || blockedSlotsForDate.includes(slot.startTime);
            const isFull = slot.bookedVests >= slot.maxVests;
            return (
              <button
                key={slot.id}
                type="button"
                disabled={isDayBlocked}
                onClick={() => laserStore.toggleBlockedSlot(selectedDate, slot.startTime)}
                className="p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between"
                style={{
                  backgroundColor: isSlotBlocked ? 'rgba(239, 68, 68, 0.1)' : 'var(--bg-elevated)',
                  borderColor: isSlotBlocked ? 'rgba(239, 68, 68, 0.4)' : 'var(--border-subtle)',
                  opacity: isDayBlocked ? 0.6 : 1,
                }}
                title={isSlotBlocked ? 'Cliquer pour débloquer ce créneau' : 'Cliquer pour bloquer ce créneau'}
              >
                <div className="flex items-center justify-between w-full mb-1">
                  <span className="font-mono font-bold text-xs" style={{ color: isSlotBlocked ? '#f87171' : 'var(--text-primary)' }}>
                    {slot.startTime}
                  </span>
                  {isSlotBlocked ? (
                    <Lock className="w-3 h-3 text-red-400" />
                  ) : (
                    <Unlock className="w-3 h-3 opacity-40" style={{ color: 'var(--text-muted)' }} />
                  )}
                </div>
                <div className="text-[10px] font-mono mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  {slot.bookedVests}/{slot.maxVests} gilets
                </div>
                <span
                  className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded text-center w-full"
                  style={{
                    backgroundColor: isSlotBlocked
                      ? 'rgba(239, 68, 68, 0.2)'
                      : isFull
                      ? 'rgba(245, 158, 11, 0.2)'
                      : 'rgba(34, 197, 94, 0.15)',
                    color: isSlotBlocked ? '#f87171' : isFull ? '#fbbf24' : '#4ade80',
                  }}
                >
                  {isSlotBlocked ? 'Bloqué' : isFull ? 'Complet' : 'Ouvert'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <button onClick={() => setFilterStatus('all')} className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${filterStatus === 'all' ? 'font-bold' : ''}`} style={{ backgroundColor: filterStatus === 'all' ? 'var(--accent-primary)' : 'transparent', color: filterStatus === 'all' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Tous ({dateBookings.length})</button>
          <button onClick={() => setFilterStatus('pending')} className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${filterStatus === 'pending' ? 'font-bold' : ''}`} style={{ backgroundColor: filterStatus === 'pending' ? 'var(--accent-primary)' : 'transparent', color: filterStatus === 'pending' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>En Attente ({dateBookings.filter((b) => b.checkInStatus === 'pending').length})</button>
          <button onClick={() => setFilterStatus('checked_in')} className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${filterStatus === 'checked_in' ? 'font-bold' : ''}`} style={{ backgroundColor: filterStatus === 'checked_in' ? 'var(--accent-primary)' : 'transparent', color: filterStatus === 'checked_in' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Émargés ({checkedInCount})</button>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5" style={{ color: 'var(--text-muted)' }} />
          <input type="text" placeholder="Rechercher nom, réf..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
        </div>
      </div>

      <div className="space-y-3">
        {blockedDates.includes(selectedDate) ? (
          <div className="p-12 text-center rounded-xl border border-red-900/30 bg-red-950/10">
            <Lock className="w-8 h-8 mx-auto mb-3 opacity-80 text-red-500" />
            <h3 className="text-sm font-semibold mb-1 text-red-400">Cette journée est bloquée aux réservations</h3>
            <p className="text-xs text-red-500/70">Les clients ne peuvent pas réserver de créneaux à cette date.</p>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="p-12 text-center rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <Clock className="w-8 h-8 mx-auto mb-3 opacity-40" style={{ color: 'var(--text-muted)' }} />
            <h3 className="text-sm font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Aucun départ trouvé pour cette date</h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Sélectionnez une autre date ou effectuez une réservation de test.</p>
          </div>
        ) : (
          filteredBookings.map((b) => {
            const isCheckedIn = b.checkInStatus === 'checked_in';
            return (
              <div key={b.id} className="p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all" style={{ backgroundColor: 'var(--bg-surface)', borderColor: isCheckedIn ? 'var(--border-subtle)' : 'var(--border-focus)', opacity: isCheckedIn ? 0.85 : 1, boxShadow: isCheckedIn ? 'none' : '0 0 10px var(--accent-glow)' }}>
                <div className="flex items-center gap-4">
                  <div className="p-3 rounded-xl border text-center min-w-[70px]" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <div className="text-lg font-bold font-mono tracking-tight" style={{ color: 'var(--text-primary)' }}>{b.timeSlot}</div>
                    <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>{b.durationTotalMinutes} min</div>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{b.customer.fullName}</span>
                      <span className="text-xs font-mono font-semibold" style={{ color: 'var(--accent-primary)' }}>{b.bookingRef}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span>{b.formulaName}</span><span>·</span>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{b.playersCount} joueurs</span><span>·</span>
                      <span>Tél: {b.customer.phone}</span>
                      {b.assignedTable && <span className="px-2 py-0.5 rounded text-[11px] font-semibold" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent-primary)' }}>{b.assignedTable}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 self-end md:self-center">
                  <div className="text-right">
                    <div className="text-xs font-mono font-bold" style={{ color: 'var(--text-primary)' }}>{b.totalAmount} €</div>
                    {b.stripeCardBrand === 'Sur place' ? (
                      <div className="text-[10px] font-semibold text-amber-400">À payer sur place</div>
                    ) : (
                      <div className="text-[10px]" style={{ color: '#4ade80' }}>Payé Stripe CB</div>
                    )}
                  </div>
                  {isCheckedIn ? (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ backgroundColor: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}><CheckCircle2 className="w-3.5 h-3.5" />Émargé</div>
                  ) : (
                    <button onClick={() => handleCheckIn(b.id)} className="px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-all uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>Pointer l'arrivée</button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {scannerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="p-6 rounded-2xl border max-w-md w-full space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
             <div className="flex items-center justify-between">
              <div className="flex items-center gap-2"><QrCode className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} /><h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>Scanner le Pass</h3></div>
              <button onClick={() => setScannerOpen(false)} className="text-xs px-2 py-1 rounded cursor-pointer" style={{ color: 'var(--text-muted)' }}>Fermer</button>
            </div>
            <div className="space-y-3">
              <input type="text" placeholder="Ex: LQ-84920" value={scanInput} onChange={(e) => setScanInput(e.target.value)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border uppercase tracking-wider" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
              <button onClick={handleSimulateScan} className="w-full py-2 text-xs font-bold rounded-lg uppercase tracking-wider cursor-pointer" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>Valider</button>
              {scanSuccessMsg && <div className="p-3 rounded-lg text-xs font-semibold text-center" style={{ backgroundColor: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>{scanSuccessMsg}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};