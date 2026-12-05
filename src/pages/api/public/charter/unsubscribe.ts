import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../../lib/supabase';

export const prerender = false;

/**
 * Endpoint public sécurisé GET & POST /api/public/charter/unsubscribe
 * - Conformité RGPD (art. L34-5 CPCE) : révocation instantanée via unsubscribe_token unique.
 * - GET ?token=... : renvoie une page HTML propre (ou JSON si Accept: application/json).
 * - POST { token } : renvoie JSON { unsubscribed: true, message }.
 */

const TOKEN_REGEX = /^[a-f0-9]{24,128}$/i;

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

function htmlResponse(title: string, message: string, success: boolean, status: number): Response {
  const accent = success ? '#22c55e' : '#ef4444';
  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — Laser Quest Tarbes</title>
  <style>
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:#09090b; color:#f4f4f5; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
    .card { max-width:480px; width:100%; background:#18181b; border:1px solid #27272a; border-radius:20px; padding:32px; text-align:center; }
    .badge { display:inline-block; padding:6px 12px; border-radius:999px; font-size:12px; font-weight:700; color:${accent}; border:1px solid ${accent}55; background:${accent}18; margin-bottom:16px; }
    h1 { margin:0 0 12px; font-size:22px; }
    p { margin:0 0 24px; font-size:14px; line-height:1.6; color:#a1a1aa; }
    a { display:inline-block; padding:10px 18px; border-radius:12px; background:#dc2626; color:#fff; text-decoration:none; font-size:13px; font-weight:700; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${success ? 'Désinscription confirmée' : 'Lien invalide'}</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="/">Retour au site Laser Quest Tarbes</a>
  </div>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function processUnsubscribe(
  supabase: SupabaseClient,
  rawToken: string
): Promise<{ ok: boolean; status: number; message: string }> {
  const token = rawToken.trim();
  if (!token || !TOKEN_REGEX.test(token)) {
    return { ok: false, status: 400, message: 'Jeton de désinscription manquant ou invalide.' };
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('charter_subscribers')
    .update({
      is_subscribed: false,
      unsubscribed_at: nowIso,
    })
    .eq('unsubscribe_token', token)
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, message: `Erreur Supabase : ${error.message}` };
  }
  if (!data) {
    return {
      ok: false,
      status: 404,
      message: 'Ce lien de désinscription est introuvable ou a déjà expiré.',
    };
  }

  return {
    ok: true,
    status: 200,
    message:
      'Votre désinscription aux alertes Mode Charter de Laser Quest Tarbes est effective immédiatement.',
  };
}

export const GET: APIRoute = async ({ request, url }) => {
  const wantsJson = (request.headers.get('accept') || '').toLowerCase().includes('application/json');
  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    const msg = 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.';
    return wantsJson ? jsonResponse({ error: msg }, 503) : htmlResponse('Service indisponible', msg, false, 503);
  }

  const token = url.searchParams.get('token') || '';
  const result = await processUnsubscribe(supabase, token);

  if (wantsJson) {
    return result.ok
      ? jsonResponse({ unsubscribed: true, message: result.message }, 200)
      : jsonResponse({ unsubscribed: false, error: result.message }, result.status);
  }

  return htmlResponse(
    result.ok ? 'Vous êtes désinscrit(e)' : 'Impossible de traiter la demande',
    result.message,
    result.ok,
    result.status
  );
};

export const POST: APIRoute = async ({ request }) => {
  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  let body: { token?: unknown };
  try {
    body = (await request.json()) as { token?: unknown };
  } catch {
    return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
  }

  const token = typeof body?.token === 'string' ? body.token : '';
  const result = await processUnsubscribe(supabase, token);
  if (!result.ok) {
    return jsonResponse({ unsubscribed: false, error: result.message }, result.status);
  }
  return jsonResponse({ unsubscribed: true, message: result.message }, 200);
};
