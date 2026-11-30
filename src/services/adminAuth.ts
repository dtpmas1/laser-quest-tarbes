import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../lib/supabase';
import type { AdminAuthCheckResult, AdminRole } from '../types';

interface AdminUserRow {
  email: string;
  role: string;
  is_active: boolean;
}

function readServerEnv(key: string): string | undefined {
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

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

function getAllowedAdminEmails(): Set<string> {
  const raw = readServerEnv('ADMIN_EMAILS');
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
  );
}

function normalizeAdminRole(role: unknown): AdminRole {
  return role === 'staff' ? 'staff' : 'admin';
}

function createRequestScopedAnonClient(token: string): SupabaseClient | null {
  const url = readServerEnv('SUPABASE_URL') || readServerEnv('PUBLIC_SUPABASE_URL');
  const anonKey = readServerEnv('PUBLIC_SUPABASE_ANON_KEY');
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

/**
 * Vérifie côté serveur qu'une requête entrante provient d'un administrateur authentifié.
 * 1. Valide cryptographiquement le JWT Bearer auprès de Supabase Auth.
 * 2. Autorise si app_metadata.role === 'admin', OU email dans ADMIN_EMAILS, OU ligne active dans public.admin_users.
 */
export async function verifyAdminRequest(request: Request): Promise<AdminAuthCheckResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      authenticated: false,
      isAdmin: false,
      error: 'Missing Authorization Bearer token',
    };
  }

  const hasServiceRole = Boolean(readServerEnv('SUPABASE_SERVICE_ROLE_KEY'));
  const supabase = hasServiceRole
    ? getSupabaseServerClient()
    : createRequestScopedAnonClient(token) ?? getSupabaseServerClient();

  if (!supabase) {
    return {
      authenticated: false,
      isAdmin: false,
      error: 'Supabase server configuration is missing',
    };
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  const user = userData?.user;

  if (userError || !user || !user.email) {
    return {
      authenticated: false,
      isAdmin: false,
      error: 'Invalid or expired access token',
    };
  }

  const normalizedEmail = user.email.trim().toLowerCase();

  // Critère 1 : rôle admin défini dans app_metadata Supabase
  if (user.app_metadata?.role === 'admin') {
    return {
      authenticated: true,
      isAdmin: true,
      user: {
        id: user.id,
        email: normalizedEmail,
        role: 'admin',
      },
    };
  }

  // Critère 2 : email présent dans la variable serveur ADMIN_EMAILS
  const allowedEmails = getAllowedAdminEmails();
  if (allowedEmails.has(normalizedEmail)) {
    return {
      authenticated: true,
      isAdmin: true,
      user: {
        id: user.id,
        email: normalizedEmail,
        role: 'admin',
      },
    };
  }

  // Critère 3 : ligne active dans public.admin_users
  const { data: adminRow, error: dbError } = await supabase
    .from('admin_users')
    .select('email, role, is_active')
    .eq('email', normalizedEmail)
    .eq('is_active', true)
    .maybeSingle();

  if (dbError) {
    console.error('[adminAuth] Erreur lecture public.admin_users:', dbError.message);
  }

  const matchedAdmin = adminRow as AdminUserRow | null;
  if (matchedAdmin && matchedAdmin.is_active) {
    return {
      authenticated: true,
      isAdmin: true,
      user: {
        id: user.id,
        email: normalizedEmail,
        role: normalizeAdminRole(matchedAdmin.role),
      },
    };
  }

  return {
    authenticated: true,
    isAdmin: false,
    error: 'Forbidden: admin access required',
  };
}

/**
 * Construit une réponse HTTP 401 (non authentifié) ou 403 (non autorisé) cohérente.
 */
export function unauthorizedAdminResponse(result: AdminAuthCheckResult): Response {
  const status = !result.authenticated ? 401 : 403;
  const fallbackError =
    status === 401 ? 'Unauthorized: authentication required' : 'Forbidden: admin access required';

  return new Response(
    JSON.stringify({
      authenticated: result.authenticated,
      isAdmin: false,
      error: result.error || fallbackError,
    }),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
}
