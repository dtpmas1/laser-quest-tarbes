import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function readEnv(key: string): string | undefined {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = metaEnv?.[key];
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) {
    return fromMeta.trim();
  }
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = process.env[key];
    if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) {
      return fromProcess.trim();
    }
  }
  return undefined;
}

const PUBLIC_SUPABASE_URL = readEnv('PUBLIC_SUPABASE_URL');
const PUBLIC_SUPABASE_ANON_KEY = readEnv('PUBLIC_SUPABASE_ANON_KEY');

let browserClient: SupabaseClient | null = null;
let serverClient: SupabaseClient | null = null;

/**
 * Indique si les variables publiques Supabase sont configurées.
 * Permet un repli propre sur localStorage en dev local sans planter.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Indique si Supabase est utilisable côté serveur (URL + Service Role ou Anon Key).
 */
export function isSupabaseServerConfigured(): boolean {
  const url = readEnv('PUBLIC_SUPABASE_URL') || readEnv('SUPABASE_URL');
  const key = readEnv('SUPABASE_SERVICE_ROLE_KEY') || readEnv('PUBLIC_SUPABASE_ANON_KEY');
  return Boolean(url && key);
}

/**
 * Client public Supabase (navigateur / lecture-écriture standard).
 * Retourne null si PUBLIC_SUPABASE_URL ou PUBLIC_SUPABASE_ANON_KEY est absent.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }
  if (!browserClient) {
    browserClient = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return browserClient;
}

/**
 * Client public exporté directement (null si non configuré).
 */
export const supabase: SupabaseClient | null = getSupabaseBrowserClient();

/**
 * Client serveur privilégié (routes API Astro / Netlify SSR).
 * Utilise SUPABASE_SERVICE_ROLE_KEY en priorité, avec repli sur PUBLIC_SUPABASE_ANON_KEY.
 * Retourne null si aucune configuration Supabase n'est présente.
 */
export function getSupabaseServerClient(): SupabaseClient | null {
  const url = readEnv('PUBLIC_SUPABASE_URL') || readEnv('SUPABASE_URL');
  const serviceKey = readEnv('SUPABASE_SERVICE_ROLE_KEY') || readEnv('PUBLIC_SUPABASE_ANON_KEY');

  if (!url || !serviceKey) {
    return null;
  }

  if (!serverClient) {
    serverClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return serverClient;
}
