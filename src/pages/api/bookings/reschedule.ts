import type { APIRoute } from 'astro';
import { getSupabaseServerClient } from '../../../lib/supabase';
import {
  DEFAULT_RESCHEDULE_POLICY,
  evaluateRescheduleEligibility,
  isValidDateString,
  minutesToTimeSlot,
  normalizeTimeSlot,
  timeSlotToMinutes,
} from '../../../services/reschedulePolicy';
import type { RescheduleBookingPayload } from '../../../types';

export const prerender = false;

/**
 * Endpoint serveur de replanification client autonome — POST /api/bookings/reschedule
 *
 * Rappel juridique & fiscal :
 * - Conformément à l'art. L221-28 (12°) du Code de la consommation, les activités de loisirs
 *   à date déterminée ne bénéficient pas du droit de rétractation de 14 jours ;
 *   la replanification autonome est une souplesse commerciale encadrée par les CGV
 *   (à faire valider par l'expert-comptable si un changement de tarif devait être ajouté ultérieurement).
 * - Replanification strictement à ISO-TARIF (même formule, même nombre de joueurs, mêmes lignes
 *   `items` / `booking_items` et mêmes montants TTC) : zéro impact TVA / Hiboutik NF525,
 *   zéro remboursement, zéro « avoir » (paiement partiel = « acompte » uniquement).
 */

const DEFAULT_ARENA_MAX_CAPACITY = 25;
const INACTIVE_BOOKING_STATUSES = new Set(['cancelled', 'refunded', 'expired']);
const EXPIRABLE_PENDING_STATUSES = new Set([
  'pending',
  'pending_payment',
  'pending_link',
  'unpaid',
]);

interface BookingWithCustomerRow {
  id: string;
  code: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  formula_id: string;
  players_count: number;
  is_exclusive: boolean;
  total_amount_ttc: number;
  deposit_amount_ttc: number;
  paid_amount_ttc: number;
  payment_status: string;
  reschedule_count: number | null;
  original_start_time: string | null;
  rescheduled_at: string | null;
  reschedule_reason: string | null;
  customers?:
    | { email?: string | null; full_name?: string | null }
    | Array<{ email?: string | null; full_name?: string | null }>
    | null;
}

interface OverlappingBookingRow {
  id: string;
  start_time: string;
  duration_minutes: number;
  players_count: number;
  is_exclusive: boolean;
  payment_status: string;
  expires_at: string | null;
}

function readEnv(key: string): string | undefined {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = metaEnv?.[key];
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) return fromMeta.trim();
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = process.env[key];
    if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) return fromProcess.trim();
  }
  return undefined;
}

function readPositiveIntEnv(key: string, fallback: number, allowZero = false): number {
  const raw = readEnv(key);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  if (allowZero ? parsed < 0 : parsed <= 0) return fallback;
  return parsed;
}

function json(payload: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function isBasicEmailValid(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export const POST: APIRoute = async ({ request }) => {
  try {
    // 1. Validation du corps JSON
    let rawBody: Partial<RescheduleBookingPayload>;
    try {
      rawBody = (await request.json()) as Partial<RescheduleBookingPayload>;
    } catch {
      return json({ error: 'Corps de requête JSON invalide.' }, 400);
    }

    const bookingCode =
      typeof rawBody.bookingCode === 'string' ? rawBody.bookingCode.trim().toUpperCase() : '';
    const customerEmail =
      typeof rawBody.customerEmail === 'string' ? rawBody.customerEmail.trim().toLowerCase() : '';
    const newDate = typeof rawBody.newDate === 'string' ? rawBody.newDate.trim() : '';
    const rawNewStartTime =
      typeof rawBody.newStartTime === 'string' ? rawBody.newStartTime.trim() : '';
    const normalizedNewStartTime = normalizeTimeSlot(rawNewStartTime);
    const reason =
      typeof rawBody.reason === 'string' ? rawBody.reason.trim().slice(0, 500) : undefined;

    if (!bookingCode || !customerEmail || !newDate || !rawNewStartTime) {
      return json(
        {
          error:
            'Les champs bookingCode, customerEmail, newDate (AAAA-MM-JJ) et newStartTime (HH:mm) sont requis.',
        },
        400
      );
    }
    if (!isBasicEmailValid(customerEmail)) {
      return json({ error: 'Adresse email client invalide.' }, 400);
    }
    if (!isValidDateString(newDate)) {
      return json({ error: 'Format de nouvelle date invalide (attendu : AAAA-MM-JJ).' }, 400);
    }
    if (!normalizedNewStartTime) {
      return json({ error: 'Format du nouvel horaire invalide (attendu : HH:mm).' }, 400);
    }

    // 2. Client Supabase serveur avec SUPABASE_SERVICE_ROLE_KEY obligatoire
    const supabaseUrl = readEnv('PUBLIC_SUPABASE_URL') || readEnv('SUPABASE_URL');
    const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return json(
        {
          error:
            'Service de replanification indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.',
        },
        503
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return json({ error: 'Base Supabase non configurée côté serveur.' }, 503);
    }

    // 3. Chargement de la réservation + vérification email client
    const { data: bookingRow, error: fetchError } = await supabase
      .from('bookings')
      .select(
        'id, code, date, start_time, duration_minutes, formula_id, players_count, is_exclusive, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, reschedule_count, original_start_time, rescheduled_at, reschedule_reason, customers(email, full_name)'
      )
      .eq('code', bookingCode)
      .maybeSingle();

    if (fetchError) {
      return json({ error: `Erreur Supabase lors de la lecture : ${fetchError.message}` }, 500);
    }
    if (!bookingRow) {
      return json({ error: `Réservation ${bookingCode} introuvable.` }, 404);
    }

    const booking = bookingRow as BookingWithCustomerRow;
    const customerObj = Array.isArray(booking.customers)
      ? booking.customers[0]
      : booking.customers;
    const storedEmail = (customerObj?.email || '').trim().toLowerCase();

    if (!storedEmail || storedEmail !== customerEmail) {
      return json(
        { error: "L'adresse email ne correspond pas à celle enregistrée sur cette réservation." },
        403
      );
    }

    // 4. Évaluation de l'éligibilité
    const policy = {
      minHoursBefore: readPositiveIntEnv(
        'RESCHEDULE_MIN_HOURS_BEFORE',
        DEFAULT_RESCHEDULE_POLICY.minHoursBefore,
        true
      ),
      maxReschedules: readPositiveIntEnv(
        'RESCHEDULE_MAX_COUNT',
        DEFAULT_RESCHEDULE_POLICY.maxReschedules,
        false
      ),
    };

    const now = new Date();
    const currentRescheduleCount = Math.max(0, Number(booking.reschedule_count ?? 0) || 0);
    const eligibility = evaluateRescheduleEligibility({
      paymentStatus: booking.payment_status,
      currentDate: booking.date,
      currentStartTime: booking.start_time,
      rescheduleCount: currentRescheduleCount,
      newDate,
      newStartTime: normalizedNewStartTime,
      now,
      policy,
    });

    if (!eligibility.eligible) {
      return json(
        {
          error: eligibility.reason || 'Cette réservation ne peut pas être replanifiée.',
          deadlineIso: eligibility.deadlineIso,
          remainingReschedules: eligibility.remainingReschedules,
        },
        409
      );
    }
    // 5. Anti-surbooking serveur (capacité arène = 25 joueurs par défaut)
    const durationMinutes = Math.max(1, Number(booking.duration_minutes) || 20);
    const playersCount = Math.max(1, Number(booking.players_count) || 1);
    const newStartMins = timeSlotToMinutes(normalizedNewStartTime);
    if (newStartMins === null) return json({ error: 'Horaire de début invalide.' }, 400);
    const newEndMins = newStartMins + durationMinutes;

    const { data: dayBookings, error: capacityError } = await supabase
      .from('bookings')
      .select('id, start_time, duration_minutes, players_count, is_exclusive, payment_status, expires_at')
      .eq('date', newDate)
      .neq('id', booking.id);

    if (capacityError) {
      return json({ error: `Erreur Supabase (capacité) : ${capacityError.message}` }, 500);
    }

    const nowMs = now.getTime();
    let bookedPlayersOnSlot = 0;
    let hasExclusiveConflict = false;

    for (const row of (dayBookings || []) as OverlappingBookingRow[]) {
      const status = (row.payment_status || '').trim().toLowerCase();
      if (INACTIVE_BOOKING_STATUSES.has(status)) continue;
      if (EXPIRABLE_PENDING_STATUSES.has(status) && row.expires_at) {
        const expMs = new Date(row.expires_at).getTime();
        if (!Number.isNaN(expMs) && expMs < nowMs) continue;
      }

      const otherStartMins = timeSlotToMinutes(row.start_time);
      if (otherStartMins === null) continue;
      const otherEndMins = otherStartMins + Math.max(1, Number(row.duration_minutes) || 20);
      if (!(newStartMins < otherEndMins && otherStartMins < newEndMins)) continue;

      if (row.is_exclusive || booking.is_exclusive) hasExclusiveConflict = true;
      bookedPlayersOnSlot += Math.max(0, Number(row.players_count) || 0);
    }

    if (hasExclusiveConflict) {
      return json(
        { error: 'Ce créneau est indisponible en raison d’une privatisation de l’arène.' },
        409
      );
    }

    const remainingCapacity = Math.max(0, DEFAULT_ARENA_MAX_CAPACITY - bookedPlayersOnSlot);
    if (bookedPlayersOnSlot + playersCount > DEFAULT_ARENA_MAX_CAPACITY) {
      return json(
        {
          error:
            remainingCapacity > 0
              ? `Capacité insuffisante sur ce créneau (${remainingCapacity} place${remainingCapacity > 1 ? 's' : ''} restante${remainingCapacity > 1 ? 's' : ''} pour ${playersCount} joueur${playersCount > 1 ? 's' : ''}).`
              : 'Ce créneau est complet. Veuillez choisir un autre horaire.',
          remainingCapacity,
          requestedPlayers: playersCount,
        },
        409
      );
    }

    // 6. Mise à jour public.bookings (iso-tarif strict, zéro impact TVA / Hiboutik)
    const nowIso = now.toISOString();
    const nextRescheduleCount = currentRescheduleCount + 1;
    const originalStartTime = booking.original_start_time ?? booking.start_time;

    const { data: updatedRow, error: updateError } = await supabase
      .from('bookings')
      .update({
        date: newDate,
        start_time: `${normalizedNewStartTime}:00`,
        reschedule_count: nextRescheduleCount,
        original_start_time: originalStartTime,
        rescheduled_at: nowIso,
        reschedule_reason: reason || booking.reschedule_reason || null,
      })
      .eq('id', booking.id)
      .eq('reschedule_count', currentRescheduleCount)
      .select(
        'id, code, date, start_time, duration_minutes, players_count, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, reschedule_count, original_start_time, rescheduled_at, reschedule_reason'
      )
      .maybeSingle();

    if (updateError) {
      return json({ error: `Erreur Supabase lors de la mise à jour : ${updateError.message}` }, 500);
    }
    if (!updatedRow) {
      return json(
        { error: 'Cette réservation vient déjà d’être modifiée. Veuillez recharger la page.' },
        409
      );
    }

    const updatedStartTime =
      normalizeTimeSlot(String(updatedRow.start_time)) || normalizedNewStartTime;
    const updatedCount = Number(updatedRow.reschedule_count ?? nextRescheduleCount);
    const remainingReschedules = Math.max(0, policy.maxReschedules - updatedCount);
    const paymentWord =
      updatedRow.payment_status === 'deposit_paid' ? 'votre acompte' : 'votre paiement';

    // 7. Réponse HTTP 200
    return json(
      {
        success: true,
        message: `Votre réservation ${updatedRow.code} a bien été replanifiée au ${updatedRow.date} à ${updatedStartTime}. Le montant TTC ainsi que ${paymentWord} restent strictement inchangés.`,
        booking: {
          id: updatedRow.id,
          bookingCode: updatedRow.code,
          date: updatedRow.date,
          startTime: updatedStartTime,
          endTime: minutesToTimeSlot(newEndMins),
          durationMinutes: Number(updatedRow.duration_minutes) || durationMinutes,
          playersCount: Number(updatedRow.players_count) || playersCount,
          totalAmountTtc: Number(updatedRow.total_amount_ttc) || 0,
          depositAmountTtc: Number(updatedRow.deposit_amount_ttc) || 0,
          paidAmountTtc: Number(updatedRow.paid_amount_ttc) || 0,
          paymentStatus: updatedRow.payment_status,
          rescheduleCount: updatedCount,
          remainingReschedules,
          originalStartTime: updatedRow.original_start_time
            ? normalizeTimeSlot(String(updatedRow.original_start_time))
            : null,
          rescheduledAt: updatedRow.rescheduled_at,
          rescheduleReason: updatedRow.reschedule_reason,
        },
      },
      200
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Erreur inattendue lors de la replanification.';
    return json({ error: message }, 500);
  }
};
