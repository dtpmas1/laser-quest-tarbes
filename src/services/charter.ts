import type { CharterLowOccupancySlot } from '../types';
import {
  isValidDateString,
  minutesToTimeSlot,
  normalizeTimeSlot,
  PARIS_TIMEZONE,
  timeSlotToMinutes,
} from './reschedulePolicy';
import { roundCurrency } from './vat';

/**
 * Service métier pur — Mode Charter (Laser Quest Tarbes)
 * - Zéro dépendance réseau / Node-only (importable client & serveur).
 * - Conformité RGPD (art. L34-5 CPCE) : mention de désinscription incluse.
 * - Montants en TTC (HT = TTC / (1 + TVA/100)) — paramétrage fiscal/Hiboutik définitif à valider par l'expert-comptable.
 */

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INACTIVE_BOOKING_STATUSES = new Set(['cancelled', 'expired', 'refunded']);
const EXPIRABLE_PENDING_STATUSES = new Set(['pending', 'pending_payment', 'pending_link', 'unpaid']);

export interface CharterBookingOccupancyInput {
  date: string;
  startTime: string;
  durationMinutes?: number;
  playersCount: number;
  isExclusive?: boolean;
  paymentStatus?: string;
  expiresAt?: string | null;
}

export interface DetectLowOccupancySlotsParams {
  bookings: CharterBookingOccupancyInput[];
  fromDate: string;
  toDate: string;
  arenaCapacity?: number;
  maxOccupancyRatio?: number;
  openHours?: {
    start?: string;
    end?: string;
    stepMinutes?: number;
    slotDurationMinutes?: number;
  };
  now?: Date;
}

export interface BuildCharterOfferMessageParams {
  date: string;
  startTime: string;
  remainingSpots: number;
  promoCode?: string | null;
  offerPriceTtc?: number | null;
  bookingUrl?: string;
  unsubscribeUrl?: string;
}

export function normalizeCharterEmail(email?: string | null): string | null {
  if (typeof email !== 'string') return null;
  const cleaned = email.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || !BASIC_EMAIL_REGEX.test(cleaned)) return null;
  return cleaned;
}

export function normalizeCharterPhone(phone?: string | null): string | null {
  if (typeof phone !== 'string') return null;
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (!hasPlus && digits.length === 10 && digits.startsWith('0')) return `+33${digits.slice(1)}`;
  if (!hasPlus && digits.startsWith('00') && digits.length >= 10 && digits.length <= 17) return `+${digits.slice(2)}`;
  if (!hasPlus && digits.length === 11 && digits.startsWith('33')) return `+${digits}`;
  if (hasPlus && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

function getNowParisDateAndMinutes(now: Date): { dateStr: string; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: PARIS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
    const hour = Number.parseInt(get('hour'), 10);
    const minute = Number.parseInt(get('minute'), 10);
    if (isValidDateString(dateStr) && Number.isFinite(hour) && Number.isFinite(minute)) {
      return { dateStr, minutes: (hour % 24) * 60 + minute };
    }
  } catch {}
  return {
    dateStr: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    minutes: now.getHours() * 60 + now.getMinutes(),
  };
}

function addUtcDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function detectLowOccupancySlots(params: DetectLowOccupancySlotsParams): CharterLowOccupancySlot[] {
  const { bookings, fromDate, toDate, arenaCapacity = 30, maxOccupancyRatio = 0.3, openHours, now = new Date() } = params;
  if (!isValidDateString(fromDate) || !isValidDateString(toDate) || fromDate > toDate) return [];

  const safeCapacity = Math.max(1, Math.floor(Number(arenaCapacity) || 30));
  const safeMaxRatio = Math.max(0, Math.min(1, Number(maxOccupancyRatio)));
  const startTimeStr = normalizeTimeSlot(openHours?.start || '14:00') || '14:00';
  const endTimeStr = normalizeTimeSlot(openHours?.end || '22:00') || '22:00';
  const stepMinutes = Math.max(10, Math.floor(Number(openHours?.stepMinutes) || 30));
  const slotDuration = Math.max(10, Math.floor(Number(openHours?.slotDurationMinutes) || 20));
  const openStartMins = timeSlotToMinutes(startTimeStr) ?? 14 * 60;
  let openEndMins = timeSlotToMinutes(endTimeStr) ?? 22 * 60;
  if (openEndMins <= openStartMins) openEndMins += 24 * 60;

  const nowMs = now.getTime();
  const { dateStr: todayParis, minutes: nowParisMins } = getNowParisDateAndMinutes(now);
  const byDate = new Map<string, Array<{ startMins: number; endMins: number; playersCount: number; isExclusive: boolean }>>();

  for (const b of bookings || []) {
    if (!b || !isValidDateString(b.date) || b.date < fromDate || b.date > toDate) continue;
    const status = (b.paymentStatus || '').trim().toLowerCase();
    if (status && INACTIVE_BOOKING_STATUSES.has(status)) continue;
    if (status && EXPIRABLE_PENDING_STATUSES.has(status) && b.expiresAt) {
      const expMs = new Date(b.expiresAt).getTime();
      if (!Number.isNaN(expMs) && expMs < nowMs) continue;
    }
    const normTime = normalizeTimeSlot(String(b.startTime || ''));
    const startMins = normTime ? timeSlotToMinutes(normTime) : null;
    if (startMins === null) continue;
    const duration = Math.max(1, Math.floor(Number(b.durationMinutes) || slotDuration));
    const list = byDate.get(b.date) || [];
    list.push({ startMins, endMins: startMins + duration, playersCount: Math.max(0, Math.floor(Number(b.playersCount) || 0)), isExclusive: Boolean(b.isExclusive) });
    byDate.set(b.date, list);
  }

  const results: CharterLowOccupancySlot[] = [];
  let cursorDate = fromDate;
  for (let safety = 0; cursorDate <= toDate && safety < 90; safety++, cursorDate = addUtcDays(cursorDate, 1)) {
    if (cursorDate < todayParis) continue;
    const dayBookings = byDate.get(cursorDate) || [];
    for (let slotStart = openStartMins; slotStart + slotDuration <= openEndMins; slotStart += stepMinutes) {
      if (cursorDate === todayParis && slotStart <= nowParisMins) continue;
      const slotEnd = slotStart + slotDuration;
      let bookedPlayers = 0;
      let isExclusive = false;
      for (const item of dayBookings) {
        if (slotStart < item.endMins && item.startMins < slotEnd) {
          if (item.isExclusive) { isExclusive = true; break; }
          bookedPlayers += item.playersCount;
        }
      }
      if (isExclusive) continue;
      const cappedBooked = Math.min(safeCapacity, bookedPlayers);
      const ratio = cappedBooked / safeCapacity;
      if (ratio <= safeMaxRatio) {
        results.push({
          date: cursorDate,
          startTime: minutesToTimeSlot(slotStart),
          bookedPlayers: cappedBooked,
          remainingSpots: Math.max(0, safeCapacity - cappedBooked),
          occupancyPercent: Math.round(ratio * 100),
        });
      }
    }
  }

  return results.sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)));
}

export function buildCharterOfferMessage(params: BuildCharterOfferMessageParams): string {
  const readableDate = isValidDateString(params.date)
    ? (() => {
        const [y, m, d] = params.date.split('-').map(Number);
        return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      })()
    : params.date;
  const startTime = normalizeTimeSlot(params.startTime) || params.startTime;
  const spots = Math.max(0, Math.floor(Number(params.remainingSpots) || 0));
  const promoCode = params.promoCode?.trim().toUpperCase() || null;
  const offerPriceTtc =
    typeof params.offerPriceTtc === 'number' && Number.isFinite(params.offerPriceTtc) && params.offerPriceTtc >= 0
      ? roundCurrency(params.offerPriceTtc)
      : null;
  const bookingUrl = params.bookingUrl?.trim() || 'https://laserquest-tarbes.fr';
  const unsubscribeLine = params.unsubscribeUrl?.trim()
    ? `Pour ne plus recevoir nos alertes Mode Charter : ${params.unsubscribeUrl.trim()}`
    : 'Pour vous désinscrire des alertes Mode Charter à tout moment, répondez STOP ou utilisez le lien de désinscription dédié.';

  const lines: string[] = [
    `Laser Quest Tarbes — Alerte Mode Charter`,
    `Créneau disponible le ${readableDate} à ${startTime} (${spots} place${spots > 1 ? 's' : ''} restante${spots > 1 ? 's' : ''}).`,
  ];
  if (offerPriceTtc !== null) {
    lines.push(`Tarif flash : ${offerPriceTtc.toFixed(2).replace('.', ',')} € TTC.`);
  }
  if (promoCode) {
    lines.push(`Code promo à appliquer lors de la réservation : ${promoCode}.`);
  }
  lines.push(`Réservez vite en ligne : ${bookingUrl}`);
  lines.push(unsubscribeLine);
  return lines.join('\n');
}
