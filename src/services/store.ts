import type {
  AgeGroup, ArenaConfig, BlockedSlotsMap, BookingAddon, BookingAddonSelection, BookingItem,
  BookingOption, BookingRecord, BookingSource, CreateBookingInput, CustomerType,
  HiboutikSyncStatus, LaserFormula, PaymentStatus, ScheduleOverride, ScheduleSettings,
  ThemeVariables, TimeSlot, VoucherKind, VoucherVatRegime,
} from '../types';

export interface CreateBookingServerResult {
  ok: boolean;
  status?: number;
  bookingCode?: string;
  booking?: BookingRecord;
  fullyCoveredByVoucher?: boolean;
  error?: string;
}
import { applyThemeVariables, THEME_PRESETS } from './themePresets';
import { getCurrentAccessToken } from './auth';

export const DEFAULT_OPTIONS: BookingOption[] = [
  {
    id: 'opt-free-drink',
    name: '1 boisson offerte',
    description: 'Soda, sirop ou jus de fruits offert par joueur (inclus sans supplément)',
    priceTtc: 0,
    pricingMode: 'per_player',
    vatRate: 10,
    defaultSelected: true,
    allowQuantity: false,
    maxQuantity: 1,
    active: true,
  },
  {
    id: 'opt-drink-pack',
    name: 'Pack Boissons',
    description: 'Soda ou jus de fruits frais au choix après la partie',
    priceTtc: 3,
    pricingMode: 'per_player',
    vatRate: 10,
    defaultSelected: false,
    allowQuantity: true,
    maxQuantity: 5,
    active: true,
  },
  {
    id: 'opt-bday-cake',
    name: "Gâteau d'anniversaire",
    description: 'Gâteau chocolat ou fruits préparé pour le goûter (forfait)',
    priceTtc: 25,
    pricingMode: 'flat',
    vatRate: 5.5,
    defaultSelected: false,
    allowQuantity: true,
    maxQuantity: 3,
    active: true,
  },
  {
    id: 'opt-medal',
    name: 'Médaille Souvenir Laser Champion',
    description: 'Médaille en métal gravé pour commémorer la victoire',
    priceTtc: 5,
    pricingMode: 'flat',
    vatRate: 20,
    defaultSelected: false,
    allowQuantity: true,
    maxQuantity: 10,
    active: true,
  },
  {
    id: 'opt-tshirt',
    name: 'T-Shirt Officiel Laser Quest Pro',
    description: 'T-shirt respirant noir avec logo néon sérigraphié',
    priceTtc: 15,
    pricingMode: 'flat',
    vatRate: 20,
    defaultSelected: false,
    allowQuantity: true,
    maxQuantity: 5,
    active: true,
  },
];

export const DEFAULT_FORMULAS: LaserFormula[] = [
  { id: 'form-1-session', name: 'Partie Découverte', tagline: '1 session intensive de jeu dans le labyrinthe', type: 'session', pricingType: 'per_player', gamesCount: 1, pricePerPlayer: 11, minPlayers: 1, includesTable: false, tableDurationMinutes: 0, description: 'Idéal pour une première expérience ou une partie rapide entre amis. Briefing tactique, équipement et débriefing des scores inclus.', perks: ['1 session en arène', 'Veste & Phaser laser dernière génération', 'Feuille de score individuelle remise en fin de partie'], availableOptionIds: ['opt-drink-pack', 'opt-medal', 'opt-tshirt'], isActive: true },
  { id: 'form-2-sessions', name: 'Double Impact', tagline: '2 sessions de jeu avec pause briefing intermédiaire', type: 'session', pricingType: 'per_player', gamesCount: 2, pricePerPlayer: 19, minPlayers: 1, includesTable: false, tableDurationMinutes: 0, description: 'La formule la plus populaire ! Permet d’adapter sa stratégie entre les deux manches et de tester différents modes de jeu.', perks: ['2 sessions complètes', 'Pause fraîcheur entre les manches', 'Changement de mode de jeu (Solo / Équipe)', 'Débriefing tactique comparatif'], availableOptionIds: ['opt-drink-pack', 'opt-medal', 'opt-tshirt'], isActive: true },
  { id: 'form-bday-galactic', name: 'Pack Anniversaire Galactique', tagline: '2 parties + Espace Table Réservée + Boissons & Bonbons', type: 'birthday', pricingType: 'flat_pack', gamesCount: 2, pricePerPlayer: 120, includedPlayers: 6, extraPlayerPrice: 18, minPlayers: 6, includesTable: true, tableDurationMinutes: 90, description: 'L’anniversaire inoubliable ! 2 parties dans le labyrinthe, une table réservée pendant 1h30 pour le goûter, sodas à volonté et sachets de bonbons.', perks: ['2 sessions de Laser Game', 'Table privatisée dédiée pendant 1h30', 'Boissons fraîches et bonbons offerts', 'Cartons d’invitation personnalisables fournis', 'Cadeau VIP pour l’enfant fêté'], availableOptionIds: ['opt-free-drink', 'opt-bday-cake', 'opt-medal', 'opt-tshirt'], isActive: true },
  { id: 'form-bday-ultimate', name: 'Pack Anniversaire Ultime', tagline: '3 parties + Table Réservée 2h + Formule Goûter VIP', type: 'birthday', pricingType: 'flat_pack', gamesCount: 3, pricePerPlayer: 190, includedPlayers: 8, extraPlayerPrice: 22, minPlayers: 8, includesTable: true, tableDurationMinutes: 120, description: 'Le summum de l’aventure Laser Quest ! 3 parties exaltantes, 2h complètes d’espace table, goûter complet et médaille souvenir pour tous.', perks: ['3 sessions de Laser Game en arène', 'Table privatisée réservée pendant 2h00', 'Boissons à volonté + gâteau d’anniversaire inclus', 'Cartons d’invitation officiels', 'Trophée du vainqueur et médailles pour les invités'], availableOptionIds: ['opt-free-drink', 'opt-bday-cake', 'opt-medal', 'opt-tshirt'], isActive: true },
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

    const nowMs = Date.now();
    const matchingBookings = bookings.filter((b) => {
      if (b.date !== dateStr || b.timeSlot !== slotStart) return false;
      if (b.paymentStatus === 'cancelled') return false;
      if (b.paymentStatus === 'pending_payment' && b.expiresAt) {
        const exp = new Date(b.expiresAt).getTime();
        if (!Number.isNaN(exp) && exp < nowMs) return false;
      }
      return true;
    });
    const bookedVests = matchingBookings.some((b) => b.isExclusive)
      ? effectiveConfig.maxVests
      : matchingBookings.reduce((sum, b) => sum + b.playersCount, 0);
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
  return `/reservation/${encodeURIComponent(bookingRef)}`;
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
  if (booking.paymentStatus === 'pending_link' || booking.paymentStatus === 'pending_payment') {
    if (booking.depositAmount > 0) {
      paymentLine = `Acompte à régler (${formatEuro(booking.depositAmount)} sur ${formatEuro(booking.totalAmount)}) : ${paymentUrl}`;
    } else {
      paymentLine = `Lien de règlement (${formatEuro(booking.totalAmount)}) : ${paymentUrl}`;
    }
  } else if (booking.paymentStatus === 'unpaid') {
    paymentLine = `Règlement sur place : ${formatEuro(booking.totalAmount)} (ou paiement en ligne : ${paymentUrl})`;
  } else if (booking.paymentStatus === 'deposit_paid') {
    const remaining = Math.max(0, booking.totalAmount - booking.paidAmount);
    paymentLine = `Acompte réglé (${formatEuro(booking.paidAmount)}). Solde : ${formatEuro(remaining)} — Portail : ${paymentUrl}`;
  } else if (booking.paymentStatus === 'cancelled') {
    paymentLine = `Réservation annulée.`;
  } else {
    paymentLine = `Réservation soldée (${formatEuro(booking.totalAmount)}). Détails : ${paymentUrl}`;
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

export function getFormulaAvailableOptions(
  formula: LaserFormula | undefined,
  allOptions: BookingOption[]
): BookingOption[] {
  if (!formula) return [];
  const allowedIds = formula.availableOptionIds;
  if (!allowedIds || allowedIds.length === 0) return [];
  const allowedSet = new Set(allowedIds);
  return allOptions.filter((opt) => opt.active && allowedSet.has(opt.id));
}

export function getDefaultOptionSelections(options: BookingOption[]): Record<string, number> {
  const initial: Record<string, number> = {};
  for (const opt of options) {
    if (opt.defaultSelected) {
      initial[opt.id] = 1;
    }
  }
  return initial;
}

export function computeOptionLine(
  option: BookingOption,
  selectedQty: number,
  playersCount: number
): { effectiveQuantity: number; unitPriceTtc: number; lineTotalTtc: number } {
  const qty = Math.max(0, Math.floor(selectedQty || 0));
  if (qty <= 0) {
    return { effectiveQuantity: 0, unitPriceTtc: option.priceTtc, lineTotalTtc: 0 };
  }
  const effectiveQuantity =
    option.pricingMode === 'per_player' ? qty * Math.max(1, playersCount) : qty;
  const lineTotalTtc = Math.round(effectiveQuantity * option.priceTtc * 100) / 100;
  return {
    effectiveQuantity,
    unitPriceTtc: option.priceTtc,
    lineTotalTtc,
  };
}

export function buildBookingItemsWithOptions(
  formula: LaserFormula,
  playersCount: number,
  availableOptions: BookingOption[],
  selectedQuantities: Record<string, number>
): { items: BookingItem[]; addons: BookingAddonSelection[]; optionsTotal: number } {
  const items: BookingItem[] = [];
  const addons: BookingAddonSelection[] = [];
  let optionsTotal = 0;

  if (formula.pricingType === 'flat_pack') {
    const included = formula.includedPlayers ?? formula.minPlayers;
    const extraPlayers = Math.max(0, playersCount - included);
    items.push({
      label: `Forfait ${formula.name} (jusqu'à ${included} j.)`,
      quantity: 1,
      unitPriceTtc: formula.pricePerPlayer,
      vatRate: 20.0,
    });
    if (extraPlayers > 0 && (formula.extraPlayerPrice ?? 0) > 0) {
      items.push({
        label: `Joueur supplémentaire — ${formula.name}`,
        quantity: extraPlayers,
        unitPriceTtc: formula.extraPlayerPrice ?? 0,
        vatRate: 20.0,
      });
    }
  } else {
    items.push({
      label: formula.name,
      quantity: playersCount,
      unitPriceTtc: formula.pricePerPlayer,
      vatRate: 20.0,
    });
  }

  for (const opt of availableOptions) {
    const selectedQty = selectedQuantities[opt.id] || 0;
    if (selectedQty <= 0) continue;
    const { effectiveQuantity, unitPriceTtc, lineTotalTtc } = computeOptionLine(
      opt,
      selectedQty,
      playersCount
    );
    optionsTotal = Math.round((optionsTotal + lineTotalTtc) * 100) / 100;

    items.push({
      label: opt.name,
      quantity: effectiveQuantity,
      unitPriceTtc,
      vatRate: opt.vatRate,
      hiboutikProductId: opt.hiboutikProductId?.trim() || null,
    });

    addons.push({
      id: opt.id,
      name: opt.name,
      quantity: effectiveQuantity,
      unitPrice: unitPriceTtc,
      vatRate: opt.vatRate,
      hiboutikProductId: opt.hiboutikProductId?.trim() || null,
    });
  }

  return { items, addons, optionsTotal };
}

export function buildDefaultBookingItems(bookingData: CreateBookingInput): BookingItem[] {
  if (bookingData.items && bookingData.items.length > 0) {
    return bookingData.items;
  }

  const items: BookingItem[] = [];
  const formula = bookingData.formula;

  if (formula.pricingType === 'flat_pack') {
    const included = formula.includedPlayers ?? formula.minPlayers;
    const extraPlayers = Math.max(0, bookingData.playersCount - included);
    items.push({
      label: `Forfait ${formula.name} (jusqu'à ${included} j.)`,
      quantity: 1,
      unitPriceTtc: formula.pricePerPlayer,
      vatRate: 20.0,
    });
    if (extraPlayers > 0 && (formula.extraPlayerPrice ?? 0) > 0) {
      items.push({
        label: `Joueur supplémentaire — ${formula.name}`,
        quantity: extraPlayers,
        unitPriceTtc: formula.extraPlayerPrice ?? 0,
        vatRate: 20.0,
      });
    }
  } else {
    items.push({
      label: formula.name,
      quantity: bookingData.playersCount,
      unitPriceTtc: formula.pricePerPlayer,
      vatRate: 20.0,
    });
  }

  for (const addon of bookingData.addons || []) {
    const isDrinkOrFood = /boisson|soda|jus|goûter|gateau|gâteau|bonbon/i.test(addon.name);
    items.push({
      label: addon.name,
      quantity: addon.quantity,
      unitPriceTtc: addon.unitPrice,
      vatRate: typeof addon.vatRate === 'number' ? addon.vatRate : isDrinkOrFood ? 10.0 : 20.0,
      hiboutikProductId: addon.hiboutikProductId ?? null,
    });
  }

  return items;
}

interface SupabaseCustomerRow {
  id: string;
  customer_type: CustomerType;
  full_name: string;
  phone: string;
  email: string | null;
  company_name: string | null;
  siret: string | null;
  marketing_opt_in: boolean;
  marketing_opt_in_at: string | null;
}

interface SupabaseBookingItemRow {
  id: string;
  booking_id: string;
  label: string;
  quantity: number;
  unit_price_ttc: number;
  vat_rate: number;
  hiboutik_product_id: string | null;
}

interface PublicAvailabilitySlot {
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  playersCount: number;
  isExclusive: boolean;
}

const ANONYMIZED_BOOKING_ID_PREFIX = 'avail-';

function isAnonymizedAvailabilityBooking(record: BookingRecord): boolean {
  return record.id.startsWith(ANONYMIZED_BOOKING_ID_PREFIX);
}

function mapAvailabilitySlotToBooking(slot: PublicAvailabilitySlot, index: number): BookingRecord {
  const safeTime = typeof slot.startTime === 'string' ? slot.startTime.slice(0, 5) : '14:00';
  return normalizeBookingRecord({
    id: `${ANONYMIZED_BOOKING_ID_PREFIX}${slot.date}-${safeTime}-${index}`,
    bookingRef: `AVAIL-${slot.date.replace(/-/g, '')}-${safeTime.replace(':', '')}-${index}`,
    formulaId: 'public-availability',
    formulaName: 'Créneau occupé',
    date: slot.date,
    timeSlot: safeTime,
    durationTotalMinutes: Math.max(1, Number(slot.durationMinutes) || 20),
    playersCount: Math.max(1, Number(slot.playersCount) || 1),
    isExclusive: Boolean(slot.isExclusive),
    ageGroup: 'mixed',
    charterDiscountPercent: 0,
    customer: {
      fullName: 'Créneau occupé',
      phone: '',
      email: '',
      customerType: 'b2c',
    },
    customerName: 'Créneau occupé',
    customerPhone: '',
    customerEmail: '',
    addons: [],
    items: [],
    totalAmount: 0,
    depositAmount: 0,
    paidAmount: 0,
    paymentStatus: 'paid',
    source: 'online',
    expiresAt: null,
    stripeSessionId: null,
    stripePaymentId: '',
    stripeCardBrand: 'Carte',
    stripeLast4: '---',
    checkInStatus: 'pending',
    createdAt: '',
  });
}

interface SupabaseBookingRow {
  id: string;
  code: string;
  customer_id: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  formula_id: string;
  players_count: number;
  is_exclusive: boolean;
  age_group: AgeGroup;
  source: BookingSource;
  charter_discount_percent: number;
  subtotal_amount_ttc?: number | null;
  voucher_code?: string | null;
  voucher_kind?: VoucherKind | null;
  voucher_vat_regime?: VoucherVatRegime | null;
  voucher_discount_ttc?: number | null;
  voucher_redeemed_at?: string | null;
  total_amount_ttc: number;
  deposit_amount_ttc: number;
  paid_amount_ttc: number;
  payment_status: PaymentStatus;
  checked_in: boolean;
  expires_at: string | null;
  stripe_session_id: string | null;
  stripe_payment_intent_id?: string | null;
  hiboutik_sale_id?: string | null;
  hiboutik_sync_status?: HiboutikSyncStatus | null;
  hiboutik_synced_at?: string | null;
  hiboutik_last_error?: string | null;
  notes: string | null;
  reschedule_count?: number | null;
  original_start_time?: string | null;
  rescheduled_at?: string | null;
  reschedule_reason?: string | null;
  created_at: string;
  updated_at: string;
  customers?: SupabaseCustomerRow | SupabaseCustomerRow[] | null;
  booking_items?: SupabaseBookingItemRow[] | null;
}

function mapSupabaseRowToBooking(row: SupabaseBookingRow, formulas: LaserFormula[]): BookingRecord {
  const customerObj = Array.isArray(row.customers) ? row.customers[0] : row.customers;
  const matchedFormula =
    formulas.find((f) => f.id === row.formula_id) ||
    DEFAULT_FORMULAS.find((f) => f.id === row.formula_id);
  const startTime = typeof row.start_time === 'string' ? row.start_time.slice(0, 5) : '14:00';
  const items: BookingItem[] = (row.booking_items || []).map((item) => ({
    id: item.id,
    bookingId: item.booking_id,
    label: item.label,
    quantity: Number(item.quantity),
    unitPriceTtc: Number(item.unit_price_ttc),
    vatRate: Number(item.vat_rate),
    hiboutikProductId: item.hiboutik_product_id,
  }));

  const fullName = customerObj?.full_name || 'Client';
  const phone = customerObj?.phone || '';
  const email = customerObj?.email || '';

  return normalizeBookingRecord({
    id: row.id,
    bookingRef: row.code,
    customerId: row.customer_id,
    formulaId: row.formula_id,
    formulaName: matchedFormula?.name || items[0]?.label || row.formula_id,
    date: row.date,
    timeSlot: startTime,
    durationTotalMinutes: Number(row.duration_minutes) || 20,
    playersCount: Number(row.players_count) || 1,
    isExclusive: Boolean(row.is_exclusive),
    ageGroup: row.age_group || 'mixed',
    charterDiscountPercent: Number(row.charter_discount_percent) || 0,
    customer: {
      fullName,
      phone,
      email,
      notes: row.notes || undefined,
      customerType: customerObj?.customer_type || 'b2c',
      companyName: customerObj?.company_name ?? null,
      siret: customerObj?.siret ?? null,
      marketingOptIn: Boolean(customerObj?.marketing_opt_in),
      marketingOptInAt: customerObj?.marketing_opt_in_at ?? null,
    },
    customerName: fullName,
    customerPhone: phone,
    customerEmail: email,
    addons: [],
    items,
    totalAmount: Number(row.total_amount_ttc) || 0,
    depositAmount: Number(row.deposit_amount_ttc) || 0,
    paidAmount: Number(row.paid_amount_ttc) || 0,
    paidAmountTtc: Number(row.paid_amount_ttc) || 0,
    voucherCode: row.voucher_code ?? null,
    voucherKind: (row.voucher_kind as VoucherKind | null) ?? null,
    voucherVatRegime: (row.voucher_vat_regime as VoucherVatRegime | null) ?? null,
    subtotalAmountTtc:
      row.subtotal_amount_ttc !== undefined && row.subtotal_amount_ttc !== null
        ? Number(row.subtotal_amount_ttc) || 0
        : Number(row.total_amount_ttc) || 0,
    voucherDiscountTtc: Math.max(0, Number(row.voucher_discount_ttc) || 0),
    voucherRedeemedAt: row.voucher_redeemed_at ?? null,
    paymentStatus: row.payment_status,
    source: row.source || 'online',
    expiresAt: row.expires_at,
    stripeSessionId: row.stripe_session_id,
    stripePaymentIntentId: row.stripe_payment_intent_id ?? null,
    stripePaymentId: row.stripe_session_id || '',
    stripeCardBrand: row.source === 'phone' ? 'Sur place' : 'Carte',
    stripeLast4: '---',
    hiboutikSaleId: row.hiboutik_sale_id ?? null,
    hiboutikSyncStatus: row.hiboutik_sync_status ?? undefined,
    hiboutikSyncedAt: row.hiboutik_synced_at ?? null,
    hiboutikLastError: row.hiboutik_last_error ?? null,
    rescheduleCount: Math.max(0, Number(row.reschedule_count ?? 0) || 0),
    originalStartTime:
      typeof row.original_start_time === 'string' && row.original_start_time.length >= 5
        ? row.original_start_time.slice(0, 5)
        : null,
    rescheduledAt: row.rescheduled_at ?? null,
    rescheduleReason: row.reschedule_reason ?? null,
    checkInStatus: row.checked_in ? 'checked_in' : 'pending',
    notes: row.notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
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
  private options: BookingOption[];
  private formulaOptionsMap: Record<string, string[]>;
  private listeners: (() => void)[] = [];

  constructor() {
    this.themeVars = THEME_PRESETS[0].variables;
    this.arenaConfig = DEFAULT_ARENA_CONFIG;
    this.bookings = INITIAL_BOOKINGS;
    this.blockedDates = [];
    this.blockedSlots = {};
    this.scheduleOverrides = [];
    // Sécurité anti-crash : on charge les formules et options par défaut au démarrage
    this.formulas = DEFAULT_FORMULAS;
    this.options = DEFAULT_OPTIONS;
    this.formulaOptionsMap = {};
    this.loadFromStorage();
    this.formulas = this.applyFormulaOptionsMap(this.formulas);
    applyThemeVariables(this.themeVars);
  }

  private applyFormulaOptionsMap(formulas: LaserFormula[]): LaserFormula[] {
    return formulas.map((f) => {
      if (Object.prototype.hasOwnProperty.call(this.formulaOptionsMap, f.id)) {
        return { ...f, availableOptionIds: [...this.formulaOptionsMap[f.id]] };
      }
      if (f.availableOptionIds !== undefined) return f;
      const fallback = DEFAULT_FORMULAS.find((df) => df.id === f.id);
      return fallback?.availableOptionIds
        ? { ...f, availableOptionIds: [...fallback.availableOptionIds] }
        : f;
    });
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
          this.bookings = this.deduplicateBookings(
            parsed.map((b: BookingRecord) => normalizeBookingRecord(b))
          );
        }
      }
      const savedBlockedDates = localStorage.getItem('lq_blocked_dates'); if (savedBlockedDates) this.blockedDates = JSON.parse(savedBlockedDates);
      const savedBlockedSlots = localStorage.getItem('lq_blocked_slots'); if (savedBlockedSlots) this.blockedSlots = JSON.parse(savedBlockedSlots);
      const savedOverrides = localStorage.getItem('lq_schedule_overrides'); if (savedOverrides) this.scheduleOverrides = JSON.parse(savedOverrides);
      const savedOptions = localStorage.getItem('lq_booking_options');
      if (savedOptions) {
        const parsedOptions = JSON.parse(savedOptions);
        if (Array.isArray(parsedOptions)) this.options = parsedOptions;
      }
      const savedFormulaOptionsMap = localStorage.getItem('lq_formula_options_map');
      if (savedFormulaOptionsMap) {
        const parsedMap = JSON.parse(savedFormulaOptionsMap);
        if (parsedMap && typeof parsedMap === 'object') this.formulaOptionsMap = parsedMap;
      }
    } catch {}
  }

  private saveToStorage() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('lq_theme_vars', JSON.stringify(this.themeVars));
      localStorage.setItem('lq_arena_config', JSON.stringify(this.arenaConfig));
      const persistableBookings = this.bookings.filter((b) => !isAnonymizedAvailabilityBooking(b));
      localStorage.setItem('lq_bookings', JSON.stringify(persistableBookings));
      localStorage.setItem('lq_blocked_dates', JSON.stringify(this.blockedDates));
      localStorage.setItem('lq_blocked_slots', JSON.stringify(this.blockedSlots));
      localStorage.setItem('lq_schedule_overrides', JSON.stringify(this.scheduleOverrides));
      localStorage.setItem('lq_booking_options', JSON.stringify(this.options));
      localStorage.setItem('lq_formula_options_map', JSON.stringify(this.formulaOptionsMap));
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
  public getOptions(): BookingOption[] { return this.options.map((o) => ({ ...o })); }

  public saveOption(option: BookingOption): BookingOption {
    const normalized: BookingOption = {
      ...option,
      id: option.id?.trim() || `opt-${Date.now()}`,
      name: option.name.trim(),
      description: option.description?.trim() || undefined,
      priceTtc: Math.max(0, Number(option.priceTtc) || 0),
      pricingMode: option.pricingMode === 'per_player' ? 'per_player' : 'flat',
      vatRate: option.vatRate === 5.5 ? 5.5 : option.vatRate === 10 ? 10 : 20,
      hiboutikProductId: option.hiboutikProductId?.trim() || undefined,
      defaultSelected: Boolean(option.defaultSelected),
      allowQuantity: Boolean(option.allowQuantity),
      maxQuantity: option.allowQuantity ? Math.max(1, Math.floor(Number(option.maxQuantity) || 5)) : 1,
      active: Boolean(option.active),
    };
    const exists = this.options.some((o) => o.id === normalized.id);
    this.options = exists
      ? this.options.map((o) => (o.id === normalized.id ? normalized : o))
      : [...this.options, normalized];
    this.saveToStorage();
    return normalized;
  }

  public deleteOption(id: string): void {
    this.options = this.options.filter((o) => o.id !== id);
    const nextMap: Record<string, string[]> = {};
    for (const [formulaId, optIds] of Object.entries(this.formulaOptionsMap)) {
      nextMap[formulaId] = optIds.filter((optId) => optId !== id);
    }
    this.formulaOptionsMap = nextMap;
    this.formulas = this.formulas.map((f) =>
      f.availableOptionIds
        ? { ...f, availableOptionIds: f.availableOptionIds.filter((optId) => optId !== id) }
        : f
    );
    this.saveToStorage();
  }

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
          this.formulas = this.applyFormulaOptionsMap(stripeFormulas);
          this.notify();
        }
      } else {
        console.error("Erreur API Stripe : statut", response.status);
      }
    } catch (error) {
      console.error("Impossible de joindre l'API Stripe :", error);
    }
  }

  public async addFormula(formula: LaserFormula): Promise<{ ok: boolean; error?: string }> {
    if (formula.availableOptionIds !== undefined) {
      this.formulaOptionsMap = {
        ...this.formulaOptionsMap,
        [formula.id]: [...formula.availableOptionIds],
      };
    }

    try {
      const token = await getCurrentAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch('/api/formulas', {
        method: 'POST',
        headers,
        body: JSON.stringify(formula),
      });

      if (response.status === 401 || response.status === 403) {
        const message =
          'Une session administrateur valide est requise pour créer une formule. Veuillez vous connecter sur /admin.';
        console.error(`[store.addFormula] HTTP ${response.status} — ${message}`);
        return { ok: false, error: message };
      }

      if (response.ok) {
        const created = await response.json().catch(() => null);
        if (created?.id && formula.availableOptionIds !== undefined) {
          this.formulaOptionsMap = {
            ...this.formulaOptionsMap,
            [created.id]: [...formula.availableOptionIds],
          };
          this.saveToStorage();
        }
        await this.refreshFormulasFromStripe();
        return { ok: true };
      } else {
        console.error("Erreur serveur lors de la création sur Stripe");
        const exists = this.formulas.some((f) => f.id === formula.id);
        this.formulas = exists
          ? this.formulas.map((f) => (f.id === formula.id ? formula : f))
          : [...this.formulas, formula];
        this.saveToStorage();
        return { ok: false, error: `Erreur serveur Stripe (HTTP ${response.status}).` };
      }
    } catch (error) {
      console.error("Impossible de joindre l'API pour créer la formule :", error);
      const exists = this.formulas.some((f) => f.id === formula.id);
      this.formulas = exists
        ? this.formulas.map((f) => (f.id === formula.id ? formula : f))
        : [...this.formulas, formula];
      this.saveToStorage();
      return { ok: false, error: "Impossible de joindre l'API pour créer la formule." };
    }
  }

  public async updateFormula(
    id: string,
    updates: Partial<LaserFormula>
  ): Promise<{ ok: boolean; error?: string }> {
    if (updates.availableOptionIds !== undefined) {
      this.formulaOptionsMap = {
        ...this.formulaOptionsMap,
        [id]: [...updates.availableOptionIds],
      };
    }

    // Mise à jour optimiste locale immédiate (conserve availableOptionIds même hors-ligne)
    this.formulas = this.formulas.map((f) => (f.id === id ? { ...f, ...updates } : f));
    this.saveToStorage();

    // Si l'ID ne commence pas par 'prod_', c'est une formule par défaut pas encore sur Stripe : on la crée sur Stripe
    if (!id.startsWith('prod_')) {
      const fullFormula = this.formulas.find(f => f.id === id);
      if (fullFormula) {
        return this.addFormula({ ...fullFormula, ...updates });
      }
      return { ok: false, error: 'Formule introuvable.' };
    }

    try {
      const token = await getCurrentAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch('/api/formulas', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ id, ...updates }),
      });

      if (response.status === 401 || response.status === 403) {
        const message =
          'Une session administrateur valide est requise pour modifier une formule. Veuillez vous connecter sur /admin.';
        console.error(`[store.updateFormula] HTTP ${response.status} — ${message}`);
        await this.refreshFormulasFromStripe();
        return { ok: false, error: message };
      }

      if (response.ok) {
        await this.refreshFormulasFromStripe();
        return { ok: true };
      } else {
        console.error("Erreur serveur lors de la modification sur Stripe");
        return { ok: false, error: `Erreur serveur Stripe (HTTP ${response.status}).` };
      }
    } catch (error) {
      console.error("Impossible de joindre l'API pour modifier la formule :", error);
      return { ok: false, error: "Impossible de joindre l'API pour modifier la formule." };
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

  private generateBookingUuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  private deduplicateBookings(records: BookingRecord[]): BookingRecord[] {
    const seenIds = new Set<string>();
    const seenRefs = new Set<string>();
    const result: BookingRecord[] = [];
    for (const record of records) {
      const normRef = (record.bookingRef || '').trim().toUpperCase();
      const normId = (record.id || '').trim();
      if ((normId && seenIds.has(normId)) || (normRef && seenRefs.has(normRef))) {
        continue;
      }
      if (normId) seenIds.add(normId);
      if (normRef) seenRefs.add(normRef);
      result.push(record);
    }
    return result;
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
    return this.bookings.find((b) => b.bookingRef.trim().toUpperCase() === normalized);
  }

  private async loadPublicAvailabilitySlots(): Promise<BookingRecord[]> {
    try {
      const response = await fetch('/api/public/availability', {
        method: 'GET',
        cache: 'no-store',
      });

      if (!response.ok) {
        console.error('[store.refreshBookingsFromSupabase] /api/public/availability HTTP', response.status);
        return this.getBookings();
      }

      const payload = (await response.json().catch(() => null)) as PublicAvailabilitySlot[] | null;
      if (!Array.isArray(payload)) {
        return this.getBookings();
      }

      const anonymized = payload.map((slot, idx) => mapAvailabilitySlotToBooking(slot, idx));
      this.bookings = anonymized;
      this.notify();
      return this.getBookings();
    } catch (err) {
      console.error('[store.refreshBookingsFromSupabase] Erreur /api/public/availability:', err);
      return this.getBookings();
    }
  }

  public async refreshBookingsFromSupabase(): Promise<BookingRecord[]> {
    if (typeof window === 'undefined') return this.getBookings();

    try {
      const token = await getCurrentAccessToken();
      if (token) {
        const response = await fetch('/api/admin/bookings', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: 'no-store',
        });

        if (response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { bookings?: SupabaseBookingRow[] }
            | SupabaseBookingRow[]
            | null;
          const rows = Array.isArray(payload)
            ? payload
            : Array.isArray(payload?.bookings)
            ? payload.bookings
            : null;

          if (rows) {
            const mapped = rows.map((row) => mapSupabaseRowToBooking(row, this.formulas));
            const existingRealBookings = this.bookings.filter(
              (b) => !isAnonymizedAvailabilityBooking(b)
            );
            this.bookings = this.deduplicateBookings([...mapped, ...existingRealBookings]);
            this.saveToStorage();
            return this.getBookings();
          }
          return this.getBookings();
        }

        if (response.status === 401 || response.status === 403) {
          return this.loadPublicAvailabilitySlots();
        }

        console.error('[store.refreshBookingsFromSupabase] /api/admin/bookings HTTP', response.status);
        return this.getBookings();
      }

      return this.loadPublicAvailabilitySlots();
    } catch (err) {
      console.error('[store.refreshBookingsFromSupabase] Exception:', err);
      return this.getBookings();
    }
  }

  public async fetchBookingByRef(ref: string): Promise<BookingRecord | null> {
    const normalized = ref.trim().toUpperCase();
    if (!normalized) return null;

    if (typeof window !== 'undefined') {
      try {
        const response = await fetch(`/api/public/booking?code=${encodeURIComponent(normalized)}`, {
          method: 'GET',
          cache: 'no-store',
        });

        if (response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            booking?: BookingRecord;
          } | null;
          if (payload?.booking) {
            const mapped = normalizeBookingRecord(payload.booking);
            this.bookings = this.deduplicateBookings([mapped, ...this.bookings]);
            this.saveToStorage();
            return mapped;
          }
        } else if (response.status !== 404) {
          console.error('[store.fetchBookingByRef] /api/public/booking HTTP', response.status);
        }
      } catch (err) {
        console.error('[store.fetchBookingByRef] Exception:', err);
      }
    }

    return this.getBookingByRef(normalized) ?? null;
  }

  public addBooking(bookingData: CreateBookingInput): BookingRecord {
    const bookingRef = this.generateUniqueBookingRef();
    const newId = this.generateBookingUuid();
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
    const items = buildDefaultBookingItems(bookingData);

    const newBooking: BookingRecord = {
      id: newId,
      bookingRef,
      formulaId: bookingData.formula.id,
      formulaName: bookingData.formula.name,
      date: bookingData.date,
      timeSlot: bookingData.timeSlot,
      durationTotalMinutes: bookingData.formula.gamesCount * this.arenaConfig.gameDurationMinutes,
      playersCount: bookingData.playersCount,
      isExclusive: Boolean(bookingData.isExclusive),
      ageGroup: bookingData.ageGroup || 'mixed',
      charterDiscountPercent: bookingData.charterDiscountPercent ?? 0,
      customer: {
        ...bookingData.customer,
        fullName: customerName,
        phone: customerPhone,
        email: customerEmail,
        customerType: bookingData.customer.customerType || 'b2c',
        marketingOptIn: Boolean(bookingData.customer.marketingOptIn),
        marketingOptInAt: bookingData.customer.marketingOptIn
          ? bookingData.customer.marketingOptInAt || new Date().toISOString()
          : null,
      },
      customerName,
      customerPhone,
      customerEmail,
      addons: bookingData.addons,
      items,
      totalAmount: bookingData.totalAmount,
      depositAmount,
      paidAmount,
      voucherCode: bookingData.voucherCode?.trim()
        ? bookingData.voucherCode.trim().toUpperCase()
        : null,
      paymentStatus,
      source,
      expiresAt: bookingData.expiresAt ?? null,
      stripeSessionId: bookingData.stripeSessionId ?? null,
      stripePaymentId: bookingData.stripePaymentId || (paymentStatus === 'paid' ? `ch_3M${Math.random().toString(36).substring(2, 14)}` : ''),
      stripeCardBrand: bookingData.cardBrand,
      stripeLast4: bookingData.last4,
      checkInStatus: 'pending',
      notes: bookingData.customer.notes,
      assignedTable,
      createdAt: new Date().toISOString(),
    };
    this.bookings = [newBooking, ...this.bookings];
    this.saveToStorage();
    void this.syncCreateBookingToSupabase(newBooking);
    return newBooking;
  }

  public async createBookingOnServer(
    bookingData: CreateBookingInput
  ): Promise<CreateBookingServerResult> {
    if (typeof window === 'undefined') {
      return { ok: false, error: 'Environnement navigateur requis.' };
    }
    try {
      const token = await getCurrentAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const items = buildDefaultBookingItems(bookingData);
      const isOnSite = bookingData.cardBrand === 'Sur place';
      const source: BookingSource = bookingData.source ?? (isOnSite ? 'phone' : 'online');
      const paymentStatus: PaymentStatus =
        bookingData.paymentStatus ?? (isOnSite ? 'unpaid' : 'pending_payment');
      const depositAmount = Math.max(
        0,
        Math.min(bookingData.totalAmount, Number(bookingData.depositAmount ?? 0))
      );
      const paidAmount =
        typeof bookingData.paidAmount === 'number' ? Math.max(0, bookingData.paidAmount) : 0;
      const customerName = bookingData.customer.fullName.trim();
      const customerPhone = bookingData.customer.phone.trim();
      const customerEmail = (bookingData.customer.email || '').trim();
      const cleanedVoucherCode = bookingData.voucherCode?.trim()
        ? bookingData.voucherCode.trim().toUpperCase()
        : undefined;

      const payload = {
        formulaId: bookingData.formula.id,
        formulaName: bookingData.formula.name,
        formula: {
          id: bookingData.formula.id,
          name: bookingData.formula.name,
          pricingType: bookingData.formula.pricingType,
          gamesCount: bookingData.formula.gamesCount,
          pricePerPlayer: bookingData.formula.pricePerPlayer,
          includedPlayers: bookingData.formula.includedPlayers,
          extraPlayerPrice: bookingData.formula.extraPlayerPrice,
          minPlayers: bookingData.formula.minPlayers,
        },
        date: bookingData.date,
        timeSlot: bookingData.timeSlot,
        durationMinutes: bookingData.formula.gamesCount * this.arenaConfig.gameDurationMinutes,
        playersCount: bookingData.playersCount,
        isExclusive: Boolean(bookingData.isExclusive),
        ageGroup: bookingData.ageGroup || 'mixed',
        source,
        charterDiscountPercent: bookingData.charterDiscountPercent ?? 0,
        totalAmountTtc: bookingData.totalAmount,
        depositAmountTtc: depositAmount,
        paidAmountTtc: paidAmount,
        paymentStatus,
        expiresAt: bookingData.expiresAt ?? null,
        notes: bookingData.customer.notes || undefined,
        customer: {
          fullName: customerName,
          phone: customerPhone,
          email: customerEmail || null,
          notes: bookingData.customer.notes,
          customerType: bookingData.customer.customerType || 'b2c',
          companyName: bookingData.customer.companyName ?? null,
          siret: bookingData.customer.siret ?? null,
          marketingOptIn: Boolean(bookingData.customer.marketingOptIn),
          marketingOptInAt: bookingData.customer.marketingOptIn
            ? bookingData.customer.marketingOptInAt || new Date().toISOString()
            : null,
        },
        items: items.map((item) => ({
          label: item.label,
          quantity: item.quantity,
          unitPriceTtc: item.unitPriceTtc,
          vatRate: item.vatRate,
          hiboutikProductId: item.hiboutikProductId ?? null,
        })),
        addons: bookingData.addons || [],
        ...(cleanedVoucherCode ? { voucherCode: cleanedVoucherCode } : {}),
      };

      const response = await fetch('/api/public/booking', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as {
        code?: string;
        bookingCode?: string;
        booking?: BookingRecord;
        fullyCoveredByVoucher?: boolean;
        error?: string;
      } | null;

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: data?.error || `Impossible d'enregistrer la réservation (HTTP ${response.status}).`,
        };
      }

      const bookingCode = (data?.bookingCode || data?.code || data?.booking?.bookingRef || '')
        .trim()
        .toUpperCase();
      if (!bookingCode || !data?.booking) {
        return {
          ok: false,
          status: response.status,
          error: 'Réponse serveur incomplète lors de la création de la réservation.',
        };
      }

      const mapped = normalizeBookingRecord({
        ...data.booking,
        bookingRef: bookingCode,
        customerName: data.booking.customerName || customerName,
        customerPhone: data.booking.customerPhone || customerPhone,
        customerEmail: data.booking.customerEmail || customerEmail,
        customer: {
          ...data.booking.customer,
          fullName: data.booking.customer?.fullName || customerName,
          phone: data.booking.customer?.phone || customerPhone,
          email: data.booking.customer?.email || customerEmail,
        },
        addons: bookingData.addons || [],
      });
      this.bookings = this.deduplicateBookings([mapped, ...this.bookings]);
      this.saveToStorage();

      return {
        ok: true,
        status: response.status,
        bookingCode,
        booking: mapped,
        fullyCoveredByVoucher: Boolean(data.fullyCoveredByVoucher),
      };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Erreur réseau lors de la création de la réservation.';
      console.error('[store.createBookingOnServer] Exception:', err);
      return { ok: false, error: message };
    }
  }

  public checkInBooking(bookingId: string) {
    let targetRef: string | undefined;
    this.bookings = this.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      targetRef = b.bookingRef;
      return {
        ...b,
        checkInStatus: 'checked_in',
        checkInTime: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      };
    });
    this.saveToStorage();
    if (targetRef) {
      void this.syncBookingUpdateByRef(targetRef, { checked_in: true });
    }
  }

  public toggleCheckInBooking(bookingId: string) {
    let targetRef: string | undefined;
    let nextCheckedIn = false;
    this.bookings = this.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      targetRef = b.bookingRef;
      if (b.checkInStatus === 'checked_in') {
        nextCheckedIn = false;
        return { ...b, checkInStatus: 'pending', checkInTime: undefined };
      }
      nextCheckedIn = true;
      return {
        ...b,
        checkInStatus: 'checked_in',
        checkInTime: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      };
    });
    this.saveToStorage();
    if (targetRef) {
      void this.syncBookingUpdateByRef(targetRef, { checked_in: nextCheckedIn });
    }
  }

  public updateBookingPaymentStatus(bookingId: string, paymentStatus: PaymentStatus, customPaidAmount?: number) {
    let targetRef: string | undefined;
    let syncedPaidAmount = 0;
    this.bookings = this.bookings.map((b) => {
      if (b.id !== bookingId) return b;
      targetRef = b.bookingRef;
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
      syncedPaidAmount = nextPaidAmount;
      return {
        ...b,
        paymentStatus,
        paidAmount: nextPaidAmount,
      };
    });
    this.saveToStorage();
    if (targetRef) {
      void this.syncBookingUpdateByRef(targetRef, {
        payment_status: paymentStatus,
        paid_amount_ttc: syncedPaidAmount,
      });
    }
  }

  public async rescheduleBooking(
    bookingRef: string,
    newDate: string,
    newTimeSlot: string
  ): Promise<BookingRecord | null> {
    const normalized = bookingRef.trim().toUpperCase();
    let updated: BookingRecord | null = null;

    this.bookings = this.bookings.map((b) => {
      if (b.bookingRef.toUpperCase() !== normalized) return b;
      updated = { ...b, date: newDate, timeSlot: newTimeSlot, updatedAt: new Date().toISOString() };
      return updated;
    });
    this.saveToStorage();

    await this.syncBookingUpdateByRef(normalized, {
      date: newDate,
      start_time: newTimeSlot.length === 5 ? `${newTimeSlot}:00` : newTimeSlot,
    });

    return updated;
  }

  private async syncCreateBookingToSupabase(booking: BookingRecord): Promise<void> {
    if (typeof window === 'undefined') return;

    try {
      const token = await getCurrentAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const localCode = booking.bookingRef.trim().toUpperCase();
      const payload = {
        formulaId: booking.formulaId,
        formulaName: booking.formulaName,
        date: booking.date,
        timeSlot: booking.timeSlot,
        durationMinutes: booking.durationTotalMinutes,
        playersCount: booking.playersCount,
        isExclusive: Boolean(booking.isExclusive),
        ageGroup: booking.ageGroup || 'mixed',
        source: booking.source,
        charterDiscountPercent: booking.charterDiscountPercent ?? 0,
        totalAmountTtc: booking.totalAmount,
        depositAmountTtc: booking.depositAmount,
        paidAmountTtc: booking.paidAmount,
        paymentStatus: booking.paymentStatus,
        expiresAt: booking.expiresAt ?? null,
        notes: booking.notes || booking.customer.notes || undefined,
        customer: {
          fullName: booking.customerName || booking.customer.fullName,
          phone: booking.customerPhone || booking.customer.phone || '',
          email: booking.customerEmail || booking.customer.email || null,
          notes: booking.customer.notes,
          customerType: booking.customer.customerType || 'b2c',
          companyName: booking.customer.companyName ?? null,
          siret: booking.customer.siret ?? null,
          marketingOptIn: Boolean(booking.customer.marketingOptIn),
          marketingOptInAt: booking.customer.marketingOptIn
            ? booking.customer.marketingOptInAt || new Date().toISOString()
            : null,
        },
        items: (booking.items || []).map((item) => ({
          label: item.label,
          quantity: item.quantity,
          unitPriceTtc: item.unitPriceTtc,
          vatRate: item.vatRate,
          hiboutikProductId: item.hiboutikProductId ?? null,
        })),
        addons: booking.addons || [],
        ...(booking.voucherCode ? { voucherCode: booking.voucherCode } : {}),
      };

      const response = await fetch('/api/public/booking', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as {
        code?: string;
        bookingCode?: string;
        booking?: BookingRecord;
        error?: string;
      } | null;

      if (!response.ok) {
        console.error(
          `[store.syncCreateBookingToSupabase] HTTP ${response.status}:`,
          data?.error || 'Erreur serveur lors de la création de la réservation.'
        );
        return;
      }

      const serverBooking = data?.booking;
      const serverCode = (serverBooking?.bookingRef || data?.code || data?.bookingCode || localCode)
        .trim()
        .toUpperCase();
      const serverId = serverBooking?.id || booking.id;
      const serverCustomerId = serverBooking?.customerId || booking.customerId;
      const serverItems =
        Array.isArray(serverBooking?.items) && serverBooking.items.length > 0
          ? serverBooking.items
          : booking.items;

      // Aligne strictement la référence locale sur le code unique retourné par le serveur
      booking.id = serverId;
      booking.bookingRef = serverCode;
      if (serverCustomerId) booking.customerId = serverCustomerId;
      if (serverItems) booking.items = serverItems;

      this.bookings = this.deduplicateBookings(
        this.bookings.map((b) =>
          b.id === booking.id || b.bookingRef.trim().toUpperCase() === localCode
            ? {
                ...b,
                id: serverId,
                bookingRef: serverCode,
                customerId: serverCustomerId ?? b.customerId,
                items: serverItems ?? b.items,
                paymentStatus: serverBooking?.paymentStatus ?? b.paymentStatus,
                totalAmount:
                  typeof serverBooking?.totalAmount === 'number'
                    ? serverBooking.totalAmount
                    : b.totalAmount,
                subtotalAmountTtc:
                  typeof serverBooking?.subtotalAmountTtc === 'number'
                    ? serverBooking.subtotalAmountTtc
                    : b.subtotalAmountTtc,
                voucherCode:
                  serverBooking?.voucherCode !== undefined
                    ? serverBooking.voucherCode
                    : b.voucherCode,
                voucherKind:
                  serverBooking?.voucherKind !== undefined
                    ? serverBooking.voucherKind
                    : b.voucherKind,
                voucherVatRegime:
                  serverBooking?.voucherVatRegime !== undefined
                    ? serverBooking.voucherVatRegime
                    : b.voucherVatRegime,
                voucherDiscountTtc:
                  typeof serverBooking?.voucherDiscountTtc === 'number'
                    ? serverBooking.voucherDiscountTtc
                    : b.voucherDiscountTtc,
                voucherRedeemedAt:
                  serverBooking?.voucherRedeemedAt !== undefined
                    ? serverBooking.voucherRedeemedAt
                    : b.voucherRedeemedAt,
                paidAmount:
                  typeof serverBooking?.paidAmount === 'number'
                    ? serverBooking.paidAmount
                    : b.paidAmount,
                expiresAt:
                  serverBooking?.expiresAt !== undefined ? serverBooking.expiresAt : b.expiresAt,
              }
            : b
        )
      );
      this.saveToStorage();
    } catch (err) {
      console.error('[store.syncCreateBookingToSupabase] Exception:', err);
    }
  }

  private async syncBookingUpdateByRef(
    bookingRef: string,
    patch: Record<string, unknown>
  ): Promise<{ ok: boolean; status?: number; error?: string }> {
    if (typeof window === 'undefined') {
      return { ok: false, error: 'Environnement navigateur requis.' };
    }

    const normalizedCode = bookingRef.trim().toUpperCase();
    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        const message =
          'Une session administrateur valide est requise pour modifier une réservation (HTTP 401).';
        console.error(`[store.syncBookingUpdateByRef] ${message}`);
        return { ok: false, status: 401, error: message };
      }

      const response = await fetch('/api/admin/bookings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          code: normalizedCode,
          patch,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        booking?: SupabaseBookingRow;
        error?: string;
      } | null;

      if (response.status === 401 || response.status === 403) {
        const message =
          data?.error ||
          'Accès administrateur refusé : veuillez vous reconnecter sur /admin.';
        console.error(`[store.syncBookingUpdateByRef] HTTP ${response.status} — ${message}`);
        return { ok: false, status: response.status, error: message };
      }

      if (!response.ok) {
        const message = data?.error || `Erreur serveur (HTTP ${response.status}).`;
        console.error(`[store.syncBookingUpdateByRef] HTTP ${response.status} — ${message}`);
        return { ok: false, status: response.status, error: message };
      }

      if (data?.booking) {
        const mapped = mapSupabaseRowToBooking(data.booking, this.formulas);
        this.bookings = this.deduplicateBookings([mapped, ...this.bookings]);
        this.saveToStorage();
      }

      return { ok: true, status: response.status };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur réseau lors de la mise à jour.';
      console.error('[store.syncBookingUpdateByRef] Exception:', err);
      return { ok: false, error: message };
    }
  }
}

export const laserStore = new LaserQuestStore();