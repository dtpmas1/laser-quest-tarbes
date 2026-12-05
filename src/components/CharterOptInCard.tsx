/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Mail,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { CharterSubscribePayload } from '../types';

export const CharterOptInCard: React.FC = () => {
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [wantEmail, setWantEmail] = useState<boolean>(true);
  const [wantSms, setWantSms] = useState<boolean>(true);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedEmail && !trimmedPhone) {
      setErrorMessage('Veuillez renseigner au moins une adresse email ou un numéro de téléphone.');
      return;
    }

    if (!consentAccepted) {
      setErrorMessage(
        'Votre consentement explicite (RGPD) est obligatoire pour vous inscrire aux alertes Mode Charter.'
      );
      return;
    }

    const preferredChannels: Array<'email' | 'sms'> = [];
    if (wantEmail && trimmedEmail) preferredChannels.push('email');
    if (wantSms && trimmedPhone) preferredChannels.push('sms');
    if (preferredChannels.length === 0) {
      if (trimmedEmail) preferredChannels.push('email');
      if (trimmedPhone) preferredChannels.push('sms');
    }

    setIsSubmitting(true);
    try {
      const payload: CharterSubscribePayload = {
        fullName: fullName.trim() || null,
        email: trimmedEmail || null,
        phone: trimmedPhone || null,
        preferredChannels,
        consentAccepted: true,
        optInSource: 'web_form',
      };

      const response = await fetch('/api/public/charter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as {
        subscribed?: boolean;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.subscribed) {
        setErrorMessage(
          data?.error || `Impossible de valider votre inscription (HTTP ${response.status}).`
        );
        return;
      }

      setSuccessMessage(
        data.message || 'Merci ! Vous recevrez nos alertes créneaux creux (Mode Charter).'
      );
      setFullName('');
      setEmail('');
      setPhone('');
      setConsentAccepted(false);
    } catch {
      setErrorMessage('Erreur réseau lors de votre inscription. Veuillez réessayer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Inscription aux alertes créneaux creux Mode Charter"
      className="mt-10 max-w-5xl mx-auto"
    >
      <div
        className="p-5 sm:p-6 rounded-2xl border space-y-5"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-start gap-3">
          <div
            className="p-2.5 rounded-xl shrink-0"
            style={{ backgroundColor: 'rgba(239, 68, 68, 0.12)', color: 'var(--accent-primary)' }}
          >
            <Bell className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Alertes Créneaux Creux (Mode Charter)
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <Sparkles className="w-3 h-3" /> Offres dernière minute
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Recevez nos offres de dernière minute et codes promo sur nos créneaux peu remplis à Laser Quest Tarbes.
            </p>
          </div>
        </div>

        {successMessage && (
          <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-300 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="charter-fullname" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                Prénom / Nom (optionnel)
              </label>
              <input
                id="charter-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex: Alex Martin"
                maxLength={150}
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label htmlFor="charter-email" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                Email
              </label>
              <input
                id="charter-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="vous@exemple.fr"
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label htmlFor="charter-phone" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                Téléphone (mobile)
              </label>
              <input
                id="charter-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="06 12 34 56 78"
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>Canaux souhaités :</span>
            <label
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer select-none"
              style={{
                backgroundColor: wantEmail ? 'rgba(56, 189, 248, 0.12)' : 'var(--bg-elevated)',
                borderColor: wantEmail ? 'rgba(56, 189, 248, 0.4)' : 'var(--border-subtle)',
                color: wantEmail ? '#7dd3fc' : 'var(--text-muted)',
              }}
            >
              <input type="checkbox" checked={wantEmail} onChange={(e) => setWantEmail(e.target.checked)} className="accent-sky-400" />
              <Mail className="w-3.5 h-3.5" /> Email
            </label>
            <label
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer select-none"
              style={{
                backgroundColor: wantSms ? 'rgba(217, 70, 239, 0.12)' : 'var(--bg-elevated)',
                borderColor: wantSms ? 'rgba(217, 70, 239, 0.4)' : 'var(--border-subtle)',
                color: wantSms ? '#f0abfc' : 'var(--text-muted)',
              }}
            >
              <input type="checkbox" checked={wantSms} onChange={(e) => setWantSms(e.target.checked)} className="accent-fuchsia-400" />
              <MessageSquare className="w-3.5 h-3.5" /> SMS
            </label>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>(Email et/ou téléphone requis)</span>
          </div>

          <label
            className="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer text-xs leading-relaxed"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => {
                setConsentAccepted(e.target.checked);
                if (errorMessage) setErrorMessage(null);
              }}
              className="mt-0.5 shrink-0 accent-red-500 cursor-pointer"
            />
            <span>
              J&apos;accepte de recevoir les offres créneaux creux (Mode Charter) de Laser Quest Tarbes par email/SMS. Désinscription possible en 1 clic à tout moment.
            </span>
          </label>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Données strictement réservées aux alertes Laser Quest Tarbes (
                <a
                  href="/mentions-legales#rgpd"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:opacity-80"
                  style={{ color: 'var(--text-primary)' }}
                >
                  politique RGPD
                </a>
                ).
              </span>
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed self-start sm:self-auto"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 0 14px var(--accent-glow)',
              }}
            >
              {isSubmitting ? 'Inscription...' : 'Recevoir les alertes Charter'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};
