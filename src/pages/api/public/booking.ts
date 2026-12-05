import { randomInt } from 'node:crypto';
import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../lib/supabase';
import { verifyAdminRequest } from '../../../services/adminAuth';
import {
  isValidDateString,
  normalizeTimeSlot,
  timeSlotToMinutes,
} from '../../../services/reschedulePolicy';
import { DEFAULT_FORMULAS } from '../../../services/store';
import { roundCurrency } from '../../../services/vat';
import { evaluateVoucherApplication, normalizeVoucherCode } from '../../../services/vouchers';
import { redeemVoucherForBooking } from '../../../services/voucherRedemption';
import type {
  AgeGroup,
  BookingAddonSelection,
  BookingItem,
  BookingRecord,
  BookingSource,
  CustomerType,
  OptionVatRate,
  PaymentStatus,
  VoucherDiscountType,
  VoucherKind,
  VoucherRecord,
  VoucherStatus,
  VoucherType,
  VoucherVatRegime,
} from '../../../types';

export const prerender = false;

/**
 * Endpoint serveur /api/public/booking (GET & POST)
 * - GET ?code=LQT-XXXX : lecture sécurisée d'une réservation pour ReservationPortal.tsx.
 * - POST : création serveur (anti-fraude client public vs création téléphone admin).
 * - Prix d'entrée TTC (`unitPriceTtc`), `vatRate` (20/10/5.5) et `hiboutikProductId` préservés
 *   sur `booking_items` et `bookings.items` (`HT = TTC / (1 + TVA/100)`, ventilation TVA finale
 *   à valider par l'expert-comptable). Tout paiement partiel = « acompte ».
 */

const BOOKING_CODE_REGEX = /^LQT-[A-Z0-9]{4,12}$/;
const DEFAULT_ARENA_MAX_CAPACITY = 30;
const PUBLIC_HOLD_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 25;

const ALLOWED_PAYMENT_STATUSES = new Set<PaymentStatus>([
  'unpaid',
  'pending_payment',
  'pending_link',
  'deposit_paid',
  'paid',
  'cancelled',
]);
const ALLOWED_AGE_GROUPS = new Set<AgeGroup>(['kids', 'teens', 'adults', 'mixed']);
const INACTIVE_STATUSES = new Set(['cancelled', 'expired', 'refunded']);
const EXPIRABLE_PENDING_STATUSES = new Set([
  'pending',
  'pending_payment',
  'pending_link',
  'unpaid',
]);

interface DbBookingItemRow {
  id: string;
  booking_id: string;
  label: string;
  quantity: number;
  unit_price_ttc: number;
  vat_rate: number;
  hiboutik_product_id: string | null;
}

interface DbCustomerSummary {
  full_name?: string | null;
  customer_type?: CustomerType | null;
}

interface DbBookingRow {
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
  voucher_kind?: string | null;
  voucher_vat_regime?: string | null;
  voucher_discount_ttc?: number | null;
  voucher_redeemed_at?: string | null;
  total_amount_ttc: number;
  deposit_amount_ttc: number;
  paid_amount_ttc: number;
  payment_status: PaymentStatus;
  checked_in: boolean;
  expires_at: string | null;
  stripe_session_id: string | null;
  notes: string | null;
  reschedule_count?: number | null;
  original_start_time?: string | null;
  rescheduled_at?: string | null;
  reschedule_reason?: string | null;
  items?: unknown;
  created_at: string;
  updated_at: string;
  customers?: DbCustomerSummary | DbCustomerSummary[] | null;
  booking_items?: DbBookingItemRow[] | null;
}

interface CapacityBookingRow {
  id: string;
  start_time: string;
  duration_minutes: number;
  players_count: number;
  is_exclusive: boolean;
  payment_status: string;
  expires_at: string | null;
}

interface CreateBookingRequestBody {
  formulaId?: string;
  formulaName?: string;
  formula?: {
    id?: string;
    name?: string;
    pricingType?: 'per_player' | 'flat_pack';
    gamesCount?: number;
    pricePerPlayer?: number;
    includedPlayers?: number;
    extraPlayerPrice?: number;
    minPlayers?: number;
  };
  date?: string;
  timeSlot?: string;
  startTime?: string;
  durationMinutes?: number;
  durationTotalMinutes?: number;
  playersCount?: number;
  isExclusive?: boolean;
  ageGroup?: string;
  source?: string;
  charterDiscountPercent?: number;
  totalAmount?: number;
  totalAmountTtc?: number;
  depositAmount?: number;
  depositAmountTtc?: number;
  paidAmount?: number;
  paidAmountTtc?: number;
  paymentStatus?: string;
  expiresAt?: string | null;
  notes?: string;
  customer?: {
    fullName?: string;
    phone?: string;
    email?: string | null;
    notes?: string;
    customerType?: string;
    companyName?: string | null;
    siret?: string | null;
    marketingOptIn?: boolean;
    marketingOptInAt?: string | null;
  };
  items?: Array<{
    label?: string;
    quantity?: number;
    unitPriceTtc?: number;
    vatRate?: number;
    hiboutikProductId?: string | null;
  }>;
  addons?: BookingAddonSelection[];
  voucherCode?: string;
  allowOverbook?: boolean;
}

interface DbVoucherRow {
  id: string;
  code: string;
  type: VoucherType;
  customer_id: string | null;
  label: string | null;
  voucher_kind: VoucherKind;
  vat_regime: VoucherVatRegime;
  discount_type: VoucherDiscountType;
  discount_value: number;
  initial_amount_ttc: number;
  remaining_amount_ttc: number;
  max_uses: number;
  uses_count: number;
  min_order_ttc: number;
  valid_from: string | null;
  expires_at: string | null;
  is_active: boolean;
  recipient_name: string | null;
  notes: string | null;
  status: VoucherStatus;
  created_at: string;
  updated_at: string;
}

function mapDbRowToVoucherRecord(row: DbVoucherRow): VoucherRecord {
  return {
    id: row.id,
    code: normalizeVoucherCode(row.code),
    type: row.type,
    customerId: row.customer_id ?? null,
    label: row.label ?? null,
    voucherKind: row.voucher_kind,
    vatRegime: row.vat_regime,
    discountType: row.discount_type,
    discountValue: roundCurrency(Math.max(0, Number(row.discount_value) || 0)),
    initialAmountTtc: roundCurrency(Math.max(0, Number(row.initial_amount_ttc) || 0)),
    remainingAmountTtc: roundCurrency(Math.max(0, Number(row.remaining_amount_ttc) || 0)),
    maxUses: Math.max(1, Math.floor(Number(row.max_uses) || 1)),
    usesCount: Math.max(0, Math.floor(Number(row.uses_count) || 0)),
    minOrderTtc: roundCurrency(Math.max(0, Number(row.min_order_ttc) || 0)),
    validFrom: row.valid_from ?? null,
    expiresAt: row.expires_at ?? null,
    isActive: Boolean(row.is_active),
    recipientName: row.recipient_name ?? null,
    notes: row.notes ?? null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function readServerEnv(key: string): string | undefined {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = metaEnv?.[key];
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) return fromMeta.trim();
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = process.env[key];
    if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) return fromProcess.trim();
  }
  return undefined;
}

function readPositiveIntEnv(key: string, fallback: number): number {
  const raw = readServerEnv(key);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
}

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function normalizeBookingItemsFromDb(row: DbBookingRow): BookingItem[] {
  if (Array.isArray(row.booking_items) && row.booking_items.length > 0) {
    return row.booking_items.map((item) => ({
      id: item.id,
      bookingId: item.booking_id,
      label: item.label,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      unitPriceTtc: roundCurrency(Math.max(0, Number(item.unit_price_ttc) || 0)),
      vatRate: normalizeVatRate(item.vat_rate),
      hiboutikProductId: item.hiboutik_product_id ?? null,
    }));
  }

  if (Array.isArray(row.items)) {
    return row.items
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .map((e) => ({
        label: String(e.label ?? e.name ?? 'Prestation Laser Quest').trim() || 'Prestation Laser Quest',
        quantity: Math.max(1, Math.floor(Number(e.quantity) || 1)),
        unitPriceTtc: roundCurrency(Math.max(0, Number(e.unitPriceTtc ?? e.unit_price_ttc ?? 0) || 0)),
        vatRate: normalizeVatRate(e.vatRate ?? e.vat_rate),
        hiboutikProductId:
          typeof (e.hiboutikProductId ?? e.hiboutik_product_id) === 'string' &&
          String(e.hiboutikProductId ?? e.hiboutik_product_id).trim().length > 0
            ? String(e.hiboutikProductId ?? e.hiboutik_product_id).trim()
            : null,
      }));
  }

  return [];
}

function mapDbRowToPublicBooking(row: DbBookingRow, formulaNameOverride?: string): BookingRecord {
  const customerObj = Array.isArray(row.customers) ? row.customers[0] : row.customers;
  const items = normalizeBookingItemsFromDb(row);
  const matchedFormula = DEFAULT_FORMULAS.find((f) => f.id === row.formula_id);
  const startTime =
    normalizeTimeSlot(String(row.start_time || '')) ||
    (typeof row.start_time === 'string' ? row.start_time.slice(0, 5) : '14:00');
  const fullName = (customerObj?.full_name || 'Client').trim() || 'Client';

  return {
    id: row.id,
    bookingRef: row.code,
    formulaId: row.formula_id,
    formulaName: formulaNameOverride || matchedFormula?.name || items[0]?.label || row.formula_id,
    date: row.date,
    timeSlot: startTime,
    durationTotalMinutes: Math.max(1, Number(row.duration_minutes) || 20),
    playersCount: Math.max(1, Number(row.players_count) || 1),
    isExclusive: Boolean(row.is_exclusive),
    ageGroup: ALLOWED_AGE_GROUPS.has(row.age_group) ? row.age_group : 'mixed',
    charterDiscountPercent: Number(row.charter_discount_percent) || 0,
    customer: {
      fullName,
      phone: '',
      email: '',
      customerType: customerObj?.customer_type === 'b2b' ? 'b2b' : 'b2c',
    },
    customerName: fullName,
    customerPhone: '',
    customerEmail: '',
    addons: [],
    items,
    totalAmount: roundCurrency(Number(row.total_amount_ttc) || 0),
    depositAmount: roundCurrency(Number(row.deposit_amount_ttc) || 0),
    paidAmount: roundCurrency(Number(row.paid_amount_ttc) || 0),
    paidAmountTtc: roundCurrency(Number(row.paid_amount_ttc) || 0),
    voucherCode: row.voucher_code ?? null,
    voucherKind: (row.voucher_kind as VoucherKind | null) ?? null,
    voucherVatRegime: (row.voucher_vat_regime as VoucherVatRegime | null) ?? null,
    subtotalAmountTtc:
      row.subtotal_amount_ttc !== undefined && row.subtotal_amount_ttc !== null
        ? roundCurrency(Number(row.subtotal_amount_ttc) || 0)
        : roundCurrency(Number(row.total_amount_ttc) || 0),
    voucherDiscountTtc: roundCurrency(Math.max(0, Number(row.voucher_discount_ttc) || 0)),
    voucherRedeemedAt: row.voucher_redeemed_at ?? null,
    paymentStatus: row.payment_status,
    source: row.source === 'phone' ? 'phone' : 'online',
    expiresAt: row.expires_at ?? null,
    stripeSessionId: null,
    stripePaymentId: '',
    stripeCardBrand: row.source === 'phone' ? 'Sur place' : 'Carte',
    stripeLast4: '---',
    rescheduleCount: Math.max(0, Number(row.reschedule_count ?? 0) || 0),
    originalStartTime:
      typeof row.original_start_time === 'string' && row.original_start_time.length >= 5
        ? normalizeTimeSlot(row.original_start_time)
        : null,
    rescheduledAt: row.rescheduled_at ?? null,
    rescheduleReason: row.reschedule_reason ?? null,
    checkInStatus: row.checked_in ? 'checked_in' : 'pending',
    notes: row.notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}


function getRequiredServiceSupabase(): SupabaseClient | null {
  const supabaseUrl = readServerEnv('PUBLIC_SUPABASE_URL') || readServerEnv('SUPABASE_URL');
  const serviceRoleKey = readServerEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return null;
  return getSupabaseServerClient();
}

function isBasicEmailValid(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeVatRate(rate: unknown): OptionVatRate {
  const num = Number(rate);
  if (num === 5.5) return 5.5;
  if (num === 10) return 10;
  return 20;
}


function buildSanitizedBookingItems(
  body: CreateBookingRequestBody,
  playersCount: number,
  formulaName: string
): BookingItem[] {
  // Prix d'entrée TTC (`unitPriceTtc`), `vatRate` (20/10/5.5) et `hiboutikProductId`.
  // HT = TTC / (1 + TVA/100) — ventilation TVA finale à valider par l'expert-comptable.
  if (Array.isArray(body.items) && body.items.length > 0) {
    const sanitized: BookingItem[] = [];
    for (const raw of body.items) {
      if (!raw || typeof raw !== 'object') continue;
      const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 200) : '';
      const quantity = Math.floor(Number(raw.quantity));
      const unitPriceTtc = roundCurrency(Number(raw.unitPriceTtc));
      if (!label || !Number.isFinite(quantity) || quantity <= 0) continue;
      if (!Number.isFinite(unitPriceTtc) || unitPriceTtc < 0) continue;
      sanitized.push({
        label,
        quantity,
        unitPriceTtc,
        vatRate: normalizeVatRate(raw.vatRate),
        hiboutikProductId:
          typeof raw.hiboutikProductId === 'string' && raw.hiboutikProductId.trim().length > 0
            ? raw.hiboutikProductId.trim()
            : null,
      });
    }
    if (sanitized.length > 0) return sanitized;
  }

  const items: BookingItem[] = [];
  const formula = body.formula;
  if (formula && typeof formula.pricePerPlayer === 'number' && formula.pricePerPlayer >= 0) {
    if (formula.pricingType === 'flat_pack') {
      const included = Math.max(1, Math.floor(Number(formula.includedPlayers ?? formula.minPlayers ?? 1)));
      const extraPlayers = Math.max(0, playersCount - included);
      items.push({
        label: `Forfait ${formulaName} (jusqu'à ${included} j.)`,
        quantity: 1,
        unitPriceTtc: roundCurrency(formula.pricePerPlayer),
        vatRate: 20,
        hiboutikProductId: null,
      });
      if (extraPlayers > 0 && Number(formula.extraPlayerPrice ?? 0) > 0) {
        items.push({
          label: `Joueur supplémentaire — ${formulaName}`,
          quantity: extraPlayers,
          unitPriceTtc: roundCurrency(Number(formula.extraPlayerPrice)),
          vatRate: 20,
          hiboutikProductId: null,
        });
      }
    } else {
      items.push({
        label: formulaName,
        quantity: playersCount,
        unitPriceTtc: roundCurrency(formula.pricePerPlayer),
        vatRate: 20,
        hiboutikProductId: null,
      });
    }
  }

  for (const addon of body.addons || []) {
    if (!addon || typeof addon.name !== 'string') continue;
    const quantity = Math.floor(Number(addon.quantity));
    const unitPriceTtc = roundCurrency(Number(addon.unitPrice));
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPriceTtc) || unitPriceTtc < 0) {
      continue;
    }
    const isDrinkOrFood = /boisson|soda|jus|goûter|gateau|gâteau|bonbon/i.test(addon.name);
    items.push({
      label: addon.name.trim().slice(0, 200),
      quantity,
      unitPriceTtc,
      vatRate: typeof addon.vatRate === 'number' ? normalizeVatRate(addon.vatRate) : isDrinkOrFood ? 10 : 20,
      hiboutikProductId:
        typeof addon.hiboutikProductId === 'string' && addon.hiboutikProductId.trim().length > 0
          ? addon.hiboutikProductId.trim()
          : null,
    });
  }
  return items;
}

async function generateUniqueBookingCode(supabase: SupabaseClient): Promise<string> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const candidate = `LQT-${randomInt(1000, 10000)}`;
    const { data, error } = await supabase
      .from('bookings')
      .select('id')
      .eq('code', candidate)
      .maybeSingle();
    if (!error && !data) return candidate;
  }
  throw new Error('Impossible de générer un code de réservation unique.');
}


async function checkSlotCapacity(
  supabase: SupabaseClient,
  params: {
    date: string;
    startTime: string;
    durationMinutes: number;
    playersCount: number;
    isExclusive: boolean;
    maxCapacity: number;
  }
): Promise<
  | { ok: true }
  | { ok: false; status: number; error: string; remainingCapacity?: number; requestedPlayers?: number }
> {
  const newStartMins = timeSlotToMinutes(params.startTime);
  if (newStartMins === null) return { ok: false, status: 400, error: 'Horaire de début invalide.' };
  const newEndMins = newStartMins + params.durationMinutes;

  const { data: dayBookings, error } = await supabase
    .from('bookings')
    .select('id, start_time, duration_minutes, players_count, is_exclusive, payment_status, expires_at')
    .eq('date', params.date);

  if (error) {
    return { ok: false, status: 500, error: `Erreur Supabase (capacité) : ${error.message}` };
  }

  const nowMs = Date.now();
  let bookedPlayers = 0;
  let exclusiveConflict = false;

  for (const row of (dayBookings || []) as CapacityBookingRow[]) {
    const status = (row.payment_status || '').trim().toLowerCase();
    if (INACTIVE_STATUSES.has(status)) continue;
    if (EXPIRABLE_PENDING_STATUSES.has(status) && row.expires_at) {
      const expMs = new Date(row.expires_at).getTime();
      if (!Number.isNaN(expMs) && expMs < nowMs) continue;
    }
    const otherStart = timeSlotToMinutes(row.start_time);
    if (otherStart === null) continue;
    const otherEnd = otherStart + Math.max(1, Number(row.duration_minutes) || 20);
    if (!(newStartMins < otherEnd && otherStart < newEndMins)) continue;

    if (row.is_exclusive || params.isExclusive) exclusiveConflict = true;
    bookedPlayers += Math.max(0, Number(row.players_count) || 0);
  }

  if (exclusiveConflict) {
    return {
      ok: false,
      status: 409,
      error: "Ce créneau est indisponible en raison d'une privatisation de l'arène.",
      remainingCapacity: 0,
      requestedPlayers: params.playersCount,
    };
  }

  const remainingCapacity = Math.max(0, params.maxCapacity - bookedPlayers);
  if (bookedPlayers + params.playersCount > params.maxCapacity) {
    return {
      ok: false,
      status: 409,
      error:
        remainingCapacity > 0
          ? `Capacité insuffisante sur ce créneau (${remainingCapacity} place${remainingCapacity > 1 ? 's' : ''} restante${remainingCapacity > 1 ? 's' : ''} pour ${params.playersCount} joueur${params.playersCount > 1 ? 's' : ''}).`
          : 'Ce créneau est complet. Veuillez choisir un autre horaire.',
      remainingCapacity,
      requestedPlayers: params.playersCount,
    };
  }

  return { ok: true };
}

/**
 * GET /api/public/booking?code=LQT-XXXX
 */
export const GET: APIRoute = async ({ url }) => {
  try {
    const code = (url.searchParams.get('code') || '').trim().toUpperCase();
    if (!code || !BOOKING_CODE_REGEX.test(code)) {
      return jsonResponse(
        { error: 'Paramètre code manquant ou invalide (format attendu : LQT-XXXX).' },
        400
      );
    }

    const supabase = getRequiredServiceSupabase();
    if (!supabase) {
      return jsonResponse(
        { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
        503
      );
    }

    const { data, error } = await supabase
      .from('bookings')
      .select(
        'id, code, customer_id, date, start_time, duration_minutes, formula_id, players_count, is_exclusive, age_group, source, charter_discount_percent, subtotal_amount_ttc, voucher_code, voucher_kind, voucher_vat_regime, voucher_discount_ttc, voucher_redeemed_at, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, checked_in, expires_at, stripe_session_id, notes, reschedule_count, original_start_time, rescheduled_at, reschedule_reason, items, created_at, updated_at, customers(full_name, customer_type), booking_items(id, booking_id, label, quantity, unit_price_ttc, vat_rate, hiboutik_product_id)'
      )
      .eq('code', code)
      .maybeSingle();

    if (error) return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    if (!data) return jsonResponse({ error: `Réservation ${code} introuvable.` }, 404);

    return jsonResponse({ booking: mapDbRowToPublicBooking(data as DbBookingRow) }, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur inattendue.';
    return jsonResponse({ error: message }, 500);
  }
};


async function upsertCustomerForBooking(
  supabase: SupabaseClient,
  input: {
    fullName: string;
    rawPhone: string;
    phone: string;
    normalizedEmail: string | null;
    customerType: CustomerType;
    companyName: string | null;
    siret: string | null;
    marketingOptIn: boolean;
    marketingOptInAt: string | null;
  }
): Promise<{ customerId?: string; error?: string }> {
  if (input.rawPhone) {
    const { data: existing, error: lookupError } = await supabase
      .from('customers')
      .select('id')
      .eq('phone', input.rawPhone)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lookupError) return { error: `Erreur Supabase (lecture client) : ${lookupError.message}` };

    if (existing?.id) {
      const patch: Record<string, unknown> = {
        full_name: input.fullName,
        customer_type: input.customerType,
        company_name: input.companyName,
        siret: input.siret,
      };
      if (input.normalizedEmail !== null) patch.email = input.normalizedEmail;
      if (input.marketingOptIn) {
        patch.marketing_opt_in = true;
        patch.marketing_opt_in_at = input.marketingOptInAt;
      }

      const { error: updateErr } = await supabase
        .from('customers')
        .update(patch)
        .eq('id', existing.id);
      if (updateErr) return { error: `Erreur Supabase (mise à jour client) : ${updateErr.message}` };
      return { customerId: existing.id };
    }
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('customers')
    .insert({
      customer_type: input.customerType,
      full_name: input.fullName,
      phone: input.phone,
      email: input.normalizedEmail,
      company_name: input.companyName,
      siret: input.siret,
      marketing_opt_in: input.marketingOptIn,
      marketing_opt_in_at: input.marketingOptInAt,
    })
    .select('id')
    .single();

  if (insertErr || !inserted?.id) {
    return { error: `Erreur Supabase (création client) : ${insertErr?.message || 'inconnue'}` };
  }
  return { customerId: inserted.id };
}


async function insertBookingAndItems(
  supabase: SupabaseClient,
  payload: {
    customerId: string;
    date: string;
    startTime: string;
    durationMinutes: number;
    formulaId: string;
    playersCount: number;
    isExclusive: boolean;
    ageGroup: AgeGroup;
    source: BookingSource;
    charterDiscountPercent: number;
    subtotalAmountTtc: number;
    voucherCode: string | null;
    voucherKind: VoucherKind | null;
    voucherVatRegime: VoucherVatRegime | null;
    voucherDiscountTtc: number;
    totalAmountTtc: number;
    depositAmountTtc: number;
    paidAmountTtc: number;
    paymentStatus: PaymentStatus;
    expiresAt: string | null;
    notes: string | null;
    items: BookingItem[];
  }
): Promise<{ booking?: DbBookingRow; items?: DbBookingItemRow[]; error?: string }> {
  const jsonbItems = payload.items.map((item) => ({
    label: item.label,
    quantity: item.quantity,
    unitPriceTtc: item.unitPriceTtc,
    vatRate: item.vatRate,
    hiboutikProductId: item.hiboutikProductId ?? null,
  }));

  let insertedBooking: DbBookingRow | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const uniqueCode = await generateUniqueBookingCode(supabase);
    const { data: bookingRow, error: insertError } = await supabase
      .from('bookings')
      .insert({
        code: uniqueCode,
        customer_id: payload.customerId,
        date: payload.date,
        start_time: `${payload.startTime}:00`,
        duration_minutes: payload.durationMinutes,
        formula_id: payload.formulaId,
        players_count: payload.playersCount,
        is_exclusive: payload.isExclusive,
        age_group: payload.ageGroup,
        source: payload.source,
        charter_discount_percent: payload.charterDiscountPercent,
        subtotal_amount_ttc: payload.subtotalAmountTtc,
        voucher_code: payload.voucherCode,
        voucher_kind: payload.voucherKind,
        voucher_vat_regime: payload.voucherVatRegime,
        voucher_discount_ttc: payload.voucherDiscountTtc,
        total_amount_ttc: payload.totalAmountTtc,
        deposit_amount_ttc: payload.depositAmountTtc,
        paid_amount_ttc: payload.paidAmountTtc,
        payment_status: payload.paymentStatus,
        checked_in: false,
        expires_at: payload.expiresAt,
        notes: payload.notes,
        items: jsonbItems,
      })
      .select(
        'id, code, customer_id, date, start_time, duration_minutes, formula_id, players_count, is_exclusive, age_group, source, charter_discount_percent, subtotal_amount_ttc, voucher_code, voucher_kind, voucher_vat_regime, voucher_discount_ttc, voucher_redeemed_at, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, checked_in, expires_at, stripe_session_id, notes, reschedule_count, original_start_time, rescheduled_at, reschedule_reason, items, created_at, updated_at'
      )
      .single();

    if (!insertError && bookingRow) {
      insertedBooking = bookingRow as DbBookingRow;
      break;
    }
    if (insertError?.code === '23505') continue;
    return {
      error: `Erreur Supabase (création réservation) : ${insertError?.message || 'inconnue'}`,
    };
  }

  if (!insertedBooking) {
    return { error: 'Impossible de générer un code de réservation unique.' };
  }

  let insertedItems: DbBookingItemRow[] = [];
  if (payload.items.length > 0) {
    const { data: itemsData, error: itemsError } = await supabase
      .from('booking_items')
      .insert(
        payload.items.map((item) => ({
          booking_id: insertedBooking!.id,
          label: item.label,
          quantity: item.quantity,
          unit_price_ttc: item.unitPriceTtc,
          vat_rate: item.vatRate,
          hiboutik_product_id: item.hiboutikProductId ?? null,
        }))
      )
      .select('id, booking_id, label, quantity, unit_price_ttc, vat_rate, hiboutik_product_id');

    if (itemsError) {
      console.error('[api/public/booking] Erreur insertion booking_items:', itemsError.message);
    } else if (Array.isArray(itemsData)) {
      insertedItems = itemsData as DbBookingItemRow[];
    }
  }

  return { booking: insertedBooking, items: insertedItems };
}


function resolvePaymentPolicy(
  body: CreateBookingRequestBody,
  isAdmin: boolean,
  totalAmountTtc: number,
  depositAmountTtc: number
): {
  source: BookingSource;
  paymentStatus: PaymentStatus;
  paidAmountTtc: number;
  expiresAt: string | null;
} {
  if (!isAdmin) {
    // Anti-fraude client public : statut initial non payé forcé, paid_amount_ttc = 0, source web
    return {
      source: 'online',
      paymentStatus: 'pending_payment',
      paidAmountTtc: 0,
      expiresAt: new Date(Date.now() + PUBLIC_HOLD_MINUTES * 60 * 1000).toISOString(),
    };
  }

  // Requête admin authentifiée : autorise la création téléphone ('phone' / 'pending_link')
  const source: BookingSource = body.source === 'online' ? 'online' : 'phone';
  const reqStatus = body.paymentStatus as PaymentStatus | undefined;
  const paymentStatus: PaymentStatus =
    reqStatus && ALLOWED_PAYMENT_STATUSES.has(reqStatus)
      ? reqStatus
      : source === 'phone'
      ? 'pending_link'
      : 'pending_payment';

  const reqPaid = Number(body.paidAmountTtc ?? body.paidAmount);
  let paidAmountTtc = 0;
  if (paymentStatus === 'paid') {
    paidAmountTtc = totalAmountTtc;
  } else if (paymentStatus === 'deposit_paid') {
    paidAmountTtc =
      Number.isFinite(reqPaid) && reqPaid > 0
        ? roundCurrency(Math.min(totalAmountTtc, reqPaid))
        : depositAmountTtc;
  }

  const expiresAt =
    paymentStatus === 'pending_payment'
      ? body.expiresAt || new Date(Date.now() + PUBLIC_HOLD_MINUTES * 60 * 1000).toISOString()
      : null;

  return { source, paymentStatus, paidAmountTtc, expiresAt };
}

interface ValidatedCreateInput {
  date: string;
  startTime: string;
  durationMinutes: number;
  formulaId: string;
  formulaName: string;
  playersCount: number;
  isExclusive: boolean;
  ageGroup: AgeGroup;
  fullName: string;
  rawPhone: string;
  phone: string;
  normalizedEmail: string | null;
  customerType: CustomerType;
  companyName: string | null;
  siret: string | null;
  marketingOptIn: boolean;
  marketingOptInAt: string | null;
  notes: string | null;
  items: BookingItem[];
  charterDiscountPercent: number;
  subtotalAmountTtc: number;
  voucherCode: string | null;
  totalAmountTtc: number;
  depositAmountTtc: number;
  paidAmountTtc: number;
  source: BookingSource;
  paymentStatus: PaymentStatus;
  expiresAt: string | null;
  maxArenaCapacity: number;
  allowOverbook: boolean;
}


function validateCreatePayload(
  body: CreateBookingRequestBody,
  isAdmin: boolean
): { data?: ValidatedCreateInput; error?: string } {
  const date = typeof body.date === 'string' ? body.date.trim() : '';
  const rawTime =
    typeof body.timeSlot === 'string'
      ? body.timeSlot
      : typeof body.startTime === 'string'
      ? body.startTime
      : '';
  const startTime = normalizeTimeSlot(rawTime);

  if (!isValidDateString(date)) return { error: 'Date de séance invalide (attendu : AAAA-MM-JJ).' };
  if (!startTime) return { error: 'Horaire de séance invalide (attendu : HH:mm).' };

  const maxArenaCapacity = readPositiveIntEnv('ARENA_MAX_CAPACITY', DEFAULT_ARENA_MAX_CAPACITY);
  const playersCount = Math.floor(Number(body.playersCount));
  if (!Number.isFinite(playersCount) || playersCount < 1 || playersCount > maxArenaCapacity) {
    return { error: `Le nombre de joueurs doit être compris entre 1 et ${maxArenaCapacity}.` };
  }

  const formulaId = (body.formulaId || body.formula?.id || '').trim();
  if (!formulaId) return { error: 'Identifiant de formule requis.' };

  const matchedFormula = DEFAULT_FORMULAS.find((f) => f.id === formulaId);
  const formulaName = (
    body.formulaName ||
    body.formula?.name ||
    matchedFormula?.name ||
    formulaId
  ).trim();

  const durationRaw = Number(
    body.durationMinutes ??
      body.durationTotalMinutes ??
      (body.formula?.gamesCount ? Number(body.formula.gamesCount) * 20 : 20)
  );
  const durationMinutes =
    Number.isFinite(durationRaw) && durationRaw > 0 ? Math.floor(durationRaw) : 20;

  const rawCustomer = body.customer || {};
  const fullName = typeof rawCustomer.fullName === 'string' ? rawCustomer.fullName.trim() : '';
  const rawPhone = typeof rawCustomer.phone === 'string' ? rawCustomer.phone.trim() : '';
  const rawEmail = typeof rawCustomer.email === 'string' ? rawCustomer.email.trim() : '';
  const normalizedEmail = rawEmail.length > 0 ? rawEmail.toLowerCase() : null;

  if (!fullName) return { error: 'Le nom complet du client est requis.' };
  if (!isAdmin && !rawPhone) return { error: 'Le numéro de téléphone du client est requis.' };
  if (normalizedEmail && !isBasicEmailValid(normalizedEmail)) {
    return { error: 'Adresse email client invalide.' };
  }

  const items = buildSanitizedBookingItems(body, playersCount, formulaName);
  const charterRaw = Number(body.charterDiscountPercent ?? 0);
  const charterDiscountPercent =
    Number.isFinite(charterRaw) && charterRaw >= 0 && charterRaw <= 100
      ? roundCurrency(charterRaw)
      : 0;

  const grossTotalTtc = roundCurrency(
    items.reduce((sum, item) => sum + item.quantity * item.unitPriceTtc, 0)
  );
  const subtotalAmountTtc =
    items.length > 0
      ? roundCurrency(grossTotalTtc * (1 - charterDiscountPercent / 100))
      : roundCurrency(Math.max(0, Number(body.totalAmountTtc ?? body.totalAmount ?? 0) || 0));
  const totalAmountTtc = subtotalAmountTtc;

  const normalizedVoucherCode =
    typeof body.voucherCode === 'string' && body.voucherCode.trim().length > 0
      ? normalizeVoucherCode(body.voucherCode)
      : null;

  const reqDeposit = Number(body.depositAmountTtc ?? body.depositAmount ?? 0);
  const depositAmountTtc =
    Number.isFinite(reqDeposit) && reqDeposit > 0
      ? roundCurrency(Math.min(totalAmountTtc, reqDeposit))
      : 0;

  const payment = resolvePaymentPolicy(body, isAdmin, totalAmountTtc, depositAmountTtc);
  const marketingOptIn = Boolean(rawCustomer.marketingOptIn);

  return {
    data: {
      date,
      startTime,
      durationMinutes,
      formulaId,
      formulaName,
      playersCount,
      isExclusive: Boolean(body.isExclusive),
      ageGroup: ALLOWED_AGE_GROUPS.has(body.ageGroup as AgeGroup)
        ? (body.ageGroup as AgeGroup)
        : 'mixed',
      fullName,
      rawPhone,
      phone: rawPhone || 'Non renseigné',
      normalizedEmail,
      customerType: rawCustomer.customerType === 'b2b' ? 'b2b' : 'b2c',
      companyName:
        typeof rawCustomer.companyName === 'string' && rawCustomer.companyName.trim().length > 0
          ? rawCustomer.companyName.trim()
          : null,
      siret:
        typeof rawCustomer.siret === 'string' && rawCustomer.siret.trim().length > 0
          ? rawCustomer.siret.trim()
          : null,
      marketingOptIn,
      marketingOptInAt: marketingOptIn
        ? rawCustomer.marketingOptInAt || new Date().toISOString()
        : null,
      notes:
        typeof body.notes === 'string' && body.notes.trim().length > 0
          ? body.notes.trim().slice(0, 1000)
          : typeof rawCustomer.notes === 'string' && rawCustomer.notes.trim().length > 0
          ? rawCustomer.notes.trim().slice(0, 1000)
          : null,
      items,
      charterDiscountPercent,
      subtotalAmountTtc,
      voucherCode: normalizedVoucherCode,
      totalAmountTtc,
      depositAmountTtc,
      ...payment,
      maxArenaCapacity,
      allowOverbook: Boolean(isAdmin && body.allowOverbook),
    },
  };
}


/**
 * POST /api/public/booking
 */
export const POST: APIRoute = async ({ request }) => {
  try {
    const supabase = getRequiredServiceSupabase();
    if (!supabase) {
      return jsonResponse(
        { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
        503
      );
    }

    let body: CreateBookingRequestBody;
    try {
      body = (await request.json()) as CreateBookingRequestBody;
    } catch {
      return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
    }

    const authResult = await verifyAdminRequest(request);
    const isAdmin = authResult.authenticated && authResult.isAdmin;

    const validated = validateCreatePayload(body, isAdmin);
    if (!validated.data) {
      return jsonResponse({ error: validated.error || 'Données de réservation invalides.' }, 400);
    }
    const input = validated.data;

    // Recalcul serveur anti-fraude si un code bon/promo est fourni
    const subtotalAmountTtc = input.subtotalAmountTtc;
    let voucherCode: string | null = null;
    let voucherKind: VoucherKind | null = null;
    let voucherVatRegime: VoucherVatRegime | null = null;
    let voucherDiscountTtc = 0;
    let finalTotalTtc = subtotalAmountTtc;
    let depositAmountTtc = input.depositAmountTtc;
    let paidAmountTtc = input.paidAmountTtc;
    let paymentStatus: PaymentStatus = input.paymentStatus;
    let expiresAt: string | null = input.expiresAt;
    let fullyCoveredByVoucher = false;

    if (input.voucherCode) {
      const { data: voucherRow, error: voucherLookupError } = await supabase
        .from('vouchers')
        .select(
          'id, code, type, customer_id, label, voucher_kind, vat_regime, discount_type, discount_value, initial_amount_ttc, remaining_amount_ttc, max_uses, uses_count, min_order_ttc, valid_from, expires_at, is_active, recipient_name, notes, status, created_at, updated_at'
        )
        .eq('code', input.voucherCode)
        .maybeSingle();

      if (voucherLookupError) {
        return jsonResponse(
          { error: `Erreur Supabase (vérification bon) : ${voucherLookupError.message}` },
          500
        );
      }
      if (!voucherRow) {
        return jsonResponse({ error: 'Code bon ou promo introuvable.' }, 400);
      }

      const voucher = mapDbRowToVoucherRecord(voucherRow as DbVoucherRow);
      const evaluation = evaluateVoucherApplication(voucher, subtotalAmountTtc);
      if (!evaluation.valid) {
        return jsonResponse({ error: evaluation.message }, 400);
      }

      voucherCode = evaluation.code;
      voucherKind = voucher.voucherKind;
      voucherVatRegime = voucher.vatRegime;
      voucherDiscountTtc = evaluation.appliedAmountTtc;
      finalTotalTtc = evaluation.finalTotalTtc;
      depositAmountTtc = roundCurrency(Math.min(finalTotalTtc, depositAmountTtc));
      if (paidAmountTtc > finalTotalTtc) {
        paidAmountTtc = finalTotalTtc;
      }

      // Cas particulier 100 % couvert par le bon : confirmation immédiate sans redirection Stripe
      if (finalTotalTtc === 0) {
        fullyCoveredByVoucher = true;
        paymentStatus = 'paid';
        paidAmountTtc = 0;
        depositAmountTtc = 0;
        expiresAt = null;
      }
    }

    // Vérification de la capacité restante avant insertion (HTTP 409 si complet)
    if (!input.allowOverbook) {
      const capacityCheck = await checkSlotCapacity(supabase, {
        date: input.date,
        startTime: input.startTime,
        durationMinutes: input.durationMinutes,
        playersCount: input.playersCount,
        isExclusive: input.isExclusive,
        maxCapacity: input.maxArenaCapacity,
      });
      if (!capacityCheck.ok) {
        return jsonResponse(
          {
            error: capacityCheck.error,
            ...(capacityCheck.remainingCapacity !== undefined
              ? { remainingCapacity: capacityCheck.remainingCapacity }
              : {}),
            ...(capacityCheck.requestedPlayers !== undefined
              ? { requestedPlayers: capacityCheck.requestedPlayers }
              : {}),
          },
          capacityCheck.status
        );
      }
    }

    // Création / mise à jour client dans public.customers
    const customerResult = await upsertCustomerForBooking(supabase, {
      fullName: input.fullName,
      rawPhone: input.rawPhone,
      phone: input.phone,
      normalizedEmail: input.normalizedEmail,
      customerType: input.customerType,
      companyName: input.companyName,
      siret: input.siret,
      marketingOptIn: input.marketingOptIn,
      marketingOptInAt: input.marketingOptInAt,
    });
    if (!customerResult.customerId) {
      return jsonResponse({ error: customerResult.error || 'Erreur client Supabase.' }, 500);
    }

    // Insertion bookings (code unique LQT-XXXX) + booking_items (multi-TVA Hiboutik NF525)
    const insertResult = await insertBookingAndItems(supabase, {
      customerId: customerResult.customerId,
      date: input.date,
      startTime: input.startTime,
      durationMinutes: input.durationMinutes,
      formulaId: input.formulaId,
      playersCount: input.playersCount,
      isExclusive: input.isExclusive,
      ageGroup: input.ageGroup,
      source: input.source,
      charterDiscountPercent: input.charterDiscountPercent,
      subtotalAmountTtc,
      voucherCode,
      voucherKind,
      voucherVatRegime,
      voucherDiscountTtc,
      totalAmountTtc: finalTotalTtc,
      depositAmountTtc,
      paidAmountTtc,
      paymentStatus,
      expiresAt,
      notes: input.notes,
      items: input.items,
    });
    if (!insertResult.booking) {
      return jsonResponse({ error: insertResult.error || 'Erreur création réservation.' }, 500);
    }

    // Si 100 % couvert par le bon, consommer immédiatement le bon de façon idempotente
    let savedBookingRow = insertResult.booking;
    if (fullyCoveredByVoucher) {
      const redemption = await redeemVoucherForBooking(supabase, savedBookingRow.id);
      if (!redemption.redeemed && !redemption.alreadyRedeemed) {
        await supabase
          .from('bookings')
          .update({ payment_status: 'cancelled' })
          .eq('id', savedBookingRow.id);
        return jsonResponse(
          { error: redemption.error || 'Impossible de consommer ce bon pour cette réservation.' },
          409
        );
      }
      if (redemption.redeemedAt) {
        savedBookingRow = { ...savedBookingRow, voucher_redeemed_at: redemption.redeemedAt };
      }
    }

    const mappedBooking = mapDbRowToPublicBooking(
      {
        ...savedBookingRow,
        customers: { full_name: input.fullName, customer_type: input.customerType },
        booking_items: insertResult.items || [],
      },
      input.formulaName
    );

    if (isAdmin) {
      mappedBooking.customerId = customerResult.customerId;
      mappedBooking.customerPhone = input.phone;
      mappedBooking.customerEmail = input.normalizedEmail || '';
      mappedBooking.customer = {
        ...mappedBooking.customer,
        phone: input.phone,
        email: input.normalizedEmail || '',
        companyName: input.companyName,
        siret: input.siret,
        marketingOptIn: input.marketingOptIn,
        marketingOptInAt: input.marketingOptInAt,
        notes: input.notes || undefined,
      };
    }

    return jsonResponse(
      {
        code: savedBookingRow.code,
        bookingCode: savedBookingRow.code,
        booking: mappedBooking,
        fullyCoveredByVoucher,
      },
      201
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur inattendue.';
    return jsonResponse({ error: message }, 500);
  }
};

