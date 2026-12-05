import type {
  VoucherDiscountType,
  VoucherKind,
  VoucherRecord,
  VoucherValidationResult,
} from '../types';
import { roundCurrency } from './vat';

/**
 * Logique métier pure pour bons cadeaux, bons CE et codes promo (zéro dépendance réseau / Node-only).
 *
 * CONFORMITÉ FISCALE FRANCE :
 * - Tous les montants sont en TTC (`orderTotalTtc`, `appliedAmountTtc`, `finalTotalTtc`,
 *   `initialAmountTtc`, `remainingAmountTtc`, `minOrderTtc`).
 * - Conversion comptable : HT = TTC / (1 + TVA / 100).
 * - Distinguer BUU (`buu`, TVA exigible à l'émission), BUM (`bum`, TVA exigible à l'utilisation)
 *   et remise commerciale (`commercial_discount`) — paramétrage définitif à valider par l'expert-comptable.
 */

/** Normalise un code bon / promo : trim, majuscules, suppression des espaces parasites. */
export function normalizeVoucherCode(code: string): string {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

/** Indique si le bon suit un solde TTC consommable partiellement ou totalement. */
export function isBalanceTrackedVoucher(
  voucher: Pick<VoucherRecord, 'voucherKind' | 'discountType'>
): boolean {
  return (
    voucher.discountType === 'fixed_ttc' &&
    (voucher.voucherKind === 'gift_voucher' || voucher.voucherKind === 'ce_voucher')
  );
}

/** Infère le type de réduction par défaut selon le type de bon. */
export function resolveDefaultDiscountType(voucherKind: VoucherKind): VoucherDiscountType {
  return voucherKind === 'promo_percent' ? 'percent' : 'fixed_ttc';
}

function formatEur(amountTtc: number): string {
  const safe = roundCurrency(Math.max(0, amountTtc));
  return `${safe.toFixed(2).replace('.', ',')} €`;
}

function formatDateFr(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

/** Génère un libellé commercial lisible côté client si `label` n'est pas renseigné. */
export function formatVoucherDisplayLabel(
  voucher: Pick<
    VoucherRecord,
    'label' | 'voucherKind' | 'discountType' | 'discountValue' | 'initialAmountTtc'
  >
): string {
  if (typeof voucher.label === 'string' && voucher.label.trim().length > 0) {
    return voucher.label.trim();
  }
  if (voucher.discountType === 'percent') {
    const pct = roundCurrency(Math.max(0, Math.min(100, voucher.discountValue)));
    return `Code promo -${pct} %`;
  }
  const amountTtc = voucher.initialAmountTtc > 0 ? voucher.initialAmountTtc : voucher.discountValue;
  if (voucher.voucherKind === 'gift_voucher') return `Bon cadeau ${formatEur(amountTtc)} TTC`;
  if (voucher.voucherKind === 'ce_voucher') return `Bon CE ${formatEur(amountTtc)} TTC`;
  return `Code promo -${formatEur(amountTtc)} TTC`;
}


/**
 * Évalue l'éligibilité et le montant TTC applicable d'un bon sur une commande donnée.
 * Fonction pure : ne modifie pas `voucher`.
 */
export function evaluateVoucherApplication(
  voucher: VoucherRecord,
  orderTotalTtc: number,
  now: Date = new Date()
): VoucherValidationResult {
  const normalizedCode = normalizeVoucherCode(voucher.code);
  const safeOrderTotalTtc = roundCurrency(
    Math.max(0, Number.isFinite(orderTotalTtc) ? orderTotalTtc : 0)
  );
  const displayLabel = formatVoucherDisplayLabel(voucher);

  const reject = (message: string): VoucherValidationResult => ({
    valid: false,
    code: normalizedCode,
    label: displayLabel,
    voucherKind: voucher.voucherKind,
    appliedAmountTtc: 0,
    finalTotalTtc: safeOrderTotalTtc,
    message,
  });

  if (!voucher.isActive) {
    return reject("Ce code n'est plus actif.");
  }
  if (voucher.status === 'expired') {
    return reject('Ce bon est expiré.');
  }

  const nowMs = now.getTime();
  if (voucher.validFrom) {
    const validFromDate = new Date(voucher.validFrom);
    if (!Number.isNaN(validFromDate.getTime()) && nowMs < validFromDate.getTime()) {
      return reject(
        `Ce bon n'est pas encore actif (valable à partir du ${formatDateFr(validFromDate)}).`
      );
    }
  }
  if (voucher.expiresAt) {
    const expiresDate = new Date(voucher.expiresAt);
    if (!Number.isNaN(expiresDate.getTime()) && nowMs > expiresDate.getTime()) {
      return reject('Ce bon est expiré.');
    }
  }

  if (voucher.usesCount >= voucher.maxUses) {
    return reject("Ce bon a atteint son nombre maximum d'utilisations.");
  }

  const balanceTracked = isBalanceTrackedVoucher(voucher);
  const remainingAmountTtc = roundCurrency(Math.max(0, Number(voucher.remainingAmountTtc) || 0));
  if (balanceTracked && remainingAmountTtc <= 0) {
    return reject('Le solde de ce bon est épuisé.');
  }

  const minOrderTtc = roundCurrency(Math.max(0, Number(voucher.minOrderTtc) || 0));
  if (safeOrderTotalTtc < minOrderTtc) {
    return reject(
      `Ce bon nécessite un montant minimum de commande de ${formatEur(minOrderTtc)} TTC.`
    );
  }

  let rawDiscountTtc = 0;
  if (voucher.discountType === 'percent') {
    const percent = Math.min(100, Math.max(0, Number(voucher.discountValue) || 0));
    if (percent <= 0) return reject('Ce code promo ne comporte aucune remise applicable.');
    rawDiscountTtc = roundCurrency((safeOrderTotalTtc * percent) / 100);
  } else if (balanceTracked) {
    rawDiscountTtc = remainingAmountTtc;
  } else {
    const fixedValue = roundCurrency(Math.max(0, Number(voucher.discountValue) || 0));
    rawDiscountTtc = fixedValue > 0 ? fixedValue : remainingAmountTtc;
    if (rawDiscountTtc <= 0) return reject('Le montant de ce bon est nul ou épuisé.');
  }

  const appliedAmountTtc = roundCurrency(Math.min(safeOrderTotalTtc, Math.max(0, rawDiscountTtc)));
  const finalTotalTtc = roundCurrency(Math.max(0, safeOrderTotalTtc - appliedAmountTtc));
  const remainingAfterUseTtc = balanceTracked
    ? roundCurrency(Math.max(0, remainingAmountTtc - appliedAmountTtc))
    : undefined;

  const message =
    appliedAmountTtc > 0
      ? `Bon appliqué : -${formatEur(appliedAmountTtc)} TTC.`
      : 'Bon valide (aucune réduction applicable sur un montant nul).';

  return {
    valid: true,
    code: normalizedCode,
    label: displayLabel,
    voucherKind: voucher.voucherKind,
    appliedAmountTtc,
    finalTotalTtc,
    ...(remainingAfterUseTtc !== undefined ? { remainingAfterUseTtc } : {}),
    message,
  };
}
