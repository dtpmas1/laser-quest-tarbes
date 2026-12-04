import type { APIRoute } from 'astro';
import { getSupabaseServerClient } from '../../../lib/supabase';
import {
  isValidDateString,
  minutesToTimeSlot,
  normalizeTimeSlot,
  PARIS_TIMEZONE,
  timeSlotToMinutes,
} from '../../../services/reschedulePolicy';

export const prerender = false;

/**
 * GET /api/public/availability
 * RGPD : retourne uniquement les créneaux actifs anonymisés (zéro donnée personnelle).
 * Utilise SUPABASE_SERVICE_ROLE_KEY côté serveur avant activation RLS.
 */

const DEFAULT_RANGE_DAYS = 90;
const MAX_RANGE_DAYS = 366;
const INACTIVE_STATUSES = new Set(['cancelled', 'expired', 'refunded']);
const EXPIRABLE_PENDING_STATUSES = new Set([
  'pending',
  'pending_payment',
  'pending_link',
  'unpaid',
]);

interface RawBookingRow {
  date: string;
  start_time: string;
  duration_minutes: number;
  players_count: number;
  is_exclusive: boolean;
  payment_status: string;
  expires_at: string | null;
}

export interface PublicAvailabilitySlot {
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  playersCount: number;
  isExclusive: boolean;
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

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function getTodayParisDateString(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: PARIS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (isValidDateString(formatted)) return formatted;
  } catch {
    // Fallback local
  }
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}


export const GET: APIRoute = async ({ url }) => {
  try {
    const supabaseUrl = readServerEnv('PUBLIC_SUPABASE_URL') || readServerEnv('SUPABASE_URL');
    const serviceRoleKey = readServerEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
        503
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return jsonResponse({ error: 'Base Supabase non configurée côté serveur.' }, 503);
    }

    const dateParam = url.searchParams.get('date')?.trim() || '';
    const fromParam = url.searchParams.get('from')?.trim() || '';
    const toParam = url.searchParams.get('to')?.trim() || '';

    let fromDate: string;
    let toDate: string;

    if (dateParam) {
      if (!isValidDateString(dateParam)) {
        return jsonResponse({ error: 'Paramètre date invalide (attendu : AAAA-MM-JJ).' }, 400);
      }
      fromDate = dateParam;
      toDate = dateParam;
    } else {
      const today = getTodayParisDateString();
      fromDate = fromParam || today;
      toDate = toParam || addDays(fromDate, DEFAULT_RANGE_DAYS);

      if (!isValidDateString(fromDate) || !isValidDateString(toDate)) {
        return jsonResponse({ error: 'Paramètres from/to invalides (attendu : AAAA-MM-JJ).' }, 400);
      }
      if (fromDate > toDate) {
        return jsonResponse({ error: 'from doit être antérieur ou égal à to.' }, 400);
      }
      if (diffDays(fromDate, toDate) > MAX_RANGE_DAYS) {
        return jsonResponse({ error: `La plage demandée dépasse ${MAX_RANGE_DAYS} jours.` }, 400);
      }
    }

    let query = supabase
      .from('bookings')
      .select('date, start_time, duration_minutes, players_count, is_exclusive, payment_status, expires_at')
      .neq('payment_status', 'cancelled')
      .order('date', { ascending: true })
      .order('start_time', { ascending: true });

    query =
      fromDate === toDate
        ? query.eq('date', fromDate)
        : query.gte('date', fromDate).lte('date', toDate);

    const { data, error } = await query;
    if (error) {
      return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    }

    const nowMs = Date.now();
    const slots: PublicAvailabilitySlot[] = [];

    for (const row of (data || []) as RawBookingRow[]) {
      const status = (row.payment_status || '').trim().toLowerCase();
      if (INACTIVE_STATUSES.has(status)) continue;
      if (EXPIRABLE_PENDING_STATUSES.has(status) && row.expires_at) {
        const expMs = new Date(row.expires_at).getTime();
        if (!Number.isNaN(expMs) && expMs < nowMs) continue;
      }

      const startTime = normalizeTimeSlot(String(row.start_time || ''));
      if (!startTime) continue;
      const startMins = timeSlotToMinutes(startTime);
      if (startMins === null) continue;

      const durationMinutes = Math.max(1, Math.floor(Number(row.duration_minutes) || 20));
      slots.push({
        date: row.date,
        startTime,
        endTime: minutesToTimeSlot(startMins + durationMinutes),
        durationMinutes,
        playersCount: Math.max(1, Math.floor(Number(row.players_count) || 1)),
        isExclusive: Boolean(row.is_exclusive),
      });
    }

    return jsonResponse(slots, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur inattendue.';
    return jsonResponse({ error: message }, 500);
  }
};

function diffDays(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}
