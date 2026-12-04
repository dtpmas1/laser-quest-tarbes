import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Mail, PhoneCall } from 'lucide-react';
import type {
  ArenaConfig,
  BookingRecord,
  RescheduleEligibilityResult,
  TimeSlot,
} from '../types';
import { laserStore, generateDailySlots } from '../services/store';
import {
  DEFAULT_RESCHEDULE_POLICY,
  MIN_NEW_SLOT_LEAD_HOURS,
  isAlignedToRescheduleStep,
  parseParisDateTime,
} from '../services/reschedulePolicy';

interface Props {
  booking: BookingRecord;
  allBookings: BookingRecord[];
  arenaConfig: ArenaConfig;
  blockedDates: string[];
  eligibility: RescheduleEligibilityResult;
  onRescheduled: (message: string) => Promise<void> | void;
  onError: (msg: string) => void;
}

const SERVER_ARENA_MAX_CAPACITY = 25;

function formatDateTimeFr(isoStr: string | null | undefined): string | null {
  if (!isoStr) return null;
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ReservationReschedulePanel: React.FC<Props> = ({
  booking,
  allBookings,
  arenaConfig,
  blockedDates,
  eligibility,
  onRescheduled,
  onError,
}) => {
  const [open, setOpen] = useState(false);
  const [newDate, setNewDate] = useState(booking.date);
  const [newTimeSlot, setNewTimeSlot] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const alreadyRescheduled = (booking.rescheduleCount ?? 0) >= 1;
  const deadlineLabel = formatDateTimeFr(eligibility.deadlineIso);
  const rescheduledAtLabel = formatDateTimeFr(booking.rescheduledAt);

  const nextDays = useMemo(() => {
    return Array.from({ length: 31 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      return {
        dateStr,
        label: d.toLocaleDateString('fr-FR', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }),
      };
    });
  }, []);

  const candidateSlots: TimeSlot[] = useMemo(() => {
    if (!open) return [];
    const others = allBookings.filter((b) => b.bookingRef !== booking.bookingRef);
    const blockedSlots = laserStore.getBlockedSlotsForDate(newDate);
    const rawSlots = generateDailySlots(
      newDate,
      arenaConfig,
      others,
      blockedSlots,
      blockedDates.includes(newDate)
    );
    const minFutureMs = Date.now() + MIN_NEW_SLOT_LEAD_HOURS * 60 * 60 * 1000;

    return rawSlots.filter((slot) => {
      if (!isAlignedToRescheduleStep(slot.startTime)) return false;
      if (newDate === booking.date && slot.startTime === booking.timeSlot) return false;
      const slotDate = parseParisDateTime(newDate, slot.startTime);
      if (!slotDate || slotDate.getTime() < minFutureMs) return false;
      return true;
    });
  }, [open, allBookings, booking.bookingRef, booking.date, booking.timeSlot, newDate, arenaConfig, blockedDates]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onError('');

    const trimmedEmail = customerEmail.trim();
    if (!newDate || !newTimeSlot) {
      setLocalError('Veuillez sélectionner une nouvelle date et un nouvel horaire.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Veuillez confirmer votre adresse email de réservation.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/bookings/reschedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingCode: booking.bookingRef,
          customerEmail: trimmedEmail,
          newDate,
          newStartTime: newTimeSlot,
          reason: reason.trim() || undefined,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        let errMessage = data.error;
        if (!errMessage) {
          if (response.status === 400) errMessage = 'Informations invalides ou incomplètes.';
          else if (response.status === 403)
            errMessage = "L'adresse email saisie ne correspond pas à cette réservation.";
          else if (response.status === 409)
            errMessage = 'Ce créneau ou cette réservation ne peut pas être replanifié.';
          else if (response.status === 503)
            errMessage = 'Service de replanification momentanément indisponible. Contactez le 05 62 96 02 17.';
          else errMessage = 'Impossible de replanifier votre séance pour le moment.';
        }
        setLocalError(errMessage);
        onError(errMessage);
        return;
      }

      setOpen(false);
      setNewTimeSlot('');
      setReason('');
      setLocalError(null);

      const confirmation =
        data.message ||
        `Votre réservation a bien été replanifiée au ${newDate} à ${newTimeSlot}. Le montant TTC ainsi que votre acompte ou paiement restent strictement inchangés.`;
      await onRescheduled(confirmation);
    } catch {
      const msg =
        'Impossible de contacter le serveur de replanification. Veuillez réessayer ou appeler le 05 62 96 02 17.';
      setLocalError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-4 border-t border-zinc-800 space-y-3">
      {eligibility.eligible ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-red-500" /> Besoin de changer d&apos;horaire ?
              </h2>
              <p className="text-xs text-zinc-400">
                Replanification autonome gratuite à tarif identique (
                <strong className="text-zinc-200">
                  {eligibility.remainingReschedules} restante
                  {eligibility.remainingReschedules > 1 ? 's' : ''} /{' '}
                  {DEFAULT_RESCHEDULE_POLICY.maxReschedules} max
                </strong>
                ){deadlineLabel ? ` — possible jusqu'au ${deadlineLabel}` : ''}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen((v) => !v);
                setNewTimeSlot('');
                setLocalError(null);
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-white cursor-pointer transition"
            >
              {open ? 'Fermer' : 'Déplacer mon créneau'}
            </button>
          </div>

          {open && (
            <form
              onSubmit={handleConfirm}
              className="p-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 space-y-4"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-300">1. Nouvelle date</label>
                <select
                  value={newDate}
                  onChange={(e) => {
                    setNewDate(e.target.value);
                    setNewTimeSlot('');
                    setLocalError(null);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-700 bg-zinc-950 text-sm text-white"
                >
                  {nextDays.map((d) => (
                    <option
                      key={d.dateStr}
                      value={d.dateStr}
                      disabled={blockedDates.includes(d.dateStr)}
                    >
                      {d.label} {blockedDates.includes(d.dateStr) ? '(Fermé)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-300">
                  2. Créneau disponible — pas de 30 min ({booking.playersCount} joueur
                  {booking.playersCount > 1 ? 's' : ''})
                </label>
                {candidateSlots.length === 0 ? (
                  <p className="text-xs text-zinc-400 p-3 rounded-xl border border-zinc-800 bg-zinc-950/60">
                    Aucun créneau futur disponible à cette date. Choisissez une autre date.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-44 overflow-y-auto">
                    {candidateSlots.map((slot) => {
                      const effectiveMax = Math.min(slot.maxVests, SERVER_ARENA_MAX_CAPACITY);
                      const left = Math.max(0, effectiveMax - slot.bookedVests);
                      const disabled = slot.status === 'closed' || left < booking.playersCount;
                      const active = newTimeSlot === slot.startTime;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setNewTimeSlot(slot.startTime);
                            setLocalError(null);
                          }}
                          className="py-2 px-2 rounded-xl border text-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          style={{
                            backgroundColor: active ? '#ef4444' : '#09090b',
                            borderColor: active ? '#ef4444' : '#27272a',
                            color: '#ffffff',
                          }}
                        >
                          <div className="text-xs font-mono font-bold">{slot.startTime}</div>
                          <div className="text-[10px] font-mono opacity-75">
                            {slot.status === 'closed' ? 'Fermé' : `${left} pl.`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                    <Mail className="w-3.5 h-3.5 text-red-400" />
                    3. Confirmez votre email de réservation *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="email@exemple.fr"
                    value={customerEmail}
                    onChange={(e) => {
                      setCustomerEmail(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-700 bg-zinc-950 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-300">
                    4. Motif (facultatif)
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="Ex. imprévu d'horaire..."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-700 bg-zinc-950 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {localError && (
                <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs font-semibold text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{localError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-zinc-400">
                  Même formule, même nombre de joueurs : montant TTC et acompte/paiement inchangés.
                </span>
                <button
                  type="submit"
                  disabled={!newTimeSlot || !customerEmail.trim() || saving}
                  className="px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-red-600 hover:bg-red-500 text-white cursor-pointer disabled:opacity-40 transition"
                >
                  {saving ? 'Validation en cours...' : 'Confirmer le nouveau créneau'}
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/50 space-y-2">
          {alreadyRescheduled && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <CheckCircle2 className="w-3 h-3" /> Séance déjà replanifiée
              </span>
              {rescheduledAtLabel && (
                <span className="text-[11px] text-zinc-400">le {rescheduledAtLabel}</span>
              )}
            </div>
          )}
          <p className="text-xs text-zinc-300 leading-relaxed">
            {eligibility.reason ||
              'La replanification en ligne n’est pas disponible pour cette réservation.'}
          </p>
          <a
            href="tel:+33562960217"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-red-400 hover:text-red-300 transition"
          >
            <PhoneCall className="w-3.5 h-3.5" /> Contacter Laser Quest Tarbes : 05 62 96 02 17
          </a>
        </div>
      )}
    </div>
  );
};
