import { randomBytes } from 'node:crypto';
import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../../lib/supabase';
import { normalizeCharterEmail, normalizeCharterPhone } from '../../../../services/charter';
import type { CharterOptInSource } from '../../../../types';

export const prerender = false;

/**
 * Endpoint public sécurisé POST /api/public/charter/subscribe
 * - Conformité RGPD (art. L34-5 CPCE) : consentAccepted === true obligatoire.
 * - Upsert propre (ré-abonnement si email ou téléphone déjà présent).
 * - Utilise SUPABASE_SERVICE_ROLE_KEY côté serveur ; n'expose jamais d'autres contacts ni de token.
 */

const ALLOWED_CHANNELS = new Set<'email' | 'sms'>(['email', 'sms']);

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

function sanitizeChannels(raw: unknown, hasEmail: boolean, hasPhone: boolean): Array<'email' | 'sms'> {
  const requested = Array.isArray(raw)
    ? raw
        .map((c) => String(c || '').trim().toLowerCase())
        .filter((c): c is 'email' | 'sms' => ALLOWED_CHANNELS.has(c as 'email' | 'sms'))
    : [];
  const filtered = requested.filter((c) => (c === 'email' ? hasEmail : hasPhone));
  if (filtered.length > 0) return Array.from(new Set(filtered));
  const fallback: Array<'email' | 'sms'> = [];
  if (hasEmail) fallback.push('email');
  if (hasPhone) fallback.push('sms');
  return fallback;
}

function sanitizePreferredDays(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.map((d) => String(d || '').trim().toLowerCase().slice(0, 32)).filter(Boolean))
  ).slice(0, 10);
}

export const POST: APIRoute = async ({ request }) => {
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

  if (body.consentAccepted !== true) {
    return jsonResponse(
      {
        error:
          'Votre consentement explicite (art. L34-5 CPCE) est obligatoire pour recevoir les alertes Mode Charter.',
      },
      400
    );
  }

  const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const email = rawEmail ? normalizeCharterEmail(rawEmail) : null;
  const phone = rawPhone ? normalizeCharterPhone(rawPhone) : null;

  if (rawEmail && !email) return jsonResponse({ error: 'Adresse email invalide.' }, 400);
  if (rawPhone && !phone) {
    return jsonResponse({ error: 'Numéro de téléphone invalide (ex. 06 12 34 56 78).' }, 400);
  }
  if (!email && !phone) {
    return jsonResponse(
      { error: 'Veuillez renseigner au moins une adresse email ou un numéro de téléphone valide.' },
      400
    );
  }

  const fullName =
    typeof body.fullName === 'string' && body.fullName.trim().length > 0
      ? body.fullName.trim().slice(0, 150)
      : null;
  const preferredChannels = sanitizeChannels(body.preferredChannels, Boolean(email), Boolean(phone));
  const preferredDays = sanitizePreferredDays(body.preferredDays);
  const rawSource = String(body.optInSource || 'web_form').trim() as CharterOptInSource;
  const optInSource: CharterOptInSource =
    rawSource === 'booking_checkout' ? 'booking_checkout' : 'web_form';
  const nowIso = new Date().toISOString();

  try {
    let existingId: string | null = null;
    if (email) {
      const { data: byEmail, error: emailErr } = await supabase
        .from('charter_subscribers')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      if (emailErr) return jsonResponse({ error: `Erreur Supabase : ${emailErr.message}` }, 500);
      if (byEmail?.id) existingId = byEmail.id;
    }

    if (!existingId && phone) {
      const { data: byPhone, error: phoneErr } = await supabase
        .from('charter_subscribers')
        .select('id')
        .eq('phone', phone)
        .maybeSingle();
      if (phoneErr) return jsonResponse({ error: `Erreur Supabase : ${phoneErr.message}` }, 500);
      if (byPhone?.id) existingId = byPhone.id;
    }

    if (existingId) {
      const updatePatch: Record<string, unknown> = {
        is_subscribed: true,
        opt_in_at: nowIso,
        opt_in_source: optInSource,
        unsubscribed_at: null,
        preferred_channels: preferredChannels,
        preferred_days: preferredDays,
      };
      if (fullName) updatePatch.full_name = fullName;
      if (email) updatePatch.email = email;
      if (phone) updatePatch.phone = phone;

      const { error: updateErr } = await supabase
        .from('charter_subscribers')
        .update(updatePatch)
        .eq('id', existingId);
      if (updateErr) return jsonResponse({ error: `Erreur Supabase : ${updateErr.message}` }, 500);

      return jsonResponse(
        {
          subscribed: true,
          message: 'Votre inscription aux alertes Mode Charter est bien confirmée.',
        },
        201
      );
    }

    const unsubscribeToken = randomBytes(24).toString('hex');
    const { error: insertErr } = await supabase.from('charter_subscribers').insert({
      full_name: fullName,
      email,
      phone,
      preferred_channels: preferredChannels,
      preferred_days: preferredDays,
      is_subscribed: true,
      opt_in_at: nowIso,
      opt_in_source: optInSource,
      unsubscribed_at: null,
      unsubscribe_token: unsubscribeToken,
    });
    if (insertErr) return jsonResponse({ error: `Erreur Supabase : ${insertErr.message}` }, 500);

    return jsonResponse(
      {
        subscribed: true,
        message: 'Merci ! Vous recevrez nos alertes créneaux à tarif réduit (Mode Charter).',
      },
      201
    );
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
};
