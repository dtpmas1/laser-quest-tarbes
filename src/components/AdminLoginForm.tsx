import React, { useState } from 'react';
import {
  isSupabaseAuthConfigured,
  signInWithPassword,
  signOutAdmin,
  verifyCurrentAdminSession,
} from '../services/auth';
import type { AdminUserProfile } from '../types';

export interface AdminLoginFormProps {
  onSuccess: (user: AdminUserProfile) => void;
}

export function AdminLoginForm({ onSuccess }: AdminLoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const authConfigured = isSupabaseAuthConfigured();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!authConfigured || submitting) return;

    setError(null);
    setSubmitting(true);

    try {
      const signInResult = await signInWithPassword(email, password);
      if (!signInResult.success) {
        setError(signInResult.error || 'Identifiants invalides. Vérifiez votre email et votre mot de passe.');
        return;
      }

      const verification = await verifyCurrentAdminSession();
      if (!verification.isAdmin || !verification.user) {
        await signOutAdmin();
        setError("Ce compte n'a pas les droits administrateur.");
        return;
      }

      onSuccess(verification.user);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur inattendue lors de la connexion.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-zinc-950 text-zinc-100">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
        <div className="text-center mb-6">
          <p className="text-xs font-bold uppercase tracking-widest text-red-500 mb-2">
            Espace sécurisé
          </p>
          <h1 className="text-2xl font-black tracking-wide text-white">
            Administration Laser Quest
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Connectez-vous avec votre compte administrateur Supabase.
          </p>
        </div>

        {!authConfigured && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 leading-relaxed"
          >
            <p className="font-bold text-amber-300 mb-1">
              Supabase Auth non configuré
            </p>
            <p>
              Renseignez <code className="font-mono text-amber-100">PUBLIC_SUPABASE_URL</code> et{' '}
              <code className="font-mono text-amber-100">PUBLIC_SUPABASE_ANON_KEY</code> dans{' '}
              <code className="font-mono text-amber-100">.env</code> puis redémarrez le serveur.
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold uppercase tracking-wider text-zinc-300 mb-1.5"
            >
              Email
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="email"
              required
              disabled={!authConfigured || submitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@laserquest-tarbes.fr"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/30 disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold uppercase tracking-wider text-zinc-300 mb-1.5"
            >
              Mot de passe
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              disabled={!authConfigured || submitting}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/30 disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={!authConfigured || submitting}
            className="w-full rounded-xl bg-red-600 hover:bg-red-500 active:bg-red-700 px-4 py-3 text-sm font-bold uppercase tracking-wider text-white shadow-lg shadow-red-600/25 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Connexion en cours...' : 'Se connecter'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-zinc-800 text-center">
          <a
            href="/"
            className="text-xs font-medium text-zinc-400 hover:text-white transition-colors"
          >
            ← Retour au site public
          </a>
        </div>
      </div>
    </div>
  );
}
