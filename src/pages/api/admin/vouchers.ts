import { randomInt } from 'node:crypto';
import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../lib/supabase';
import { unauthorizedAdminResponse, verifyAdminRequest } from '../../../services/adminAuth';
import { roundCurrency } from '../../../services/vat';
import {
  isBalanceTrackedVoucher,
  normalizeVoucherCode,
  resolveDefaultDiscountType,
} from '../../../services/vouchers';
import type {
  VoucherDiscountType,
  VoucherKind,
  VoucherRecord,
  VoucherStatus,
  VoucherType,
  VoucherVatRegime,
} from '../../../types';

export const prerender = false;

/**
 * Endpoint administrateur sécurisé /api/admin/vouchers (GET, POST, PATCH)
 * - Protégé impérativement par verifyAdminRequest (HTTP 401/403).
 * - Utilise SUPABASE_SERVICE_ROLE_KEY côté serveur (HTTP 503 si absent).
 * - Montants TTC ; rappel fiscal France : HT = TTC / (1 + TVA/100) ; distinguer BUU, BUM et remise commerciale.
 */

const ALLOWED_VOUCHER_KINDS = new Set<VoucherKind>([
  'gift_voucher',
  'promo_fixed',
  'promo_percent',
  'ce_voucher',
]);
const ALLOWED_VAT_REGIMES = new Set<VoucherVatRegime>(['bum', 'buu', 'commercial_discount']);
const ALLOWED_DISCOUNT_TYPES = new Set<VoucherDiscountType>(['fixed_ttc', 'percent']);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_CODE_GENERATION_ATTEMPTS = 25;
const MAX_FIXED_AMOUNT_TTC = 10000;

const ADMIN_VOUCHER_SELECT =
  'id, code, type, customer_id, label, voucher_kind, vat_regime, discount_type, discount_value, initial_amount_ttc, remaining_amount_ttc, max_uses, uses_count, min_order_ttc, valid_from, expires_at, is_active, recipient_name, notes, status, created_at, updated_at';

interface DbVoucherRow {
  id: string;
  code: string;
  type: VoucherType | null;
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
  updated_at: string | null;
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

function getRequiredServiceSupabase(): SupabaseClient | null {
  const supabaseUrl = readServerEnv('PUBLIC_SUPABASE_URL') || readServerEnv('SUPABASE_URL');
  const serviceRoleKey = readServerEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return null;
  return getSupabaseServerClient();
}

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function mapDbRowToVoucherRecord(row: DbVoucherRow): VoucherRecord {
  return {
    id: row.id,
    code: row.code,
    type: row.type ?? undefined,
    customerId: row.customer_id ?? null,
    label: row.label ?? null,
    voucherKind: row.voucher_kind,
    vatRegime: row.vat_regime,
    discountType: row.discount_type,
    discountValue: roundCurrency(Number(row.discount_value) || 0),
    initialAmountTtc: roundCurrency(Number(row.initial_amount_ttc) || 0),
    remainingAmountTtc: roundCurrency(Number(row.remaining_amount_ttc) || 0),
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
    updatedAt: row.updated_at ?? undefined,
  };
}

function mapVoucherKindToLegacyType(voucherKind: VoucherKind): VoucherType {
  return voucherKind === 'gift_voucher' || voucherKind === 'ce_voucher' ? 'gift_card' : 'promo_code';
}

function parseOptionalIsoDate(
  value: unknown,
  fieldName: string
): { iso: string | null; error?: string } {
  if (value === undefined || value === null || value === '') return { iso: null };
  if (typeof value !== 'string') {
    return { iso: null, error: `Le champ ${fieldName} doit être une date ISO valide ou null.` };
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    return { iso: null, error: `Date ${fieldName} invalide (format ISO attendu).` };
  }
  return { iso: parsed.toISOString() };
}

function parseOptionalText(
  value: unknown,
  fieldName: string,
  maxLength: number
): { text: string | null; error?: string } {
  if (value === undefined || value === null) return { text: null };
  if (typeof value !== 'string') {
    return { text: null, error: `Le champ ${fieldName} doit être une chaîne de caractères ou null.` };
  }
  const trimmed = value.trim();
  return { text: trimmed.length > 0 ? trimmed.slice(0, maxLength) : null };
}

async function generateUniqueVoucherCode(supabase: SupabaseClient): Promise<string> {
  for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) suffix += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
    const candidate = `LQT-BON-${suffix}`;
    const { data, error } = await supabase
      .from('vouchers')
      .select('id')
      .eq('code', candidate)
      .maybeSingle();
    if (!error && !data) return candidate;
  }
  throw new Error('Impossible de générer un code bon unique.');
}

interface SanitizedCreateVoucher {
  code: string | null;
  type: VoucherType;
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
  customer_id: string | null;
  status: VoucherStatus;
}

function validateCreateMeta(raw: Record<string, unknown>): {
  code: string | null;
  label: string | null;
  recipientName: string | null;
  notes: string | null;
  customerId: string | null;
  validFrom: string | null;
  expiresAt: string | null;
  isActive: boolean;
  error?: string;
} {
  const validFromRes = parseOptionalIsoDate(raw.validFrom ?? raw.valid_from, 'validFrom');
  if (validFromRes.error) return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: validFromRes.error };

  const expiresAtRes = parseOptionalIsoDate(raw.expiresAt ?? raw.expires_at, 'expiresAt');
  if (expiresAtRes.error) return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: expiresAtRes.error };

  if (
    validFromRes.iso &&
    expiresAtRes.iso &&
    new Date(expiresAtRes.iso).getTime() <= new Date(validFromRes.iso).getTime()
  ) {
    return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: 'La date expiresAt doit être postérieure à validFrom.' };
  }

  const labelRes = parseOptionalText(raw.label, 'label', 150);
  if (labelRes.error) return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: labelRes.error };

  const recipientRes = parseOptionalText(raw.recipientName ?? raw.recipient_name, 'recipientName', 150);
  if (recipientRes.error) return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: recipientRes.error };

  const notesRes = parseOptionalText(raw.notes, 'notes', 1000);
  if (notesRes.error) return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: notesRes.error };

  const rawCustomerId = raw.customerId ?? raw.customer_id;
  let customerId: string | null = null;
  if (rawCustomerId !== undefined && rawCustomerId !== null && rawCustomerId !== '') {
    if (
      typeof rawCustomerId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCustomerId.trim())
    ) {
      return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: 'Le champ customerId doit être un UUID valide.' };
    }
    customerId = rawCustomerId.trim();
  }

  let normalizedCode: string | null = null;
  if (raw.code !== undefined && raw.code !== null && String(raw.code).trim() !== '') {
    if (typeof raw.code !== 'string') {
      return { code: null, label: null, recipientName: null, notes: null, customerId: null, validFrom: null, expiresAt: null, isActive: true, error: 'Le champ code doit être une chaîne.' };
    }
    normalizedCode = normalizeVoucherCode(raw.code);
    if (!/^[A-Z0-9_-]{3,40}$/.test(normalizedCode)) {
      return {
        code: null,
        label: null,
        recipientName: null,
        notes: null,
        customerId: null,
        validFrom: null,
        expiresAt: null,
        isActive: true,
        error: 'Le code doit contenir 3 à 40 caractères alphanumériques majuscules (tirets/underscores autorisés).',
      };
    }
  }

  const rawIsActive = raw.isActive ?? raw.is_active;
  return {
    code: normalizedCode,
    label: labelRes.text,
    recipientName: recipientRes.text,
    notes: notesRes.text,
    customerId,
    validFrom: validFromRes.iso,
    expiresAt: expiresAtRes.iso,
    isActive: rawIsActive === undefined ? true : Boolean(rawIsActive),
  };
}

function validateCreatePayload(raw: Record<string, unknown>): {
  data?: SanitizedCreateVoucher;
  error?: string;
} {
  const rawKind = String(raw.voucherKind ?? raw.voucher_kind ?? '').trim() as VoucherKind;
  if (!ALLOWED_VOUCHER_KINDS.has(rawKind)) {
    return {
      error:
        "Le champ voucherKind est requis ('gift_voucher', 'promo_fixed', 'promo_percent' ou 'ce_voucher').",
    };
  }

  const rawDiscountType = raw.discountType ?? raw.discount_type;
  const discountType: VoucherDiscountType =
    rawDiscountType !== undefined && rawDiscountType !== null && String(rawDiscountType).trim() !== ''
      ? (String(rawDiscountType).trim() as VoucherDiscountType)
      : resolveDefaultDiscountType(rawKind);
  if (!ALLOWED_DISCOUNT_TYPES.has(discountType)) {
    return { error: "Le champ discountType doit valoir 'fixed_ttc' ou 'percent'." };
  }
  if (rawKind === 'promo_percent' && discountType !== 'percent') {
    return { error: "Un bon de type 'promo_percent' doit utiliser discountType = 'percent'." };
  }
  if (rawKind !== 'promo_percent' && discountType !== 'fixed_ttc') {
    return { error: `Un bon de type '${rawKind}' doit utiliser discountType = 'fixed_ttc'.` };
  }

  const rawVatRegime = raw.vatRegime ?? raw.vat_regime;
  const vatRegime: VoucherVatRegime =
    rawVatRegime !== undefined && rawVatRegime !== null && String(rawVatRegime).trim() !== ''
      ? (String(rawVatRegime).trim() as VoucherVatRegime)
      : 'commercial_discount';
  if (!ALLOWED_VAT_REGIMES.has(vatRegime)) {
    return { error: "Le champ vatRegime doit valoir 'bum', 'buu' ou 'commercial_discount'." };
  }

  let discountValue = 0;
  let initialAmountTtc = 0;
  let remainingAmountTtc = 0;
  if (discountType === 'percent') {
    const pct = Number(raw.discountValue ?? raw.discount_value);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      return { error: 'Le pourcentage de remise doit être compris entre 0,01 % et 100 %.' };
    }
    discountValue = roundCurrency(pct);
  } else {
    const rawAmount = Number(
      raw.initialAmountTtc ?? raw.initial_amount_ttc ?? raw.discountValue ?? raw.discount_value
    );
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_FIXED_AMOUNT_TTC) {
      return {
        error: `Le montant TTC doit être strictement supérieur à 0 € et <= ${MAX_FIXED_AMOUNT_TTC} €.`,
      };
    }
    const rounded = roundCurrency(rawAmount);
    discountValue = rounded;
    initialAmountTtc = rounded;
    remainingAmountTtc = rounded;
  }

  const rawMaxUses = raw.maxUses ?? raw.max_uses;
  const maxUses =
    rawMaxUses !== undefined && rawMaxUses !== null && rawMaxUses !== ''
      ? Math.floor(Number(rawMaxUses))
      : 1;
  if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 100000) {
    return { error: 'Le champ maxUses doit être un entier compris entre 1 et 100 000.' };
  }

  const minOrderTtc = Number(raw.minOrderTtc ?? raw.min_order_ttc ?? 0);
  if (!Number.isFinite(minOrderTtc) || minOrderTtc < 0 || minOrderTtc > MAX_FIXED_AMOUNT_TTC) {
    return { error: 'Le montant minimum minOrderTtc doit être un nombre TTC positif ou nul.' };
  }

  const meta = validateCreateMeta(raw);
  if (meta.error) return { error: meta.error };

  const balanceTracked = isBalanceTrackedVoucher({ voucherKind: rawKind, discountType });
  return {
    data: {
      code: meta.code,
      type: mapVoucherKindToLegacyType(rawKind),
      label: meta.label,
      voucher_kind: rawKind,
      vat_regime: vatRegime,
      discount_type: discountType,
      discount_value: discountValue,
      initial_amount_ttc: balanceTracked || discountType === 'fixed_ttc' ? initialAmountTtc : 0,
      remaining_amount_ttc: balanceTracked || discountType === 'fixed_ttc' ? remainingAmountTtc : 0,
      max_uses: maxUses,
      uses_count: 0,
      min_order_ttc: roundCurrency(minOrderTtc),
      valid_from: meta.validFrom,
      expires_at: meta.expiresAt,
      is_active: meta.isActive,
      recipient_name: meta.recipientName,
      notes: meta.notes,
      customer_id: meta.customerId,
      status: meta.isActive ? 'active' : 'expired',
    },
  };
}

function sanitizeAdminVoucherPatch(rawPatch: Record<string, unknown>): {
  patch?: Record<string, unknown>;
  error?: string;
} {
  const sanitized: Record<string, unknown> = {};

  if (
    Object.prototype.hasOwnProperty.call(rawPatch, 'is_active') ||
    Object.prototype.hasOwnProperty.call(rawPatch, 'isActive')
  ) {
    const val = Object.prototype.hasOwnProperty.call(rawPatch, 'is_active')
      ? rawPatch.is_active
      : rawPatch.isActive;
    if (typeof val !== 'boolean') return { error: 'Le champ is_active doit être un booléen.' };
    sanitized.is_active = val;
  }

  if (
    Object.prototype.hasOwnProperty.call(rawPatch, 'expires_at') ||
    Object.prototype.hasOwnProperty.call(rawPatch, 'expiresAt')
  ) {
    const val = Object.prototype.hasOwnProperty.call(rawPatch, 'expires_at')
      ? rawPatch.expires_at
      : rawPatch.expiresAt;
    const parsed = parseOptionalIsoDate(val, 'expires_at');
    if (parsed.error) return { error: parsed.error };
    sanitized.expires_at = parsed.iso;
  }

  if (
    Object.prototype.hasOwnProperty.call(rawPatch, 'max_uses') ||
    Object.prototype.hasOwnProperty.call(rawPatch, 'maxUses')
  ) {
    const val = Object.prototype.hasOwnProperty.call(rawPatch, 'max_uses')
      ? rawPatch.max_uses
      : rawPatch.maxUses;
    const maxUses = Math.floor(Number(val));
    if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 100000) {
      return { error: 'Le champ max_uses doit être un entier compris entre 1 et 100 000.' };
    }
    sanitized.max_uses = maxUses;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'notes')) {
    const parsed = parseOptionalText(rawPatch.notes, 'notes', 1000);
    if (parsed.error) return { error: parsed.error };
    sanitized.notes = parsed.text;
  }

  if (Object.keys(sanitized).length === 0) {
    return {
      error:
        'Aucun champ modifiable autorisé fourni (champs autorisés : is_active, expires_at, max_uses, notes).',
    };
  }
  return { patch: sanitized };
}

/** GET /api/admin/vouchers — Liste les bons triés par date de création décroissante. */
export const GET: APIRoute = async ({ request }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) return unauthorizedAdminResponse(auth);

  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  try {
    const { data, error } = await supabase
      .from('vouchers')
      .select(ADMIN_VOUCHER_SELECT)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    return jsonResponse(
      { vouchers: ((data || []) as DbVoucherRow[]).map(mapDbRowToVoucherRecord) },
      200
    );
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};


/** POST /api/admin/vouchers — Crée un bon (code normalisé ou auto-généré LQT-BON-XXXX). */
export const POST: APIRoute = async ({ request }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) return unauthorizedAdminResponse(auth);

  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
  }

  const validated = validateCreatePayload(body);
  if (!validated.data) {
    return jsonResponse({ error: validated.error || 'Données du bon invalides.' }, 400);
  }

  try {
    const finalCode = validated.data.code || (await generateUniqueVoucherCode(supabase));

    if (validated.data.code) {
      const { data: existing, error: lookupError } = await supabase
        .from('vouchers')
        .select('id')
        .eq('code', finalCode)
        .maybeSingle();
      if (lookupError) return jsonResponse({ error: `Erreur Supabase : ${lookupError.message}` }, 500);
      if (existing) {
        return jsonResponse({ error: `Un bon avec le code ${finalCode} existe déjà.` }, 409);
      }
    }

    const { data, error } = await supabase
      .from('vouchers')
      .insert({ ...validated.data, code: finalCode })
      .select(ADMIN_VOUCHER_SELECT)
      .single();

    if (error) {
      if (error.code === '23505') {
        return jsonResponse({ error: `Un bon avec le code ${finalCode} existe déjà.` }, 409);
      }
      return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    }

    return jsonResponse({ voucher: mapDbRowToVoucherRecord(data as DbVoucherRow) }, 201);
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};

/** PATCH /api/admin/vouchers — Met à jour un bon (whitelist : is_active, expires_at, max_uses, notes). */
export const PATCH: APIRoute = async ({ request }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) return unauthorizedAdminResponse(auth);

  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
  }

  const rawId = typeof body.id === 'string' ? body.id.trim() : '';
  const rawCode = typeof body.code === 'string' ? normalizeVoucherCode(body.code) : '';
  if (!rawId && !rawCode) {
    return jsonResponse({ error: 'Le champ id ou code est requis pour identifier le bon.' }, 400);
  }

  const rawPatchSource =
    body.patch && typeof body.patch === 'object' && !Array.isArray(body.patch)
      ? (body.patch as Record<string, unknown>)
      : body;
  const sanitizedResult = sanitizeAdminVoucherPatch(rawPatchSource);
  if (!sanitizedResult.patch) {
    return jsonResponse({ error: sanitizedResult.error || 'Patch invalide.' }, 400);
  }

  try {
    let query = supabase.from('vouchers').update(sanitizedResult.patch);
    query = rawId ? query.eq('id', rawId) : query.eq('code', rawCode);
    const { data, error } = await query.select(ADMIN_VOUCHER_SELECT).maybeSingle();

    if (error) return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    if (!data) return jsonResponse({ error: 'Bon introuvable.' }, 404);
    return jsonResponse({ voucher: mapDbRowToVoucherRecord(data as DbVoucherRow) }, 200);
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};
