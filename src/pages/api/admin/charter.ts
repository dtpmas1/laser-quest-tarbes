import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../lib/supabase';
import { unauthorizedAdminResponse, verifyAdminRequest } from '../../../services/adminAuth';
import {
  buildCharterOfferMessage,
  detectLowOccupancySlots,
  type CharterBookingOccupancyInput,
} from '../../../services/charter';
import {
  isValidDateString,
  normalizeTimeSlot,
  PARIS_TIMEZONE,
} from '../../../services/reschedulePolicy';
import { roundCurrency } from '../../../services/vat';
import type {
  CharterCampaignRecord,
  CharterCampaignStatus,
  CharterChannel,
  CharterOptInSource,
  CharterSubscriberRecord,
} from '../../../types';

export const prerender = false;

/**
 * Endpoint administrateur sécurisé /api/admin/charter (GET, POST, PATCH)
 * - Protégé impérativement par verifyAdminRequest (HTTP 401/403).
 * - Utilise SUPABASE_SERVICE_ROLE_KEY côté serveur (HTTP 503 si absent).
 * - Montants en TTC (HT = TTC / (1 + TVA/100)) — paramétrage fiscal/Hiboutik définitif à valider par l'expert-comptable.
 */

const DEFAULT_ARENA_CAPACITY = 30;
const ALLOWED_CHANNELS = new Set<CharterChannel>(['email', 'sms', 'both']);
const ALLOWED_CAMPAIGN_STATUSES = new Set<CharterCampaignStatus>(['draft', 'ready', 'sent', 'cancelled']);

interface DbSubscriberRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  preferred_channels: string[] | null;
  preferred_days: string[] | null;
  is_subscribed: boolean;
  opt_in_at: string;
  opt_in_source: CharterOptInSource;
  unsubscribed_at: string | null;
  unsubscribe_token: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface DbCampaignRow {
  id: string;
  title: string;
  target_date: string;
  target_start_time: string;
  target_end_time: string | null;
  available_spots: number;
  promo_code: string | null;
  offer_price_ttc: number | null;
  message_template: string;
  channel: CharterChannel;
  recipients_count: number;
  status: CharterCampaignStatus;
  sent_at: string | null;
  created_by_email: string | null;
  created_at: string;
  updated_at: string;
}

interface DbBookingOccupancyRow {
  date: string;
  start_time: string;
  duration_minutes: number;
  players_count: number;
  is_exclusive: boolean;
  payment_status: string;
  expires_at: string | null;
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

function getTodayParisDateString(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: PARIS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (isValidDateString(formatted)) return formatted;
  } catch {}
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addUtcDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function mapSubscriberRow(row: DbSubscriberRow): CharterSubscriberRecord {
  const channels = (row.preferred_channels || []).filter(
    (c): c is 'email' | 'sms' => c === 'email' || c === 'sms'
  );
  return {
    id: row.id,
    fullName: row.full_name ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    preferredChannels: channels.length > 0 ? channels : ['email'],
    preferredDays: Array.isArray(row.preferred_days) ? row.preferred_days : [],
    isSubscribed: Boolean(row.is_subscribed),
    optInAt: row.opt_in_at,
    optInSource: row.opt_in_source,
    unsubscribedAt: row.unsubscribed_at ?? null,
    unsubscribeToken: row.unsubscribe_token,
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCampaignRow(row: DbCampaignRow): CharterCampaignRecord {
  return {
    id: row.id,
    title: row.title,
    targetDate: row.target_date,
    targetStartTime: normalizeTimeSlot(String(row.target_start_time || '')) || String(row.target_start_time || '').slice(0, 5),
    targetEndTime: row.target_end_time
      ? normalizeTimeSlot(String(row.target_end_time)) || String(row.target_end_time).slice(0, 5)
      : null,
    availableSpots: Math.max(0, Math.floor(Number(row.available_spots) || 0)),
    promoCode: row.promo_code ?? null,
    offerPriceTtc:
      row.offer_price_ttc !== null && row.offer_price_ttc !== undefined
        ? roundCurrency(Number(row.offer_price_ttc) || 0)
        : null,
    messageTemplate: row.message_template,
    channel: row.channel,
    recipientsCount: Math.max(0, Math.floor(Number(row.recipients_count) || 0)),
    status: row.status,
    sentAt: row.sent_at ?? null,
    createdByEmail: row.created_by_email ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** GET /api/admin/charter — Abonnés, campagnes, créneaux creux (14 jours) et statistiques. */
export const GET: APIRoute = async ({ request, url }) => {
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
    const daysParam = Math.min(30, Math.max(1, Number.parseInt(url.searchParams.get('days') || '14', 10) || 14));
    const maxRatioParam = Number(url.searchParams.get('maxOccupancyRatio') || '0.3');
    const maxOccupancyRatio = Number.isFinite(maxRatioParam)
      ? Math.max(0, Math.min(1, maxRatioParam))
      : 0.3;
    const arenaCapacity =
      Number.parseInt(readServerEnv('ARENA_MAX_CAPACITY') || '', 10) || DEFAULT_ARENA_CAPACITY;

    const fromDate = getTodayParisDateString();
    const toDate = addUtcDays(fromDate, daysParam - 1);

    const [subsRes, campaignsRes, bookingsRes] = await Promise.all([
      supabase
        .from('charter_subscribers')
        .select('*')
        .order('opt_in_at', { ascending: false })
        .limit(1000),
      supabase
        .from('charter_campaigns')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('bookings')
        .select('date, start_time, duration_minutes, players_count, is_exclusive, payment_status, expires_at')
        .gte('date', fromDate)
        .lte('date', toDate)
        .neq('payment_status', 'cancelled'),
    ]);

    if (subsRes.error) return jsonResponse({ error: `Erreur Supabase (abonnés) : ${subsRes.error.message}` }, 500);
    if (campaignsRes.error) return jsonResponse({ error: `Erreur Supabase (campagnes) : ${campaignsRes.error.message}` }, 500);
    if (bookingsRes.error) return jsonResponse({ error: `Erreur Supabase (créneaux) : ${bookingsRes.error.message}` }, 500);

    const subscribers = ((subsRes.data || []) as DbSubscriberRow[]).map(mapSubscriberRow);
    const campaigns = ((campaignsRes.data || []) as DbCampaignRow[]).map(mapCampaignRow);
    const occupancyInputs: CharterBookingOccupancyInput[] = ((bookingsRes.data || []) as DbBookingOccupancyRow[]).map((b) => ({
      date: b.date,
      startTime: String(b.start_time || ''),
      durationMinutes: Number(b.duration_minutes) || 20,
      playersCount: Number(b.players_count) || 1,
      isExclusive: Boolean(b.is_exclusive),
      paymentStatus: b.payment_status,
      expiresAt: b.expires_at,
    }));

    const lowOccupancySlots = detectLowOccupancySlots({
      bookings: occupancyInputs,
      fromDate,
      toDate,
      arenaCapacity,
      maxOccupancyRatio,
    });

    const activeSubscribers = subscribers.filter((s) => s.isSubscribed);
    const stats = {
      totalSubscribers: subscribers.length,
      activeSubscribers: activeSubscribers.length,
      emailOptInCount: activeSubscribers.filter((s) => Boolean(s.email) && s.preferredChannels.includes('email')).length,
      smsOptInCount: activeSubscribers.filter((s) => Boolean(s.phone) && s.preferredChannels.includes('sms')).length,
      totalCampaigns: campaigns.length,
      sentCampaigns: campaigns.filter((c) => c.status === 'sent').length,
      lowOccupancySlotsCount: lowOccupancySlots.length,
      rangeFrom: fromDate,
      rangeTo: toDate,
    };

    return jsonResponse({ subscribers, campaigns, lowOccupancySlots, stats }, 200);
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};

/** POST /api/admin/charter — Crée une campagne Charter avec calcul des destinataires opt-in et message pré-formaté. */
export const POST: APIRoute = async ({ request, url }) => {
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

  const targetDate = typeof body.targetDate === 'string' ? body.targetDate.trim() : '';
  const targetStartTime = normalizeTimeSlot(String(body.targetStartTime || ''));
  const rawEndTime =
    typeof body.targetEndTime === 'string' && body.targetEndTime.trim()
      ? normalizeTimeSlot(body.targetEndTime)
      : null;

  if (!isValidDateString(targetDate)) {
    return jsonResponse({ error: 'Date cible invalide (attendu : AAAA-MM-JJ).' }, 400);
  }
  if (!targetStartTime) {
    return jsonResponse({ error: 'Horaire de début invalide (attendu : HH:mm).' }, 400);
  }

  const availableSpots = Math.max(0, Math.floor(Number(body.availableSpots ?? 0) || 0));
  const promoCode =
    typeof body.promoCode === 'string' && body.promoCode.trim().length > 0
      ? body.promoCode.trim().toUpperCase().slice(0, 40)
      : null;

  let offerPriceTtc: number | null = null;
  if (body.offerPriceTtc !== undefined && body.offerPriceTtc !== null && body.offerPriceTtc !== '') {
    const num = Number(body.offerPriceTtc);
    if (!Number.isFinite(num) || num < 0) {
      return jsonResponse({ error: 'Le tarif flash offerPriceTtc doit être un montant TTC positif ou nul.' }, 400);
    }
    offerPriceTtc = roundCurrency(num);
  }

  const rawChannel = String(body.channel || 'email').trim() as CharterChannel;
  if (!ALLOWED_CHANNELS.has(rawChannel)) {
    return jsonResponse({ error: "Le canal doit valoir 'email', 'sms' ou 'both'." }, 400);
  }

  const rawStatus = String(body.status || 'ready').trim();
  const status: 'draft' | 'ready' = rawStatus === 'draft' ? 'draft' : 'ready';
  const title =
    typeof body.title === 'string' && body.title.trim().length > 0
      ? body.title.trim().slice(0, 160)
      : `Alerte Charter — ${targetDate} ${targetStartTime}`;

  const bookingUrl = `${url.origin}/#reserver`;
  const customMessage = typeof body.messageTemplate === 'string' ? body.messageTemplate.trim() : '';
  const messageTemplate =
    customMessage.length > 0
      ? customMessage.slice(0, 2000)
      : buildCharterOfferMessage({
          date: targetDate,
          startTime: targetStartTime,
          remainingSpots: availableSpots,
          promoCode,
          offerPriceTtc,
          bookingUrl,
        });

  try {
    const { data: activeSubs, error: subsErr } = await supabase
      .from('charter_subscribers')
      .select('email, phone, preferred_channels')
      .eq('is_subscribed', true);
    if (subsErr) return jsonResponse({ error: `Erreur Supabase (destinataires) : ${subsErr.message}` }, 500);

    const recipientsCount = (activeSubs || []).filter((sub) => {
      const channels = Array.isArray(sub.preferred_channels) ? sub.preferred_channels : [];
      const canEmail = Boolean(sub.email) && (channels.length === 0 || channels.includes('email'));
      const canSms = Boolean(sub.phone) && (channels.length === 0 || channels.includes('sms'));
      if (rawChannel === 'email') return canEmail;
      if (rawChannel === 'sms') return canSms;
      return canEmail || canSms;
    }).length;

    const { data, error } = await supabase
      .from('charter_campaigns')
      .insert({
        title,
        target_date: targetDate,
        target_start_time: `${targetStartTime}:00`,
        target_end_time: rawEndTime ? `${rawEndTime}:00` : null,
        available_spots: availableSpots,
        promo_code: promoCode,
        offer_price_ttc: offerPriceTtc,
        message_template: messageTemplate,
        channel: rawChannel,
        recipients_count: recipientsCount,
        status,
        created_by_email: auth.user?.email ?? null,
      })
      .select('*')
      .single();

    if (error) return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    return jsonResponse({ campaign: mapCampaignRow(data as DbCampaignRow) }, 201);
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};

/** PATCH /api/admin/charter — Met à jour le statut d'une campagne ou bascule un abonné (toggle_subscriber). */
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

  try {
    if (body.action === 'toggle_subscriber') {
      const subscriberId = typeof body.subscriberId === 'string' ? body.subscriberId.trim() : '';
      if (!subscriberId) {
        return jsonResponse({ error: 'Le champ subscriberId est requis.' }, 400);
      }

      const { data: current, error: fetchErr } = await supabase
        .from('charter_subscribers')
        .select('*')
        .eq('id', subscriberId)
        .maybeSingle();
      if (fetchErr) return jsonResponse({ error: `Erreur Supabase : ${fetchErr.message}` }, 500);
      if (!current) return jsonResponse({ error: 'Abonné introuvable.' }, 404);

      const nextSubscribed =
        typeof body.isSubscribed === 'boolean' ? body.isSubscribed : !Boolean(current.is_subscribed);
      const nowIso = new Date().toISOString();
      const patch = nextSubscribed
        ? { is_subscribed: true, opt_in_at: nowIso, unsubscribed_at: null }
        : { is_subscribed: false, unsubscribed_at: nowIso };

      const { data: updated, error: updateErr } = await supabase
        .from('charter_subscribers')
        .update(patch)
        .eq('id', subscriberId)
        .select('*')
        .single();
      if (updateErr) return jsonResponse({ error: `Erreur Supabase : ${updateErr.message}` }, 500);

      return jsonResponse({ subscriber: mapSubscriberRow(updated as DbSubscriberRow) }, 200);
    }

    const campaignId = typeof body.id === 'string' ? body.id.trim() : '';
    const nextStatus = String(body.status || '').trim() as CharterCampaignStatus;
    if (!campaignId) return jsonResponse({ error: 'Le champ id (campagne) est requis.' }, 400);
    if (!ALLOWED_CAMPAIGN_STATUSES.has(nextStatus)) {
      return jsonResponse(
        { error: "Statut de campagne invalide ('draft', 'ready', 'sent' ou 'cancelled')." },
        400
      );
    }

    const patch: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'sent') {
      patch.sent_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('charter_campaigns')
      .update(patch)
      .eq('id', campaignId)
      .select('*')
      .maybeSingle();

    if (error) return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);
    if (!data) return jsonResponse({ error: 'Campagne introuvable.' }, 404);

    return jsonResponse({ campaign: mapCampaignRow(data as DbCampaignRow) }, 200);
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};
