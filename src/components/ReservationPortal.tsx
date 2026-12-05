import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ArrowLeft, Calendar, CheckCircle2, CreditCard, Info,
  PhoneCall, RefreshCw, Shield, Sparkles, Users, XCircle,
} from 'lucide-react';
import type { ArenaConfig, BookingRecord, PaymentStatus } from '../types';
import { laserStore, formatEuro } from '../services/store';
import {
  DEFAULT_RESCHEDULE_POLICY,
  evaluateRescheduleEligibility,
} from '../services/reschedulePolicy';
import { ReservationReschedulePanel } from './ReservationReschedulePanel';

interface ReservationPortalProps {
  bookingCode: string;
}

const STATUS_BADGES: Record<PaymentStatus, { label: string; bg: string; color: string; border: string }> = {
  unpaid: { label: 'Non payé', bg: 'rgba(245,158,11,0.16)', color: '#fbbf24', border: 'rgba(245,158,11,0.35)' },
  pending_payment: { label: 'Paiement en cours', bg: 'rgba(56,189,248,0.16)', color: '#38bdf8', border: 'rgba(56,189,248,0.35)' },
  pending_link: { label: 'En attente de règlement', bg: 'rgba(56,189,248,0.16)', color: '#38bdf8', border: 'rgba(56,189,248,0.35)' },
  deposit_paid: { label: 'Acompte réglé', bg: 'rgba(168,85,247,0.18)', color: '#c084fc', border: 'rgba(168,85,247,0.4)' },
  paid: { label: 'Soldé', bg: 'rgba(34,197,94,0.16)', color: '#4ade80', border: 'rgba(34,197,94,0.35)' },
  cancelled: { label: 'Annulée', bg: 'rgba(239,68,68,0.16)', color: '#f87171', border: 'rgba(239,68,68,0.35)' },
};

function formatDateFr(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function formatDateTimeFr(isoStr: string | null | undefined): string | null {
  if (!isoStr) return null;
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ReservationPortal: React.FC<ReservationPortalProps> = ({ bookingCode }) => {
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [paymentBanner, setPaymentBanner] = useState<'success' | 'cancelled' | null>(null);
  const [payingMode, setPayingMode] = useState<'deposit' | 'full' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rescheduleSuccess, setRescheduleSuccess] = useState<string | null>(null);

  const [arenaConfig, setArenaConfig] = useState<ArenaConfig>(() => laserStore.getArenaConfig());
  const [allBookings, setAllBookings] = useState<BookingRecord[]>(() => laserStore.getBookings());
  const [blockedDates, setBlockedDates] = useState<string[]>(() => laserStore.getBlockedDates());

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('payment');
      if (p === 'success' || p === 'cancelled') setPaymentBanner(p);
    }
    const unsub = laserStore.subscribe(() => {
      setArenaConfig(laserStore.getArenaConfig());
      setAllBookings(laserStore.getBookings());
      setBlockedDates(laserStore.getBlockedDates());
    });
    let active = true;
    const load = async () => {
      setLoading(true);
      await laserStore.refreshBookingsFromSupabase();
      const found = await laserStore.fetchBookingByRef(bookingCode);
      if (active) {
        setBooking(found);
        setLoading(false);
      }
    };
    void load();
    return () => { active = false; unsub(); };
  }, [bookingCode]);

  const rescheduleEligibility = useMemo(() => {
    if (!booking) return null;
    return evaluateRescheduleEligibility({
      paymentStatus: booking.paymentStatus,
      currentDate: booking.date,
      currentStartTime: booking.timeSlot,
      rescheduleCount: booking.rescheduleCount ?? 0,
      policy: DEFAULT_RESCHEDULE_POLICY,
    });
  }, [booking]);

  const remainingAmount = useMemo(
    () => (booking ? Math.max(0, Number((booking.totalAmount - booking.paidAmount).toFixed(2))) : 0),
    [booking]
  );

  const depositDue = useMemo(() => {
    if (!booking || booking.depositAmount <= 0 || booking.paidAmount >= booking.depositAmount) return 0;
    return Math.min(remainingAmount, Number((booking.depositAmount - booking.paidAmount).toFixed(2)));
  }, [booking, remainingAmount]);

  const handleCheckout = async (paymentMode: 'deposit' | 'full') => {
    if (!booking) return;
    setActionError(null);
    setPayingMode(paymentMode);
    try {
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingCode: booking.bookingRef, paymentMode }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || 'Impossible de lancer le paiement Stripe.');
      window.location.href = data.url;
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Erreur de connexion au serveur de paiement.');
      setPayingMode(null);
    }
  };

  if (loading) {
    return (
      <div className="p-10 rounded-2xl border border-zinc-800 bg-zinc-950/80 text-center space-y-3">
        <RefreshCw className="w-7 h-7 mx-auto animate-spin text-red-500" />
        <p className="text-sm text-zinc-300 font-semibold">Chargement de votre réservation {bookingCode}...</p>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="p-8 sm:p-10 rounded-2xl border border-zinc-800 bg-zinc-950/90 text-center space-y-4">
        <XCircle className="w-10 h-10 mx-auto text-red-500" />
        <h1 className="text-xl font-black text-white">Réservation introuvable</h1>
        <p className="text-sm text-zinc-400 max-w-md mx-auto">
          Aucune réservation trouvée pour le code <span className="font-mono font-bold text-white">{bookingCode || '—'}</span>.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <a href="/" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-500 transition">
            <ArrowLeft className="w-4 h-4" /> Retour à l&apos;accueil
          </a>
          <a href="tel:+33562960217" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border border-zinc-700 text-zinc-200 hover:bg-zinc-900 transition">
            <PhoneCall className="w-4 h-4 text-red-400" /> 05 62 96 02 17
          </a>
        </div>
      </div>
    );
  }

  const badge = STATUS_BADGES[booking.paymentStatus] || STATUS_BADGES.unpaid;
  const alreadyRescheduled = (booking.rescheduleCount ?? 0) >= 1;
  const rescheduledAtLabel = formatDateTimeFr(booking.rescheduledAt);

  const handleRescheduledSuccess = async (serverMessage: string) => {
    setActionError(null);
    await laserStore.refreshBookingsFromSupabase();
    const refreshed = await laserStore.fetchBookingByRef(bookingCode);
    if (refreshed) {
      setBooking(refreshed);
    }
    setRescheduleSuccess(serverMessage);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <a href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition">
          <ArrowLeft className="w-4 h-4" /> Retour au site
        </a>
        <span className="text-[11px] font-mono text-zinc-500">Portail Client · Laser Quest Tarbes</span>
      </div>

      {paymentBanner === 'success' && (
        <div className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-sm text-emerald-200">
            <div className="font-bold">Paiement confirmé !</div>
            <p className="text-xs text-emerald-300/90 mt-0.5">
              Merci pour votre règlement. Pensez à arriver 15 minutes avant le début de la session.
            </p>
          </div>
        </div>
      )}

      {paymentBanner === 'cancelled' && (
        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-200">
            <div className="font-bold">Paiement annulé</div>
            <p className="text-xs text-amber-300/90 mt-0.5">
              Aucun montant n&apos;a été débité. Vous pouvez relancer le règlement ci-dessous.
            </p>
          </div>
        </div>
      )}

      {rescheduleSuccess && (
        <div className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-xs font-semibold text-emerald-200">{rescheduleSuccess}</p>
        </div>
      )}

      <div className="rounded-3xl border border-zinc-800 bg-zinc-950/95 p-5 sm:p-7 shadow-2xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-zinc-800">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-red-500">Code de réservation</div>
            <h1 className="text-3xl sm:text-4xl font-black font-mono tracking-wider text-white mt-0.5">{booking.bookingRef}</h1>
            <p className="text-xs text-zinc-400 mt-1">Au nom de <strong className="text-zinc-200">{booking.customerName}</strong></p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {alreadyRescheduled && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                title={rescheduledAtLabel ? `Replanifiée le ${rescheduledAtLabel}` : undefined}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Séance déjà replanifiée{rescheduledAtLabel ? ` · ${rescheduledAtLabel}` : ''}
              </span>
            )}
            <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold border" style={{ backgroundColor: badge.bg, color: badge.color, borderColor: badge.border }}>
              {badge.label}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="p-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 flex items-start gap-3">
            <Calendar className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] uppercase font-semibold text-zinc-400">Date &amp; Heure</div>
              <div className="text-sm font-bold text-white capitalize">{formatDateFr(booking.date)}</div>
              <div className="text-sm font-mono font-bold text-red-400 mt-0.5">{booking.timeSlot}</div>
            </div>
          </div>
          <div className="p-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] uppercase font-semibold text-zinc-400">Formule &amp; Participants</div>
              <div className="text-sm font-bold text-white">{booking.formulaName}</div>
              <div className="text-xs text-zinc-300 mt-0.5 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-zinc-400" />
                {booking.playersCount} joueur{booking.playersCount > 1 ? 's' : ''}
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-zinc-800 bg-zinc-900/50 space-y-2.5 text-sm">
          {booking.voucherCode && (booking.voucherDiscountTtc ?? 0) > 0 && (
            <>
              {typeof booking.subtotalAmountTtc === 'number' && booking.subtotalAmountTtc > 0 && (
                <div className="flex items-center justify-between text-zinc-400">
                  <span>Sous-total TTC</span>
                  <span className="font-mono font-semibold text-zinc-200">{formatEuro(booking.subtotalAmountTtc)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-emerald-400">
                <span>Bon / Code promo appliqué ({booking.voucherCode})</span>
                <span className="font-mono font-bold">-{formatEuro(booking.voucherDiscountTtc ?? 0)} TTC</span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between text-zinc-300">
            <span>
              {booking.voucherCode && (booking.voucherDiscountTtc ?? 0) > 0
                ? 'Total net TTC'
                : 'Montant total TTC'}
            </span>
            <span className="font-mono font-bold text-white">{formatEuro(booking.totalAmount)}</span>
          </div>
          <div className="flex items-center justify-between text-zinc-300">
            <span>Montant déjà payé</span>
            <span className="font-mono font-bold text-emerald-400">{formatEuro(booking.paidAmount)}</span>
          </div>
          <div className="pt-2.5 border-t border-zinc-800 flex items-baseline justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Reste à payer</span>
            <span className="text-2xl font-black font-mono text-white">{formatEuro(remainingAmount)}</span>
          </div>
        </div>

        {remainingAmount > 0 && booking.paymentStatus !== 'cancelled' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {depositDue > 0 && (
                <button
                  type="button"
                  disabled={payingMode !== null}
                  onClick={() => handleCheckout('deposit')}
                  className="w-full py-3.5 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-red-600 hover:bg-red-500 text-white transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4" />
                  {payingMode === 'deposit' ? 'Redirection...' : `Payer l'acompte (${formatEuro(depositDue)})`}
                </button>
              )}
              <button
                type="button"
                disabled={payingMode !== null}
                onClick={() => handleCheckout('full')}
                className={`w-full py-3.5 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 ${
                  depositDue > 0 ? 'border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-white' : 'sm:col-span-2 bg-red-600 hover:bg-red-500 text-white'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                {payingMode === 'full'
                  ? 'Redirection...'
                  : booking.paidAmount > 0
                  ? `Payer le solde (${formatEuro(remainingAmount)})`
                  : `Payer la totalité (${formatEuro(remainingAmount)})`}
              </button>
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
              <Shield className="w-3.5 h-3.5 text-red-400" />
              <span>Paiement sécurisé via Stripe Checkout (CB, Apple Pay, Google Pay)</span>
            </div>
          </div>
        )}

        {actionError && (
          <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs font-semibold text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{actionError}</span>
          </div>
        )}

        {rescheduleEligibility && (
          <ReservationReschedulePanel
            booking={booking}
            allBookings={allBookings}
            arenaConfig={arenaConfig}
            blockedDates={blockedDates}
            eligibility={rescheduleEligibility}
            onRescheduled={handleRescheduledSuccess}
            onError={(msg) => setActionError(msg || null)}
          />
        )}

        <div className="p-3.5 rounded-xl border border-zinc-800/80 bg-zinc-900/40 flex items-start gap-2.5 text-[11px] leading-relaxed text-zinc-400">
          <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
          <p>
            Conformément à l&apos;article L221-28 (12°) du Code de la consommation, les prestations
            de loisirs à date déterminée ne bénéficient pas du droit de rétractation de 14 jours.
            La replanification autonome est offerte 1 fois jusqu&apos;à 48 h avant la séance, à tarif
            identique.{' '}
            <a
              href="/mentions-legales#cgv"
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-zinc-300 hover:text-white transition"
            >
              Consulter les CGV
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};
