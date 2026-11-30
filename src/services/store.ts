import type {
  ArenaConfig, BlockedSlotsMap, BookingAddon, BookingRecord, BookingSource, CreateBookingInput,
  LaserFormula, PaymentStatus, ScheduleOverride, ScheduleSettings, ThemeVariables, TimeSlot,
} from '../types';
import { applyThemeVariables, THEME_PRESETS } from './themePresets';

export const DEFAULT_FORMULAS: LaserFormula[] = [
  { id: 'form-1-session', name: 'Partie Découverte', tagline: '1 session intensive de jeu dans le labyrinthe', type: 'session', pricingType: 'per_player', gamesCount: 1, pricePerPlayer: 11, minPlayers: 1, includesTable: false, tableDurationMinutes: 0, description: 'Idéal pour une première expérience ou une partie rapide entre amis. Briefing tactique, équipement et débriefing des scores inclus.', perks: ['1 session en arène', 'Veste & Phaser laser dernière génération', 'Feuille de score individuelle remise en fin de partie'], isActive: true },
  { id: 'form-2-sessions', name: 'Double Impact', tagline: '2 sessions de jeu avec pause briefing intermédiaire', type: 'session', pricingType: 'per_player', gamesCount: 2, pricePerPlayer: 19, minPlayers: 1, includesTable: false, tableDurationMinutes: 0, description: 'La formule la plus populaire ! Permet d’adapter sa stratégie entre les deux manches et de tester différents modes de jeu.', perks: ['2 sessions complètes', 'Pause fraîcheur entre les manches', 'Changement de mode de jeu (Solo / Équipe)', 'Débriefing tactique comparatif'], isActive: true },
  { id: 'form-bday-galactic', name: 'Pack Anniversaire Galactique', tagline: '2 parties + Espace Table Réservée + Boissons & Bonbons', type: 'birthday', pricingType: 'flat_pack', gamesCount: 2, pricePerPlayer: 120, includedPlayers: 6, extraPlayerPrice: 18, minPlayers: 6, includesTable: true, tableDurationMinutes: 90, description: 'L’anniversaire inoubliable ! 2 parties dans le labyrinthe, une table réservée pendant 1h30 pour le goûter, sodas à volonté et sachets de bonbons.', perks: ['2 sessions de Laser Game', 'Table privatisée dédiée pendant 1h30', 'Boissons fraîches et bonbons offerts', 'Cartons d’invitation personnalisables fournis', 'Cadeau VIP pour l’enfant fêté'], isActive: true },
  { id: 'form-bday-ultimate', name: 'Pack Anniversaire Ultime', tagline: '3 parties + Table Réservée 2h + Formule Goûter VIP', type: 'birthday', pricingType: 'flat_pack', gamesCount: 3, pricePerPlayer: 190, includedPlayers: 8, extraPlayerPrice: 22, minPlayers: 8, includesTable: true, tableDurationMinutes: 120, description: 'Le summum de l’aventure Laser Quest ! 3 parties exaltantes, 2h complètes d’espace table, goûter complet et médaille souvenir pour tous.', perks: ['3 sessions de Laser Game en arène', 'Table privatisée réservée pendant 2h00', 'Boissons à volonté + gâteau d’anniversaire inclus', 'Cartons d’invitation officiels', 'Trophée du vainqueur et médailles pour les invités'], isActive: true },
];

export const DEFAULT_ADDONS: BookingAddon[] = [
  { id: 'addon-drink', name: 'Pack Boissons Fraîches', price: 3.0, description: 'Soda ou jus de fruits au choix après la partie' },
  { id: 'addon-tshirt', name: 'T-Shirt Officiel Laser Quest Pro', price: 15.0, description: 'T-shirt respirant noir avec logo néon sérigraphié' },
  { id: 'addon-medal', name: 'Médaille Souvenir Laser Champion', price: 5.0, description: 'Médaille en métal gravé pour commémorer la victoire' },
];

export const DEFAULT_ARENA_CONFIG: ArenaConfig = { gameDurationMinutes: 20, bufferDurationMinutes: 10, openingHour: '14:00', closingHour: '22:30', maxVests: 30, totalBirthdayTables: 4 };

export function getTodayString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatEuro(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);
}

export function calculateFormulaCost(formula: LaserFormula, playersCount: number): number {
  if (formula.pricingType === 'flat_pack') {
    const included = formula.includedPlayers ?? formula.minPlayers;
    const extraPlayers = Math.max(0, playersCount - included);
    return formula.pricePerPlayer + extraPlayers * (formula.extraPlayerPrice ?? 0);
  }
  return formula.pricePerPlayer * playersCount;
}

export function formatTableDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return '0 min';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours}h00`;
  return `${hours}h${String(mins).padStart(2, '0')}`;
}

export const WEEKDAYS_CONFIG: { day: number; short: string; long: string }[] = [
  { day: 1, short: 'Lun', long: 'Lundi' },
  { day: 2, short: 'Mar', long: 'Mardi' },
  { day: 3, short: 'Mer', long: 'Mercredi' },
  { day: 4, short: 'Jeu', long: 'Jeudi' },
  { day: 5, short: 'Ven', long: 'Vendredi' },
  { day: 6, short: 'Sam', long: 'Samedi' },
  { day: 0, short: 'Dim', long: 'Dimanche' },
];

export function formatFormulaRestrictionSummary(formula: LaserFormula, verbose = false): string | null {
  if (!formula.hasTimeRestriction) return null;
  const parts: string[] = [];

  if (formula.allowedDaysOfWeek && formula.allowedDaysOfWeek.length > 0 && formula.allowedDaysOfWeek.length < 7) {
    const ordered = WEEKDAYS_CONFIG.filter((w) => formula.allowedDaysOfWeek!.includes(w.day));
    if (verbose) {
      parts.push(
        ordered.length === 1
          ? `Valable le ${ordered[0].long}`
          : `Valable : ${ordered.map((o) => o.short).join(', ')}`
      );
    } else {
      parts.push(ordered.map((o) => o.short).join(', '));
    }
  } else if (verbose) {
    parts.push('Offre soumise à horaires');
  }

  if (formula.allowedStartTime || formula.allowedEndTime) {
    const start = formula.allowedStartTime || '00:00';
    const end = formula.allowedEndTime || '23:59';
    parts.push(verbose ? `de ${start} à ${end}` : `${start}-${end}`);
  }

  if (formula.validFromDate || formula.validUntilDate) {
    if (formula.validFromDate && formula.validUntilDate) {
      parts.push(verbose ? `du ${formula.validFromDate} au ${formula.validUntilDate}` : `${formula.validFromDate} → ${formula.validUntilDate}`);
    } else if (formula.validFromDate) {
      parts.push(`dès le ${formula.validFromDate}`);
    } else if (formula.validUntilDate) {
      parts.push(`jusqu'au ${formula.validUntilDate}`);
    }
  }

  return parts.length > 0 ? parts.join(verbose ? ' ' : ' • ') : null;
}

export function checkFormulaDateEligibility(
  formula: LaserFormula,
  dateStr: string
): { allowed: boolean; reason?: string } {
  if (!formula.hasTimeRestriction) return { allowed: true };

  if (formula.validFromDate && dateStr < formula.validFromDate) {
    return { allowed: false, reason: `Cette formule est valable à partir du ${formula.validFromDate}.` };
  }
  if (formula.validUntilDate && dateStr > formula.validUntilDate) {
    return { allowed: false, reason: `Cette formule n'est plus valable après le ${formula.validUntilDate}.` };
  }

  if (formula.allowedDaysOfWeek && formula.allowedDaysOfWeek.length > 0) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dayOfWeek = new Date(y, m - 1, d).getDay();
    if (!formula.allowedDaysOfWeek.includes(dayOfWeek)) {
      const allowedNames = WEEKDAYS_CONFIG.filter((w) => formula.allowedDaysOfWeek!.includes(w.day)).map((w) => w.long);
      return {
        allowed: false,
        reason: `Cette formule est uniquement disponible le : ${allowedNames.join(', ')}.`,
      };
    }
  }

  return { allowed: true };
}

export function isSlotAllowedForFormula(formula: LaserFormula, slot: TimeSlot): boolean {
  if (!formula.hasTimeRestriction) return true;
  const slotMin = timeToMinutes(slot.startTime);
  if (formula.allowedStartTime) {
    const startMin = timeToMinutes(formula.allowedStartTime);
    if (slotMin < startMin) return false;
  }
  if (formula.allowedEndTime) {
    const endMin = timeToMinutes(formula.allowedEndTime);
    if (slotMin > endMin) return false;
  }
  return true;
}

function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function generateDailySlots(
  dateStr: string,
  config: ArenaConfig,
  bookings: BookingRecord[],
  blockedSlotsForDate?: string[],
  isDayBlocked?: boolean
): TimeSlot[] {
  const slots: TimeSlot[] = [];
  const effectiveConfig =
    typeof laserStore !== 'undefined'
      ? laserStore.getEffectiveArenaConfigForDate(dateStr, config)
      : config;
  const blockedSlotTimes =
    blockedSlotsForDate ??
    (typeof laserStore !== 'undefined' ? laserStore.getBlockedSlotsForDate(dateStr) : []);
  const dayBlocked =
    isDayBlocked ??
    (typeof laserStore !== 'undefined' ? laserStore.getBlockedDates().includes(dateStr) : false);

  const startMins = timeToMinutes(effectiveConfig.openingHour);
  let endMins = timeToMinutes(effectiveConfig.closingHour);
  if (endMins <= startMins) endMins += 24 * 60;
  const step = effectiveConfig.gameDurationMinutes + effectiveConfig.bufferDurationMinutes;

  let currentMins = startMins;

  while (currentMins + effectiveConfig.gameDurationMinutes <= endMins) {
    const slotStart = minutesToTime(currentMins);
    const slotEnd = minutesToTime(currentMins + effectiveConfig.gameDurationMinutes);
    const slotId = `${dateStr}-${slotStart.replace(':', '')}`;

    const matchingBookings = bookings.filter((b) => b.date === dateStr && b.timeSlot === slotStart);
    const bookedVests = matchingBookings.reduce((sum, b) => sum + b.playersCount, 0);
    const bookedTables = matchingBookings.filter((b) => b.assignedTable !== undefined).length;

    let status: TimeSlot['status'] = 'available';
    if (dayBlocked || blockedSlotTimes.includes(slotStart)) {
      status = 'closed';
    } else if (bookedVests >= effectiveConfig.maxVests) {
      status = 'full';
    } else if (bookedVests >= effectiveConfig.maxVests - 8) {
      status = 'almost_full';
    }

    slots.push({
      id: slotId,
      date: dateStr,
      startTime: slotStart,
      endTime: slotEnd,
      durationMinutes: effectiveConfig.gameDurationMinutes,
      maxVests: effectiveConfig.maxVests,
      bookedVests,
      totalBirthdayTables: effectiveConfig.totalBirthdayTables,
      bookedBirthdayTables: bookedTables,
      status,
    });
    currentMins += step;
  }
  return slots;
}

const INITIAL_BOOKINGS: BookingRecord[] = [];

export function getPaymentPath(bookingRef: string): string {
  return `/payer/${encodeURIComponent(bookingRef)}`;
}

export function getPaymentUrl(bookingRef: string): string {
  const path = getPaymentPath(bookingRef);
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

export function buildBookingSmsHref(booking: BookingRecord): string {
  const cleanPhone = (booking.customerPhone || booking.customer?.phone || '').replace(/[^\d+]/g, '');
  const paymentUrl = getPaymentUrl(booking.bookingRef);
  const formattedDate = (() => {
    const parts = booking.date.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return booking.date;
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  })();

  let paymentLine = '';
  if (booking.paymentStatus === 'pending_link') {
    if (booking.depositAmount > 0) {
      paymentLine = `Acompte à régler (${formatEuro(booking.depositAmount)} sur ${formatEuro(booking.totalAmount)}) : ${paymentUrl}`;
    } else {
      paymentLine = `Lien de règlement (${formatEuro(booking.totalAmount)}) : ${paymentUrl}`;
    }
  } else if (booking.paymentStatus === 'unpaid') {
    paymentLine = `Règlement sur place : ${formatEuro(booking.totalAmount)} (ou paiement en ligne : ${paymentUrl})`;
  } else if (booking.paymentStatus === 'deposit_paid') {
    const remaining = Math.max(0, booking.totalAmount - booking.paidAmount);
    paymentLine = `Acompte réglé (${formatEuro(booking.paidAmount)}). Solde : ${formatEuro(remaining)}.`;
  } else {
    paymentLine = `Réservation soldée (${formatEuro(booking.totalAmount)}).`;
  }

  const message = [
    `Laser Quest Tarbes — Confirmation ${booking.bookingRef}`,
    `Bonjour ${booking.customerName || booking.customer.fullName},`,
    `Votre créneau : ${formattedDate} à ${booking.timeSlot} (${booking.formulaName}, ${booking.playersCount} joueur${booking.playersCount > 1 ? 's' : ''}).`,
    paymentLine,
    `Merci d'arriver 15 min avant le début de la session.`,
  ].join('\n');

  return `sms:${cleanPhone}?body=${encodeURIComponent(message)}`;
}

function normalizeBookingRecord(raw: BookingRecord): BookingRecord {
  const customer = raw.customer || {
    fullName: raw.customerName || 'Client',
    email: raw.customerEmail || '',
    phone: raw.customerPhone || '',
  };
  const customerName = raw.customerName ?? customer.fullName ?? 'Client';
  const customerPhone = raw.customerPhone ?? customer.phone ?? '';
  const customerEmail = raw.customerEmail ?? customer.email ?? '';

  const isOnSite = raw.stripeCardBrand === 'Sur place';
  const source: BookingSource = raw.source ?? (isOnSite ? 'phone' : 'online');
  const paymentStatus: PaymentStatus =
    raw.paymentStatus ?? (isOnSite ? 'unpaid' : 'paid');
  const depositAmount = typeof raw.depositAmount === 'number' ? raw.depositAmount : 0;
  const paidAmount =
    typeof raw.paidAmount === 'number'
      ? raw.paidAmount
      : paymentStatus === 'paid'
      ? raw.totalAmount
      : paymentStatus === 'deposit_paid'
      ? depositAmount
      : 0;

  return {
    ...raw,
    customer: {
      ...customer,
      fullName: customerName,
      phone: customerPhone,
      email: customerEmail,
    },
    customerName,
    customerPhone,
    customerEmail,
    depositAmount,
    paidAmount,
    paymentStatus,
    source,
  };
}

class LaserQuestStore {
  private arenaConfig: ArenaConfig;
  private bookings: BookingRecord[];
  private themeVars: ThemeVariables;
  private blockedDates: string[];
  private blockedSlots: BlockedSlotsMap;
  private scheduleOverrides: ScheduleOverride[];
  private formulas: LaserFormula[];
  private listeners: (() => void)[] = [];

  constructor() {
    this.themeVars = THEME_PRESETS[0].variables;
    this.arenaConfig = DEFAULT_ARENA_CONFIG;
    this.bookings = INITIAL_BOOKINGS;
    this.blockedDates = [];
    this.blockedSlots = {};
    this.scheduleOverrides = [];
    // Sécurité anti-crash : on charge les formules par défaut au démarrage
    this.formulas = DEFAULT_FORMULAS;
    this.loadFromStorage();
    applyThemeVariables(this.themeVars);
  }

  private loadFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const savedTheme = localStorage.getItem('lq_theme_vars'); if (savedTheme) this.themeVars = JSON.parse(savedTheme);
      const savedArena = localStorage.getItem('lq_arena_config'); if (savedArena) this.arenaConfig = JSON.parse(savedArena);
      const savedBookings = localStorage.getItem('lq_bookings');
      if (savedBookings) {
        const parsed = JSON.parse(savedBookings);
        if (Array.isArray(parsed)) {
          this.bookings = parsed.map((b: BookingRecord) => normalizeBookingRecord(b));
        }
      }
      const savedBlockedDates = localStorage.getItem('lq_blocked_dates'); if (savedBlockedDates) this.blockedDates = JSON.parse(savedBlockedDates);
      const savedBlockedSlots = localStorage.getItem('lq_blocked_slots'); if (savedBlockedSlots) this.blockedSlots = JSON.parse(savedBlockedSlots);
      const savedOverrides = localStorage.getItem('lq_schedule_overrides'); if (savedOverrides) this.scheduleOverrides = JSON.parse(savedOverrides);
    } catch {}
  }

  private saveToStorage() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('lq_theme_vars', JSON.stringify(this.themeVars));
      localStorage.setItem('lq_arena_config', JSON.stringify(this.arenaConfig));
      localStorage.setItem('lq_bookings', JSON.stringify(this.bookings));
      localStorage.setItem('lq_blocked_dates', JSON.stringify(this.blockedDates));
      localStorage.setItem('lq_blocked_slots', JSON.stringify(this.blockedSlots));
      localStorage.setItem('lq_schedule_overrides', JSON.stringify(this.scheduleOverrides));
    } catch {}
    this.notify();
  }

  public subscribe(listener: () => void) {
    this.listeners.push(listener);
    return () => { this.listeners = this.listeners.filter((l) => l !== listener); };
  }

  private notify() { this.listeners.forEach((l) => l()); }

  public getArenaConfig(): ArenaConfig { return { ...this.arenaConfig }; }
  public getThemeVars(): ThemeVariables { return { ...this.themeVars }; }
  public getBookings(): BookingRecord[] { return [...this.bookings]; }
  public getBlockedDates(): string[] { return [...this.blockedDates]; }
  public getBlockedSlots(): BlockedSlotsMap { return { ...this.blockedSlots }; }
  public getBlockedSlotsForDate(dateStr: string): string[] { return [...(this.blockedSlots[dateStr] || [])]; }
  public getScheduleOverrides(): ScheduleOverride[] { return [...this.scheduleOverrides]; }
  public getFormulas(): LaserFormula[] { return [...this.formulas]; }

  public getScheduleOverrideForDate(dateStr: string): ScheduleOverride | undefined {
    // On prend la dernière règle applicable (la plus récente)
    for (let i = this.scheduleOverrides.length - 1; i >= 0; i--) {
      const ov = this.scheduleOverrides[i];
      if (ov.startDate <= dateStr && dateStr <= ov.endDate) {
        return ov;
      }
    }
    return undefined;
  }

  public getEffectiveArenaConfigForDate(dateStr: string, baseConfig?: ArenaConfig): ArenaConfig {
    const base = baseConfig || this.arenaConfig;
    const override = this.getScheduleOverrideForDate(dateStr);
    if (!override) return { ...base };
    return {
      ...base,
      gameDurationMinutes: override.gameDurationMinutes,
      bufferDurationMinutes: override.bufferDurationMinutes,
      openingHour: override.openingHour,
      closingHour: override.closingHour,
    };
  }

  public async refreshFormulasFromStripe() {
    try {
      const response = await fetch('/api/formulas');
      if (response.ok) {
        const stripeFormulas = await response.json();
        // On ne remplace le catalogue local que si Stripe renvoie au moins 1 produit
        if (Array.isArray(stripeFormulas) && stripeFormulas.length > 0) {
          this.formulas = stripeFormulas;
          this.notify();
        }
      } else {
        console.error("Erreur API Stripe : statut", response.status);
      }
    } catch (error) {
      console.error("Impossible de joindre l'API Stripe :", error);
    }
  }

  public async addFormula(formula: LaserFormula) {
    try {
      const response = await fetch('/api/formulas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formula)
      });
      
      if (response.ok) {
        await this.refreshFormulasFromStripe();
      } else {
        console.error("Erreur serveur lors de la création sur Stripe");
      }
    } catch (error) {
      console.error("Impossible de joindre l'API pour créer la formule :", error);
    }
  }

  public async updateFormula(id: string, updates: Partial<LaserFormula>) {
    // Si l'ID ne commence pas par 'prod_', c'est une formule par défaut pas encore sur Stripe : on la crée sur Stripe
    if (!id.startsWith('prod_')) {
      const fullFormula = this.formulas.find(f => f.id === id);
      if (fullFormula) {
        await this.addFormula({ ...fullFormula, ...updates });
      }
      return;
    }

    try {
      const response = await fetch('/api/formulas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...updates })
      });

      if (response.ok) {
        await this.refreshFormulasFromStripe();
      } else {
        console.error("Erreur serveur lors de la modification sur Stripe");
      }
    } catch (error) {
      console.error("Impossible de joindre l'API pour modifier la formule :", error);
    }
  }

  public deleteFormula(id: string) {
    this.formulas = this.formulas.filter(f => f.id !== id);
    this.notify();
  }
  public moveFormulaUp(id: string) {
    const idx = this.formulas.findIndex(f => f.id === id);
    if (idx > 0) {
      const newFormulas = [...this.formulas];
      [newFormulas[idx - 1], newFormulas[idx]] = [newFormulas[idx], newFormulas[idx - 1]];
      this.formulas = newFormulas;
      this.notify();
    }
  }
  public moveFormulaDown(id: string) {
    const idx = this.formulas.findIndex(f => f.id === id);
    if (idx < this.formulas.length - 1 && idx >= 0) {
      const newFormulas = [...this.formulas];
      [newFormulas[idx + 1], newFormulas[idx]] = [newFormulas[idx], newFormulas[idx + 1]];
      this.formulas = newFormulas;
      this.notify();
    }
  }

  public updateArenaConfig(newConfig: Partial<ArenaConfig>) { this.arenaConfig = { ...this.arenaConfig, ...newConfig }; this.saveToStorage(); }
  public updateThemeVars(newVars: ThemeVariables) { this.themeVars = { ...newVars }; applyThemeVariables(newVars); this.saveToStorage(); }
  public toggleBlockedDate(dateStr: string) {
    if (this.blockedDates.includes(dateStr)) this.blockedDates = this.blockedDates.filter(d => d !== dateStr);
    else this.blockedDates = [...this.blockedDates, dateStr];
    this.saveToStorage();
  }

  public batchSetWeekdaysBlocked(
    daysOfWeek: number[],
    shouldBlock: boolean,
    startDateStr: string,
    endDateStr: string
  ): number {
    if (!daysOfWeek.length || !startDateStr || !endDateStr) return 0;
    const [fromStr, toStr] = startDateStr <= endDateStr ? [startDateStr, endDateStr] : [endDateStr, startDateStr];
    const [sy, sm, sd] = fromStr.split('-').map(Number);
    const [ey, em, ed] = toStr.split('-').map(Number);

    const current = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);
    const blockedSet = new Set(this.blockedDates);
    let affectedCount = 0;

    while (current <= end) {
      if (daysOfWeek.includes(current.getDay())) {
        const y = current.getFullYear();
        const m = String(current.getMonth() + 1).padStart(2, '0');
        const day = String(current.getDate()).padStart(2, '0');
        const dStr = `${y}-${m}-${day}`;
        if (shouldBlock) {
          if (!blockedSet.has(dStr)) affectedCount++;
          blockedSet.add(dStr);
        } else {
          if (blockedSet.has(dStr)) affectedCount++;
          blockedSet.delete(dStr);
        }
      }
      current.setDate(current.getDate() + 1);
    }

    this.blockedDates = Array.from(blockedSet);
    this.saveToStorage();
    return affectedCount;
  }

  public toggleBlockedSlot(dateStr: string, startTime: string) {
    const current = this.blockedSlots[dateStr] || [];
    const exists = current.includes(startTime);
    const updated = exists ? current.filter((t) => t !== startTime) : [...current, startTime];
    if (updated.length === 0) {
      const nextMap = { ...this.blockedSlots };
      delete nextMap[dateStr];
      this.blockedSlots = nextMap;
    } else {
      this.blockedSlots = { ...this.blockedSlots, [dateStr]: updated };
    }
    this.saveToStorage();
  }

  public setBlockedTimeRange(dateStr: string, fromTime: string, toTime: string, shouldBlock: boolean) {
    const fromMin = timeToMinutes(fromTime);
    const toMin = timeToMinutes(toTime);
    const slots = generateDailySlots(dateStr, this.arenaConfig, this.bookings, [], false);
    const matchingTimes = slots
      .filter((s) => {
        const m = timeToMinutes(s.startTime);
        return m >= Math.min(fromMin, toMin) && m <= Math.max(fromMin, toMin);
      })
      .map((s) => s.startTime);

    const current = new Set(this.blockedSlots[dateStr] || []);
    if (shouldBlock) {
      matchingTimes.forEach((t) => current.add(t));
    } else {
      matchingTimes.forEach((t) => current.delete(t));
    }

    const updated = Array.from(current);
    if (updated.length === 0) {
      const nextMap = { ...this.blockedSlots };
      delete nextMap[dateStr];
      this.blockedSlots = nextMap;
    } else {
      this.blockedSlots = { ...this.blockedSlots, [dateStr]: updated };
    }
    this.saveToStorage();
  }

  public clearBlockedSlotsForDate(dateStr: string) {
    if (!this.blockedSlots[dateStr]) return;
    const nextMap = { ...this.blockedSlots };
    delete nextMap[dateStr];
    this.blockedSlots = nextMap;
    this.saveToStorage();
  }

  public setScheduleForDateRange(startDate: string, endDate: string, settings: ScheduleSettings, label?: string) {
    const [from, to] = startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
    // Remplace une règle ayant exactement les mêmes bornes si elle existe déjà
    const filtered = this.scheduleOverrides.filter((o) => !(o.startDate === from && o.endDate === to));
    const newOverride: ScheduleOverride = {
      id: `sched-${Date.now()}`,
      label: label?.trim() || (from === to ? `Journée du ${from}` : `Période du ${from} au ${to}`),
      startDate: from,
      endDate: to,
      ...settings,
    };
    this.scheduleOverrides = [...filtered, newOverride];
    this.saveToStorage();
  }

  public removeScheduleOverride(id: string) {
    this.scheduleOverrides = this.scheduleOverrides.filter((o) => o.id !== id);
    this.saveToStorage();
  }

  private generateUniqueBookingRef(): string {
    const existing = new Set(this.bookings.map((b) => b.bookingRef.toUpperCase()));
    for (let attempt = 0; attempt < 50; attempt++) {
      const code = `LQT-${Math.floor(1000 + Math.random() * 9000)}`;
      if (!existing.has(code)) return code;
    }
    const fallbackSuffix = String(Date.now()).slice(-4);
    return `LQT-${fallbackSuffix}`;
  }

  public getBookingByRef(ref: string): BookingRecord | undefined {
    const normalized = ref.trim().toUpperCase();
    return this.bookings.find((b) => b.bookingRef.toUpperCase() === normalized);
  }

  public addBooking(bookingData: CreateBookingInput): BookingRecord {
    const bookingRef = this.generateUniqueBookingRef();
    const newId = `bkg-${Date.now()}`;
    let assignedTable: string | undefined = undefined;
    if (bookingData.formula.includesTable) {
      const tableNames = ['Table Alpha', 'Table Beta', 'Table Gamma', 'Table Delta'];
      const usedTables = this.bookings.filter((b) => b.date === bookingData.date && b.assignedTable).map((b) => b.assignedTable);
      assignedTable = tableNames.find((t) => !usedTables.includes(t)) || 'Table Epsilon (Réserve)';
    }

    const isOnSite = bookingData.cardBrand === 'Sur place';
    const source: BookingSource = bookingData.source ?? (isOnSite ? 'phone' : 'online');
    const paymentStatus: PaymentStatus = bookingData.paymentStatus ?? (isOnSite ? 'unpaid' : 'paid');
    const depositAmount = Math.max(0, Math.min(bookingData.totalAmount, Number(bookingData.depositAmount ?? 0)));
    const paidAmount =
      typeof bookingData.paidAmount === 'number'
        ? Math.max(0, bookingData.paidAmount)
        : paymentStatus === 'paid'
        ? bookingData.totalAmount
        : paymentStatus === 'deposit_paid'
        ? depositAmount
        : 0;

    const customerName = bookingData.customer.fullName.trim();
    const customerPhone = bookingData.customer.phone.trim();
    const customerEmail = (bookingData.customer.email || '').trim();

    const newBooking: BookingRecord = {
      id: newId,
      bookingRef,
      formulaId: bookingData.formula.id,
      formulaName: bookingData.formula.name,
      date: bookingData.date,
      timeSlot: bookingData.timeSlot,
      durationTotalMinutes: bookingData.formula.gamesCount * this.arenaConfig.gameDurationMinutes,
      playersCount: bookingData.playersCount,
      customer: {
        ...bookingData.customer,
        fullName: customerName,
        phone: customerPhone,
        email: customerEmail,
      },
      customerName,
      customerPhone,
      customerEmail,
      addons: bookingData.addons,
      totalAmount: bookingData.totalAmount,
      depositAmount,
      paidAmount,
      paymentStatus,
      source,
      stripePaymentId: bookingData.stripePaymentId || (paymentStatus === 'paid' ? `ch_3M${Math.random().toString(36).substring(2, 14)}` : ''),
      stripeCardBrand: bookingData.cardBrand,
      stripeLast4: bookingData.last4,
      checkInStatus: 'pending',
      assignedTable,
      createdAt: new Date().toISOString(),
    };
    this.bookings = [newBooking, ...this.bookings];
    this.saveToStorage();
    return newBooking;
  }

  public checkInBooking(bookingId: string) {
    this.bookings = this.bookings.map((b) =>
      b.id === bookingId
        ? {
            ...b,
            checkInStatus: 'checked_in',
            checkInTime: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          }
        : b
    );
    this.saveToStorage();
  }

  public toggleCheckInBooking(bookingId: string) {
    this.bookings = this.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      if (b.checkInStatus === 'checked_in') {
        return { ...b, checkInStatus: 'pending', checkInTime: undefined };
      }
      return {
        ...b,
        checkInStatus: 'checked_in',
        checkInTime: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      };
    });
    this.saveToStorage();
  }

  public updateBookingPaymentStatus(bookingId: string, paymentStatus: PaymentStatus, customPaidAmount?: number) {
    this.bookings = this.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      let nextPaidAmount = b.paidAmount;
      if (typeof customPaidAmount === 'number') {
        nextPaidAmount = Math.max(0, Math.min(b.totalAmount, customPaidAmount));
      } else if (paymentStatus === 'paid') {
        nextPaidAmount = b.totalAmount;
      } else if (paymentStatus === 'deposit_paid') {
        nextPaidAmount = b.depositAmount > 0 ? b.depositAmount : Math.round(b.totalAmount * 0.3);
      } else {
        nextPaidAmount = 0;
      }
      return {
        ...b,
        paymentStatus,
        paidAmount: nextPaidAmount,
      };
    });
    this.saveToStorage();
  }
}

export const laserStore = new LaserQuestStore();