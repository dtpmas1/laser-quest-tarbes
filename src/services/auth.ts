import {
  createClient,
  type AuthChangeEvent,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';
import type { AdminAuthCheckResult } from '../types';

function readPublicEnv(key: 'PUBLIC_SUPABASE_URL' | 'PUBLIC_SUPABASE_ANON_KEY'): string | undefined {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = metaEnv?.[key];
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) {
    return fromMeta.trim();
  }
  return undefined;
}

const PUBLIC_SUPABASE_URL = readPublicEnv('PUBLIC_SUPABASE_URL');
const PUBLIC_SUPABASE_ANON_KEY = readPublicEnv('PUBLIC_SUPABASE_ANON_KEY');

let authBrowserClient: SupabaseClient | null = null;

/**
 * Indique si Supabase Auth côté navigateur est configuré.
 */
export function isSupabaseAuthConfigured(): boolean {
  return Boolean(PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Singleton Supabase dédié à l'authentification admin côté navigateur.
 * Utilise un storageKey distinct pour éviter toute collision avec le client public anonyme.
 */
function getSupabaseAuthClient(): SupabaseClient | null {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  if (!authBrowserClient) {
    const isBrowser = typeof window !== 'undefined';
    authBrowserClient = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
      auth: {
        persistSession: isBrowser,
        autoRefreshToken: isBrowser,
        detectSessionInUrl: isBrowser,
        storageKey: 'lq-admin-auth',
      },
    });
  }

  return authBrowserClient;
}

export interface AdminSignInResult {
  success: boolean;
  accessToken?: string;
  error?: string;
}

/**
 * Connecte un administrateur via email / mot de passe Supabase Auth.
 */
export async function signInWithPassword(
  email: string,
  password: string
): Promise<AdminSignInResult> {
  const client = getSupabaseAuthClient();
  if (!client) {
    return {
      success: false,
      error: 'Authentification Supabase non configurée (PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY manquants).',
    };
  }

  const normalizedEmail = email.trim().toLowerCase();
  const { data, error } = await client.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error) {
    return {
      success: false,
      error: error.message,
    };
  }

  return {
    success: true,
    accessToken: data.session?.access_token,
  };
}

/**
 * Déconnecte la session administrateur courante.
 */
export async function signOutAdmin(): Promise<{ error?: string }> {
  const client = getSupabaseAuthClient();
  if (!client) {
    return {};
  }

  const { error } = await client.auth.signOut();
  return error ? { error: error.message } : {};
}

/**
 * Récupère le JWT d'accès de la session courante (ou null si non connecté).
 */
export async function getCurrentAccessToken(): Promise<string | null> {
  const client = getSupabaseAuthClient();
  if (!client) {
    return null;
  }

  const { data, error } = await client.auth.getSession();
  if (error) {
    return null;
  }
  return data.session?.access_token ?? null;
}

/**
 * S'abonne aux changements d'état d'authentification Supabase.
 * Retourne une fonction de désabonnement.
 */
export function onAdminAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const client = getSupabaseAuthClient();
  if (!client) {
    return () => {};
  }

  const { data } = client.auth.onAuthStateChange(callback);
  return () => {
    data.subscription.unsubscribe();
  };
}

/**
 * Vérifie la session admin courante auprès du serveur (GET /api/admin/me)
 * afin que la décision d'autorisation soit toujours tranchée côté serveur.
 */
export async function verifyCurrentAdminSession(): Promise<AdminAuthCheckResult> {
  const token = await getCurrentAccessToken();
  if (!token) {
    return {
      authenticated: false,
      isAdmin: false,
      error: 'Aucune session active.',
    };
  }

  try {
    const response = await fetch('/api/admin/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });

    const payload = (await response.json().catch(() => null)) as AdminAuthCheckResult | null;

    if (response.ok && payload?.authenticated && payload?.isAdmin) {
      return {
        authenticated: true,
        isAdmin: true,
        user: payload.user,
      };
    }

    return {
      authenticated: Boolean(payload?.authenticated),
      isAdmin: false,
      error: payload?.error || `Accès refusé (HTTP ${response.status})`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur réseau lors de la vérification admin.';
    return {
      authenticated: false,
      isAdmin: false,
      error: message,
    };
  }
}
