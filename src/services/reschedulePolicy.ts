import type { RescheduleEligibilityResult, ReschedulePolicyConfig } from '../types';

/**
 * Règles métier pures d'éligibilité à la replanification client autonome.
 *
 * Rappel juridique & fiscal :
 * - Conformément à l'art. L221-28 (12°) du Code de la consommation, les activités de loisirs
 *   fournies à une date déterminée ne bénéficient pas du droit de rétractation de 14 jours ;
 *   la replanification autonome est une souplesse commerciale encadrée par les CGV
 *   (à faire valider par l'expert-comptable si un changement de tarif devait être ajouté ultérieurement).
 * - Replanification strictement à ISO-TARIF (même formule, même nombre de joueurs, mêmes lignes
 *   `items` et même montant TTC `unitPriceTtc`) : zéro changement de ventilation TVA
 *   (`HT = TTC / (1 + TVA/100)`), zéro impact Hiboutik NF525, zéro remboursement, zéro « avoir »
 *   (un paiement partiel reste toujours un « acompte »).
 *
 * Module pur sans dépendance réseau ni Node-only (partagé serveur + UI Lot 2/2).
 */

export const DEFAULT_RESCHEDULE_POLICY: ReschedulePolicyConfig = {
  minHoursBefore: 48,
  maxReschedules: 1,
};

export const ALLOWED_RESCHEDULE_PAYMENT_STATUSES = ['deposit_paid', 'paid'] as const;
export const MIN_NEW_SLOT_LEAD_HOURS = 2;
export const RESCHEDULE_SLOT_STEP_MINUTES = 30;
export const PARIS_TIMEZONE = 'Europe/Paris';

const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_REGEX = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export interface EvaluateRescheduleEligibilityParams {
  paymentStatus: string;
  currentDate: string; // YYYY-MM-DD
  currentStartTime: string; // HH:mm ou HH:mm:ss
  rescheduleCount?: number | null;
  newDate?: string; // YYYY-MM-DD (optionnel côté UI)
  newStartTime?: string; // HH:mm (optionnel côté UI)
  now?: Date;
  policy?: Partial<ReschedulePolicyConfig>;
}

export function normalizeTimeSlot(timeStr: string): string | null {
  if (typeof timeStr !== 'string') return null;
  const match = TIME_REGEX.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] !== undefined ? Number(match[3]) : 0;
  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    Number.isNaN(seconds) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59 ||
    seconds < 0 ||
    seconds > 59
  ) {
    return null;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function isValidDateString(dateStr: string): boolean {
  if (typeof dateStr !== 'string') return false;
  const match = DATE_REGEX.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

export function isAlignedToRescheduleStep(timeStr: string): boolean {
  const normalized = normalizeTimeSlot(timeStr);
  if (!normalized) return false;
  const minutes = Number(normalized.slice(3, 5));
  return minutes % RESCHEDULE_SLOT_STEP_MINUTES === 0;
}

export function timeSlotToMinutes(timeStr: string): number | null {
  const normalized = normalizeTimeSlot(timeStr);
  if (!normalized) return null;
  return Number(normalized.slice(0, 2)) * 60 + Number(normalized.slice(3, 5));
}

export function minutesToTimeSlot(totalMinutes: number): string {
  const normalized = ((Math.floor(totalMinutes) % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function getParisParts(utcMs: number) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: PARIS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const map: Record<string, number> = {};
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') map[part.type] = Number(part.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

export function parseParisDateTime(dateStr: string, timeStr: string): Date | null {
  if (!isValidDateString(dateStr)) return null;
  const normalizedTime = normalizeTimeSlot(timeStr);
  if (!normalizedTime) return null;

  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const [hour, minute] = normalizedTime.split(':').map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);

  try {
    const p1 = getParisParts(wallAsUtc);
    const offset1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second) - wallAsUtc;
    const refinedUtc = wallAsUtc - offset1;
    const p2 = getParisParts(refinedUtc);
    const offset2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second) - refinedUtc;
    return new Date(wallAsUtc - offset2);
  } catch {
    return new Date(year, month - 1, day, hour, minute, 0);
  }
}

export function evaluateRescheduleEligibility(
  params: EvaluateRescheduleEligibilityParams
): RescheduleEligibilityResult {
  const minHoursBefore =
    typeof params.policy?.minHoursBefore === 'number' &&
    Number.isFinite(params.policy.minHoursBefore) &&
    params.policy.minHoursBefore >= 0
      ? params.policy.minHoursBefore
      : DEFAULT_RESCHEDULE_POLICY.minHoursBefore;

  const maxReschedules =
    typeof params.policy?.maxReschedules === 'number' &&
    Number.isFinite(params.policy.maxReschedules) &&
    params.policy.maxReschedules >= 0
      ? Math.floor(params.policy.maxReschedules)
      : DEFAULT_RESCHEDULE_POLICY.maxReschedules;

  const currentCount = Math.max(0, Math.floor(Number(params.rescheduleCount ?? 0) || 0));
  const remainingReschedules = Math.max(0, maxReschedules - currentCount);
  const now =
    params.now instanceof Date && !Number.isNaN(params.now.getTime()) ? params.now : new Date();

  const currentStartDate = parseParisDateTime(params.currentDate, params.currentStartTime);
  const deadlineDate = currentStartDate
    ? new Date(currentStartDate.getTime() - minHoursBefore * 60 * 60 * 1000)
    : null;
  const deadlineIso = deadlineDate ? deadlineDate.toISOString() : undefined;

  // 1. Statut paiement autorisé : 'deposit_paid' ou 'paid' uniquement
  const normalizedStatus = (params.paymentStatus || '').trim().toLowerCase();
  const isStatusAllowed = (ALLOWED_RESCHEDULE_PAYMENT_STATUSES as readonly string[]).includes(
    normalizedStatus
  );

  if (!isStatusAllowed) {
    let reason =
      "Seules les réservations avec acompte réglé ou soldées peuvent être replanifiées en ligne.";
    if (normalizedStatus === 'cancelled') {
      reason = 'Cette réservation a été annulée et ne peut pas être replanifiée.';
    } else if (normalizedStatus === 'refunded') {
      reason = 'Cette réservation a été remboursée et ne peut pas être replanifiée.';
    } else if (normalizedStatus === 'expired') {
      reason = 'Cette réservation a expiré et ne peut pas être replanifiée.';
    }
    return { eligible: false, reason, deadlineIso, remainingReschedules };
  }

  // 2. Quota de replanifications
  if (currentCount >= maxReschedules) {
    return {
      eligible: false,
      reason:
        maxReschedules <= 1
          ? 'Cette réservation a déjà été replanifiée une fois (limite atteinte). Contactez-nous par téléphone pour toute demande exceptionnelle.'
          : `Cette réservation a déjà atteint la limite de ${maxReschedules} replanifications autorisées. Contactez-nous par téléphone pour toute demande exceptionnelle.`,
      deadlineIso,
      remainingReschedules: 0,
    };
  }

  // 3. Validité et délai minimal avant la séance initiale
  if (!currentStartDate || !deadlineDate) {
    return {
      eligible: false,
      reason: 'La date ou l’horaire de la séance initiale est invalide.',
      remainingReschedules,
    };
  }

  if (currentStartDate.getTime() <= now.getTime()) {
    return {
      eligible: false,
      reason: 'La séance initiale est déjà passée ou en cours et ne peut plus être replanifiée.',
      deadlineIso,
      remainingReschedules,
    };
  }

  if (now.getTime() > deadlineDate.getTime()) {
    return {
      eligible: false,
      reason: `La replanification en ligne n'est plus possible à moins de ${minHoursBefore} heures du début de la séance. Merci de nous contacter par téléphone.`,
      deadlineIso,
      remainingReschedules,
    };
  }

  // 4. Validation du nouveau créneau si fourni
  if (params.newDate !== undefined || params.newStartTime !== undefined) {
    const newDate = (params.newDate || '').trim();
    const rawNewStartTime = (params.newStartTime || '').trim();

    if (!isValidDateString(newDate)) {
      return {
        eligible: false,
        reason: 'La nouvelle date doit être valide et au format AAAA-MM-JJ.',
        deadlineIso,
        remainingReschedules,
      };
    }

    const normalizedNewTime = normalizeTimeSlot(rawNewStartTime);
    if (!normalizedNewTime) {
      return {
        eligible: false,
        reason: 'Le nouvel horaire doit être au format HH:mm (ex. 14:30).',
        deadlineIso,
        remainingReschedules,
      };
    }

    if (!isAlignedToRescheduleStep(normalizedNewTime)) {
      return {
        eligible: false,
        reason:
          'Le nouvel horaire doit être aligné sur un pas de 30 minutes (ex. 14:00 ou 14:30).',
        deadlineIso,
        remainingReschedules,
      };
    }

    const normalizedCurrentTime = normalizeTimeSlot(params.currentStartTime);
    if (newDate === params.currentDate.trim() && normalizedNewTime === normalizedCurrentTime) {
      return {
        eligible: false,
        reason: 'Le nouveau créneau choisi est identique à votre créneau actuel.',
        deadlineIso,
        remainingReschedules,
      };
    }

    const newStartDate = parseParisDateTime(newDate, normalizedNewTime);
    if (!newStartDate) {
      return {
        eligible: false,
        reason: 'Le nouveau créneau demandé est invalide.',
        deadlineIso,
        remainingReschedules,
      };
    }

    const minAllowedNewSlotMs = now.getTime() + MIN_NEW_SLOT_LEAD_HOURS * 60 * 60 * 1000;
    if (newStartDate.getTime() < minAllowedNewSlotMs) {
      return {
        eligible: false,
        reason: `Le nouveau créneau doit se situer au moins ${MIN_NEW_SLOT_LEAD_HOURS} heures dans le futur.`,
        deadlineIso,
        remainingReschedules,
      };
    }
  }

  return { eligible: true, deadlineIso, remainingReschedules };
}
