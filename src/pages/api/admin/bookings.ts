import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../lib/supabase';
import { unauthorizedAdminResponse, verifyAdminRequest } from '../../../services/adminAuth';
import { isValidDateString, normalizeTimeSlot } from '../../../services/reschedulePolicy';
import { roundCurrency } from '../../../services/vat';
import type { PaymentStatus } from '../../../types';

export const prerender = false;

/**
 * Endpoint administrateur sécurisé /api/admin/bookings (GET & PATCH)
 * - Protégé par verifyAdminRequest (HTTP 401/403 si non administrateur).
 * - Utilise SUPABASE_SERVICE_ROLE_KEY côté serveur (HTTP 503 si absent).
 * - paid_amount_ttc représente l'acompte encaissé ou le règlement intégral TTC.
 */

const ALLOWED_PAYMENT_STATUSES = new Set<PaymentStatus>([
  'unpaid',
  'pending_payment',
  'pending_link',
  'deposit_paid',
  'paid',
  'cancelled',
]);

const ADMIN_BOOKING_SELECT =
  'id, code, customer_id, date, start_time, duration_minutes, formula_id, players_count, is_exclusive, age_group, source, charter_discount_percent, subtotal_amount_ttc, voucher_code, voucher_kind, voucher_vat_regime, voucher_discount_ttc, voucher_redeemed_at, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, checked_in, expires_at, stripe_session_id, stripe_payment_intent_id, hiboutik_sale_id, hiboutik_sync_status, hiboutik_synced_at, hiboutik_last_error, notes, reschedule_count, original_start_time, rescheduled_at, reschedule_reason, items, created_at, updated_at, customers(*), booking_items(*)';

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
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizeAdminPatch(rawPatch: Record<string, unknown>): {
  patch?: Record<string, unknown>;
  error?: string;
} {
  const sanitized: Record<string, unknown> = {};

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'checked_in')) {
    if (typeof rawPatch.checked_in !== 'boolean') {
      return { error: 'Le champ checked_in doit être un booléen.' };
    }
    sanitized.checked_in = rawPatch.checked_in;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'payment_status')) {
    const status = String(rawPatch.payment_status || '').trim() as PaymentStatus;
    if (!ALLOWED_PAYMENT_STATUSES.has(status)) {
      return { error: 'Statut de paiement invalide.' };
    }
    sanitized.payment_status = status;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'paid_amount_ttc')) {
    const amount = Number(rawPatch.paid_amount_ttc);
    if (!Number.isFinite(amount) || amount < 0) {
      return { error: 'Le montant encaissé (acompte ou solde) doit être un nombre positif ou nul.' };
    }
    sanitized.paid_amount_ttc = roundCurrency(amount);
  }

  const rawDate = Object.prototype.hasOwnProperty.call(rawPatch, 'date')
    ? rawPatch.date
    : Object.prototype.hasOwnProperty.call(rawPatch, 'booking_date')
    ? rawPatch.booking_date
    : undefined;
  if (rawDate !== undefined) {
    const dateStr = typeof rawDate === 'string' ? rawDate.trim() : '';
    if (!isValidDateString(dateStr)) {
      return { error: 'Date invalide (format attendu : AAAA-MM-JJ).' };
    }
    sanitized.date = dateStr;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'start_time')) {
    const rawStart = typeof rawPatch.start_time === 'string' ? rawPatch.start_time.trim() : '';
    const normalized = normalizeTimeSlot(rawStart);
    if (!normalized) {
      return { error: 'Horaire start_time invalide (format attendu : HH:mm).' };
    }
    sanitized.start_time = `${normalized}:00`;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'duration_minutes')) {
    const duration = Math.floor(Number(rawPatch.duration_minutes));
    if (!Number.isFinite(duration) || duration <= 0) {
      return { error: 'La durée duration_minutes doit être un entier strictement positif.' };
    }
    sanitized.duration_minutes = duration;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'players_count')) {
    const players = Math.floor(Number(rawPatch.players_count));
    if (!Number.isFinite(players) || players <= 0) {
      return { error: 'Le nombre de joueurs players_count doit être un entier strictement positif.' };
    }
    sanitized.players_count = players;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'notes')) {
    if (rawPatch.notes === null) {
      sanitized.notes = null;
    } else if (typeof rawPatch.notes === 'string') {
      const trimmed = rawPatch.notes.trim();
      sanitized.notes = trimmed.length > 0 ? trimmed.slice(0, 1000) : null;
    } else {
      return { error: 'Le champ notes doit être une chaîne de caractères ou null.' };
    }
  }

  return sanitizeRescheduleFields(rawPatch, sanitized);
}

function sanitizeRescheduleFields(
  rawPatch: Record<string, unknown>,
  sanitized: Record<string, unknown>
): { patch?: Record<string, unknown>; error?: string } {
  if (Object.prototype.hasOwnProperty.call(rawPatch, 'reschedule_count')) {
    const count = Math.floor(Number(rawPatch.reschedule_count));
    if (!Number.isFinite(count) || count < 0) {
      return { error: 'Le compteur reschedule_count doit être un entier positif ou nul.' };
    }
    sanitized.reschedule_count = count;
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'original_start_time')) {
    if (rawPatch.original_start_time === null || rawPatch.original_start_time === '') {
      sanitized.original_start_time = null;
    } else if (typeof rawPatch.original_start_time === 'string') {
      const normalized = normalizeTimeSlot(rawPatch.original_start_time.trim());
      if (!normalized) {
        return { error: 'Horaire original_start_time invalide (format attendu : HH:mm).' };
      }
      sanitized.original_start_time = `${normalized}:00`;
    } else {
      return { error: 'Le champ original_start_time doit être une chaîne ou null.' };
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'rescheduled_at')) {
    if (rawPatch.rescheduled_at === null || rawPatch.rescheduled_at === '') {
      sanitized.rescheduled_at = null;
    } else if (typeof rawPatch.rescheduled_at === 'string') {
      const parsed = new Date(rawPatch.rescheduled_at);
      if (Number.isNaN(parsed.getTime())) {
        return { error: 'Horodatage rescheduled_at invalide.' };
      }
      sanitized.rescheduled_at = parsed.toISOString();
    } else {
      return { error: 'Le champ rescheduled_at doit être une date ISO ou null.' };
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawPatch, 'reschedule_reason')) {
    if (rawPatch.reschedule_reason === null) {
      sanitized.reschedule_reason = null;
    } else if (typeof rawPatch.reschedule_reason === 'string') {
      const trimmed = rawPatch.reschedule_reason.trim();
      sanitized.reschedule_reason = trimmed.length > 0 ? trimmed.slice(0, 500) : null;
    } else {
      return { error: 'Le champ reschedule_reason doit être une chaîne de caractères ou null.' };
    }
  }

  if (Object.keys(sanitized).length === 0) {
    return { error: 'Aucun champ modifiable autorisé fourni dans patch.' };
  }

  return { patch: sanitized };
}

/**
 * GET /api/admin/bookings
 * Retourne la liste complète des réservations (customers + booking_items) triée par date/heure.
 */
export const GET: APIRoute = async ({ request, url }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) {
    return unauthorizedAdminResponse(auth);
  }

  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  try {
    const dateParam = url.searchParams.get('date')?.trim() || '';
    const fromParam = url.searchParams.get('from')?.trim() || '';
    const toParam = url.searchParams.get('to')?.trim() || '';

    let query = supabase
      .from('bookings')
      .select(ADMIN_BOOKING_SELECT)
      .order('date', { ascending: true })
      .order('start_time', { ascending: true })
      .limit(1000);

    if (dateParam) {
      if (!isValidDateString(dateParam)) {
        return jsonResponse({ error: 'Paramètre date invalide (attendu : AAAA-MM-JJ).' }, 400);
      }
      query = query.eq('date', dateParam);
    } else {
      if (fromParam) {
        if (!isValidDateString(fromParam)) {
          return jsonResponse({ error: 'Paramètre from invalide (attendu : AAAA-MM-JJ).' }, 400);
        }
        query = query.gte('date', fromParam);
      }
      if (toParam) {
        if (!isValidDateString(toParam)) {
          return jsonResponse({ error: 'Paramètre to invalide (attendu : AAAA-MM-JJ).' }, 400);
        }
        query = query.lte('date', toParam);
      }
    }

    const { data, error } = await query;
    if (error) {
      return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    }

    return jsonResponse({ bookings: data || [] }, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur inattendue.';
    return jsonResponse({ error: message }, 500);
  }
};
/**
 * PATCH /api/admin/bookings
 * Met à jour une réservation par son code (whitelist stricte de champs métier).
 */
export const PATCH: APIRoute = async ({ request }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) {
    return unauthorizedAdminResponse(auth);
  }

  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  let body: { code?: unknown; patch?: unknown };
  try {
    body = (await request.json()) as { code?: unknown; patch?: unknown };
  } catch {
    return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
  }

  const rawCode = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
  if (!rawCode) {
    return jsonResponse({ error: 'Le champ code est requis.' }, 400);
  }

  if (!body?.patch || typeof body.patch !== 'object' || Array.isArray(body.patch)) {
    return jsonResponse({ error: 'Le champ patch doit être un objet JSON valide.' }, 400);
  }

  const sanitizedResult = sanitizeAdminPatch(body.patch as Record<string, unknown>);
  if (!sanitizedResult.patch) {
    return jsonResponse({ error: sanitizedResult.error || 'Patch invalide.' }, 400);
  }

  try {
    const { data, error } = await supabase
      .from('bookings')
      .update(sanitizedResult.patch)
      .eq('code', rawCode)
      .select(ADMIN_BOOKING_SELECT)
      .maybeSingle();

    if (error) {
      return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    }

    if (!data) {
      return jsonResponse({ error: `Réservation ${rawCode} introuvable.` }, 404);
    }

    return jsonResponse({ booking: data }, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur inattendue.';
    return jsonResponse({ error: message }, 500);
  }
};

