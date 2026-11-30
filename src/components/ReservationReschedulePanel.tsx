import React, { useMemo, useState } from 'react';
import { Clock, Info } from 'lucide-react';
import type { ArenaConfig, BookingRecord, TimeSlot } from '../types';
import { laserStore, generateDailySlots } from '../services/store';

interface Props {
  booking: BookingRecord;
  allBookings: BookingRecord[];
  arenaConfig: ArenaConfig;
  blockedDates: string[];
  canReschedule: boolean;
  onRescheduled: (updated: BookingRecord, newDate: string, newTimeSlot: string) => void;
  onError: (msg: string) => void;
}

export const ReservationReschedulePanel: React.FC<Props> = ({
  booking, allBookings, arenaConfig, blockedDates, canReschedule, onRescheduled, onError,
}) => {
  const [open, setOpen] = useState(false);
  const [newDate, setNewDate] = useState(booking.date);
  const [newTimeSlot, setNewTimeSlot] = useState('');
  const [saving, setSaving] = useState(false);

  const nextDays = useMemo(() => {
    return Array.from({ length: 30 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        dateStr,
        label: d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }),
      };
    });
  }, []);

  const candidateSlots: TimeSlot[] = useMemo(() => {
    if (!open) return [];
    const others = allBookings.filter((b) => b.bookingRef !== booking.bookingRef);
    const blockedSlots = laserStore.getBlockedSlotsForDate(newDate);
    return generateDailySlots(newDate, arenaConfig, others, blockedSlots, blockedDates.includes(newDate));
  }, [open, allBookings, booking.bookingRef, newDate, arenaConfig, blockedDates]);

  const handleConfirm = async () => {
    if (!newDate || !newTimeSlot) return;
    setSaving(true);
    try {
      const updated = await laserStore.rescheduleBooking(booking.bookingRef, newDate, newTimeSlot);
      if (updated) {
        setOpen(false);
        onRescheduled(updated, newDate, newTimeSlot);
      } else {
        onError('Impossible de modifier le créneau pour le moment.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-4 border-t border-zinc-800 space-y-3">
      {canReschedule ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-red-500" /> Besoin de changer d&apos;horaire ?
              </h2>
              <p className="text-xs text-zinc-400">
                Modification gratuite jusqu&apos;à 24h avant votre session.
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setOpen((v) => !v); setNewTimeSlot(''); }}
              className="px-4 py-2 rounded-xl text-xs font-bold border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-white cursor-pointer transition"
            >
              {open ? 'Fermer' : 'Déplacer mon créneau'}
            </button>
          </div>

          {open && (
            <div className="p-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-300">1. Nouvelle date</label>
                <select
                  value={newDate}
                  onChange={(e) => { setNewDate(e.target.value); setNewTimeSlot(''); }}
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-700 bg-zinc-950 text-sm text-white"
                >
                  {nextDays.map((d) => (
                    <option key={d.dateStr} value={d.dateStr} disabled={blockedDates.includes(d.dateStr)}>
                      {d.label} {blockedDates.includes(d.dateStr) ? '(Fermé)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-300">
                  2. Créneau disponible ({booking.playersCount} joueurs)
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-44 overflow-y-auto">
                  {candidateSlots.map((slot) => {
                    const left = Math.max(0, slot.maxVests - slot.bookedVests);
                    const disabled = slot.status === 'closed' || left < booking.playersCount;
                    const active = newTimeSlot === slot.startTime;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setNewTimeSlot(slot.startTime)}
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
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!newTimeSlot || saving}
                  onClick={handleConfirm}
                  className="px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-red-600 hover:bg-red-500 text-white cursor-pointer disabled:opacity-40 transition"
                >
                  {saving ? 'Enregistrement...' : 'Confirmer le nouveau créneau'}
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="text-xs text-zinc-400">
          {booking.paymentStatus === 'cancelled'
            ? 'Cette réservation est annulée et ne peut plus être déplacée.'
            : 'Session dans moins de 24h : modification en ligne indisponible. Appelez le 05 62 96 02 17.'}
        </div>
      )}
      <div className="p-3.5 rounded-xl border border-zinc-800/80 bg-zinc-900/40 flex items-start gap-2.5 text-[11px] leading-relaxed text-zinc-400">
        <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
        <p>
          <strong className="text-zinc-300">CGV :</strong> Report possible jusqu&apos;à{' '}
          <strong>24h avant la session</strong>. Conformément à l&apos;
          <strong>article L221-28 du Code de la consommation</strong>, aucun droit de rétractation
          ne s&apos;applique aux activités de loisirs fournies à une date déterminée.
        </p>
      </div>
    </div>
  );
};
