import type { OptionVatRate, VatBreakdownLine, VatBreakdownSummary } from '../types';

export interface VatComputableItem {
  unitPriceTtc: number;
  quantity?: number;
  vatRate?: number | null;
}

const ORDERED_VAT_RATES: readonly OptionVatRate[] = [20, 10, 5.5];

function normalizeVatRate(vatRate?: number | null): OptionVatRate {
  if (vatRate === 5.5) return 5.5;
  if (vatRate === 10) return 10;
  return 20;
}

/** Arrondi monétaire propre à 2 décimales (sans -0). */
export function roundCurrency(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Calcule le HT à partir du TTC : HT = TTC / (1 + TVA / 100). */
export function computeHtFromTtc(amountTtc: number, vatRate: number): number {
  if (!Number.isFinite(amountTtc) || amountTtc === 0) return 0;
  const safeRate = Number.isFinite(vatRate) && vatRate >= 0 ? vatRate : 0;
  return roundCurrency(amountTtc / (1 + safeRate / 100));
}

/**
 * Ventile les lignes TTC d'une réservation par taux de TVA (20 %, 10 %, 5,5 %).
 * Gère sans erreur les lignes incluses à 0 € (ex. "1 boisson offerte").
 */
export function computeVatBreakdown(items: readonly VatComputableItem[]): VatBreakdownSummary {
  const buckets = new Map<OptionVatRate, { totalTtc: number; itemCount: number }>();

  for (const item of items) {
    const vatRate = normalizeVatRate(item.vatRate);
    const rawQty = item.quantity ?? 1;
    const quantity = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
    const rawUnitPrice = Number.isFinite(item.unitPriceTtc) ? item.unitPriceTtc : 0;
    const lineTtc = rawUnitPrice === 0 || quantity === 0 ? 0 : roundCurrency(rawUnitPrice * quantity);

    const existing = buckets.get(vatRate);
    if (existing) {
      existing.totalTtc = roundCurrency(existing.totalTtc + lineTtc);
      existing.itemCount += quantity;
    } else {
      buckets.set(vatRate, { totalTtc: lineTtc, itemCount: quantity });
    }
  }

  const lines: VatBreakdownLine[] = [];
  for (const vatRate of ORDERED_VAT_RATES) {
    const bucket = buckets.get(vatRate);
    if (!bucket) continue;

    const totalTtc = roundCurrency(bucket.totalTtc);
    const totalHt = computeHtFromTtc(totalTtc, vatRate);
    const totalVat = roundCurrency(totalTtc - totalHt);

    lines.push({ vatRate, totalTtc, totalHt, totalVat, itemCount: bucket.itemCount });
  }

  const totalTtc = roundCurrency(lines.reduce((sum, line) => sum + line.totalTtc, 0));
  const totalHt = roundCurrency(lines.reduce((sum, line) => sum + line.totalHt, 0));
  const totalVat = roundCurrency(totalTtc - totalHt);

  return { lines, totalTtc, totalHt, totalVat };
}

/**
 * Ventile un acompte TTC au prorata des tranches de TVA de la commande, avec
 * ajustement du centime résiduel sur la tranche principale afin que la somme
 * des tranches soit exactement égale à `depositTtc`.
 *
 * NOTE COMPTABLE : La règle comptable finale de ventilation d'acompte est à
 * confirmer par l'expert-comptable avant mise en production NF525.
 */
export function allocateDepositAcrossVat(
  breakdown: VatBreakdownSummary,
  depositTtc: number
): VatBreakdownSummary {
  const targetDeposit = roundCurrency(Math.max(0, Number.isFinite(depositTtc) ? depositTtc : 0));

  if (targetDeposit === 0 || breakdown.lines.length === 0) {
    return { lines: [], totalTtc: 0, totalHt: 0, totalVat: 0 };
  }

  const positiveLines = breakdown.lines.filter((line) => line.totalTtc > 0);
  const positiveBaseTtc = roundCurrency(
    positiveLines.reduce((sum, line) => sum + line.totalTtc, 0)
  );

  if (positiveLines.length === 0 || positiveBaseTtc <= 0) {
    const fallbackRate = breakdown.lines[0]?.vatRate ?? 20;
    const totalHt = computeHtFromTtc(targetDeposit, fallbackRate);
    const totalVat = roundCurrency(targetDeposit - totalHt);
    return {
      lines: [
        {
          vatRate: fallbackRate,
          totalTtc: targetDeposit,
          totalHt,
          totalVat,
          itemCount: breakdown.lines[0]?.itemCount ?? 0,
        },
      ],
      totalTtc: targetDeposit,
      totalHt,
      totalVat,
    };
  }

  const allocations = positiveLines.map((line) => ({
    vatRate: line.vatRate,
    sourceTtc: line.totalTtc,
    allocatedTtc: roundCurrency((line.totalTtc / positiveBaseTtc) * targetDeposit),
    itemCount: line.itemCount,
  }));

  const allocatedSum = roundCurrency(allocations.reduce((sum, item) => sum + item.allocatedTtc, 0));
  const residual = roundCurrency(targetDeposit - allocatedSum);

  if (residual !== 0) {
    let mainIndex = 0;
    for (let i = 1; i < allocations.length; i++) {
      const current = allocations[i];
      const main = allocations[mainIndex];
      if (
        current.sourceTtc > main.sourceTtc ||
        (current.sourceTtc === main.sourceTtc && current.vatRate > main.vatRate)
      ) {
        mainIndex = i;
      }
    }
    allocations[mainIndex].allocatedTtc = roundCurrency(
      allocations[mainIndex].allocatedTtc + residual
    );
  }

  const lines: VatBreakdownLine[] = allocations.map((item) => {
    const totalTtc = roundCurrency(item.allocatedTtc);
    const totalHt = computeHtFromTtc(totalTtc, item.vatRate);
    const totalVat = roundCurrency(totalTtc - totalHt);
    return { vatRate: item.vatRate, totalTtc, totalHt, totalVat, itemCount: item.itemCount };
  });

  const totalTtc = roundCurrency(lines.reduce((sum, line) => sum + line.totalTtc, 0));
  const totalHt = roundCurrency(lines.reduce((sum, line) => sum + line.totalHt, 0));
  const totalVat = roundCurrency(totalTtc - totalHt);

  return { lines, totalTtc, totalHt, totalVat };
}
