/**
 * Client serveur REST Hiboutik NF525 — Laser Quest Tarbes.
 *
 * IMPORTANT : Les `product_id` Hiboutik, le mappage des taux de TVA (20 %, 10 %, 5,5 %)
 * et le cycle acompte / clôture de vente doivent être validés en sandbox Hiboutik
 * puis confirmés par l'expert-comptable avant mise en production NF525.
 */

import type {
  BookingItem,
  HiboutikSyncResult,
  VatBreakdownSummary,
  VoucherVatRegime,
} from '../types';
import { allocateDepositAcrossVat, computeVatBreakdown, roundCurrency } from './vat';

const HIBOUTIK_TIMEOUT_MS = 10_000;

interface HiboutikConfig {
  account: string;
  user: string;
  apiKey: string;
  storeId: number;
  paymentTypeStripe: number;
  defaultProductId: number;
}

interface HiboutikCreateSaleResponse {
  sale_id?: number | string;
  id?: number | string;
}

export interface SyncBookingPaymentToHiboutikParams {
  bookingCode: string;
  paymentMode: 'deposit' | 'full';
  paidAmountTtc: number;
  totalAmountTtc: number;
  stripePaymentIntentId?: string | null;
  stripeSessionId?: string | null;
  customerName?: string | null;
  voucherCode?: string | null;
  voucherDiscountTtc?: number | null;
  voucherVatRegime?: VoucherVatRegime | null;
  items: readonly BookingItem[];
}

function readEnv(key: string): string | undefined {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = metaEnv?.[key];
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) return fromMeta.trim();
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = process.env[key];
    if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) return fromProcess.trim();
  }
  return undefined;
}

function parsePositiveInt(value?: string | number | null): number | null {
  if (value === undefined || value === null) return null;
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value).trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function getHiboutikConfig(): HiboutikConfig | null {
  const account = readEnv('HIBOUTIK_ACCOUNT');
  const user = readEnv('HIBOUTIK_USER');
  const apiKey = readEnv('HIBOUTIK_API_KEY');
  const storeId = parsePositiveInt(readEnv('HIBOUTIK_STORE_ID'));
  const paymentTypeStripe = parsePositiveInt(readEnv('HIBOUTIK_PAYMENT_TYPE_STRIPE'));
  const defaultProductId = parsePositiveInt(readEnv('HIBOUTIK_DEFAULT_PRODUCT_ID'));

  if (!account || !user || !apiKey || !storeId || !paymentTypeStripe || !defaultProductId) {
    return null;
  }

  return { account, user, apiKey, storeId, paymentTypeStripe, defaultProductId };
}

export function isHiboutikConfigured(): boolean {
  return getHiboutikConfig() !== null;
}

function sanitizeErrorMessage(message: string, secret?: string): string {
  const cleaned = secret ? message.split(secret).join('[REDACTED]') : message;
  return cleaned.length > 500 ? `${cleaned.slice(0, 497)}...` : cleaned;
}

function encodeBasicAuth(user: string, apiKey: string): string {
  const raw = `${user}:${apiKey}`;
  if (typeof Buffer !== 'undefined') return Buffer.from(raw, 'utf8').toString('base64');
  return btoa(raw);
}

async function hiboutikFetch<T>(
  config: HiboutikConfig,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const baseUrl = `https://${encodeURIComponent(config.account)}.hiboutik.com/api`;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HIBOUTIK_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${encodeBasicAuth(config.user, config.apiKey)}`,
        ...(init.headers ?? {}),
      },
    });

    const text = await response.text();
    if (!response.ok) {
      const detail = sanitizeErrorMessage(text || response.statusText, config.apiKey);
      throw new Error(`Hiboutik HTTP ${response.status} sur ${normalizedPath}: ${detail}`);
    }

    if (!text) return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return { raw: text } as T;
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Hiboutik timeout (${HIBOUTIK_TIMEOUT_MS}ms) sur ${normalizedPath}`);
    }
    const rawMsg = err instanceof Error ? err.message : 'Erreur réseau Hiboutik';
    throw new Error(sanitizeErrorMessage(rawMsg, config.apiKey));
  } finally {
    clearTimeout(timeoutId);
  }
}

function formatVatSummaryLine(summary: VatBreakdownSummary): string {
  if (summary.lines.length === 0) return 'Aucune ligne TVA';
  return summary.lines
    .map(
      (l) =>
        `TVA ${l.vatRate}%: HT ${l.totalHt.toFixed(2)} EUR / TVA ${l.totalVat.toFixed(2)} EUR / TTC ${l.totalTtc.toFixed(2)} EUR`
    )
    .join(' | ');
}

function buildSaleComments(
  params: SyncBookingPaymentToHiboutikParams,
  vatBreakdown: VatBreakdownSummary,
  depositBreakdown: VatBreakdownSummary | null
): string {
  const modeLabel =
    params.paymentMode === 'deposit' ? 'Acompte Stripe' : 'Paiement intégral Stripe';
  const refStripe = params.stripePaymentIntentId || params.stripeSessionId || 'N/A';
  const parts = [
    `Réservation ${params.bookingCode}`,
    modeLabel,
    `Stripe PI: ${refStripe}`,
    `Encaissé: ${roundCurrency(params.paidAmountTtc).toFixed(2)} EUR TTC`,
    `Commande (${vatBreakdown.totalTtc.toFixed(2)} EUR TTC): ${formatVatSummaryLine(vatBreakdown)}`,
  ];
  if (params.customerName) parts.splice(1, 0, `Client: ${params.customerName}`);
  // Traçabilité bon/remise en commentaire NF525 (mappage final BUU/BUM/remise à valider par l'expert-comptable)
  if (params.voucherCode) {
    const discountTtc = roundCurrency(Math.max(0, Number(params.voucherDiscountTtc) || 0));
    const regimeTag = params.voucherVatRegime
      ? `, régime ${params.voucherVatRegime.toUpperCase()}`
      : '';
    parts.push(`Bon/Remise: ${params.voucherCode} (-${discountTtc.toFixed(2)} EUR TTC${regimeTag})`);
  }
  if (depositBreakdown && depositBreakdown.lines.length > 0) {
    parts.push(`Prorata acompte: ${formatVatSummaryLine(depositBreakdown)}`);
  }
  return parts.join(' — ');
}

export async function syncBookingPaymentToHiboutik(
  params: SyncBookingPaymentToHiboutikParams
): Promise<HiboutikSyncResult> {
  const config = getHiboutikConfig();
  if (!config) {
    return { status: 'skipped', reason: 'HIBOUTIK_NOT_CONFIGURED' };
  }

  const paidAmountTtc = roundCurrency(Math.max(0, params.paidAmountTtc));
  const vatBreakdown = computeVatBreakdown(params.items);
  const depositBreakdown =
    params.paymentMode === 'deposit'
      ? allocateDepositAcrossVat(vatBreakdown, paidAmountTtc)
      : null;
  const totalTtc = roundCurrency(
    params.totalAmountTtc > 0 ? params.totalAmountTtc : vatBreakdown.totalTtc
  );

  let createdSaleId: string | undefined;

  try {
    const saleResponse = await hiboutikFetch<HiboutikCreateSaleResponse>(config, '/sales', {
      method: 'POST',
      body: JSON.stringify({
        store_id: config.storeId,
        currency_code: 'EUR',
        duty_free_sale: 0,
        unique_sale_id: `LQ-${params.bookingCode}`,
        comments: buildSaleComments(params, vatBreakdown, depositBreakdown),
      }),
    });

    const rawSaleId = saleResponse.sale_id ?? saleResponse.id;
    const numericSaleId = parsePositiveInt(rawSaleId);
    if (!numericSaleId) {
      throw new Error('Réponse Hiboutik POST /sales sans sale_id valide.');
    }
    createdSaleId = String(numericSaleId);

    const itemsToSend: readonly BookingItem[] =
      params.items.length > 0
        ? params.items
        : [
            {
              label: `Réservation Laser Quest ${params.bookingCode}`,
              quantity: 1,
              unitPriceTtc: totalTtc > 0 ? totalTtc : paidAmountTtc,
              vatRate: 20,
            },
          ];

    for (const item of itemsToSend) {
      const productId = parsePositiveInt(item.hiboutikProductId) ?? config.defaultProductId;
      const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const unitPriceTtc = roundCurrency(Math.max(0, Number(item.unitPriceTtc) || 0));
      const vatRate = Number.isFinite(item.vatRate) ? item.vatRate : 20;

      await hiboutikFetch<unknown>(config, '/sales/add_product/', {
        method: 'POST',
        body: JSON.stringify({
          sale_id: numericSaleId,
          product_id: productId,
          quantity,
          product_price: unitPriceTtc,
          comments: `${item.label} (TVA ${vatRate}%)`,
        }),
      });
    }

    await hiboutikFetch<unknown>(config, '/sales/add_payment/', {
      method: 'POST',
      body: JSON.stringify({
        sale_id: numericSaleId,
        payment_type_id: config.paymentTypeStripe,
        payment_amount: paidAmountTtc,
      }),
    });

    // Clôture NF525 uniquement en paiement intégral soldé ; un acompte reste ouvert en caisse.
    if (params.paymentMode === 'full' && paidAmountTtc >= totalTtc - 0.01) {
      await hiboutikFetch<unknown>(config, '/sales/close/', {
        method: 'POST',
        body: JSON.stringify({ sale_id: numericSaleId }),
      });
    }

    return { status: 'synced', hiboutikSaleId: createdSaleId };
  } catch (err: unknown) {
    const cleanError = sanitizeErrorMessage(
      err instanceof Error ? err.message : 'Erreur inconnue lors de la synchronisation Hiboutik',
      config.apiKey
    );
    return {
      status: 'failed',
      ...(createdSaleId ? { hiboutikSaleId: createdSaleId } : {}),
      error: createdSaleId
        ? `[sale_id=${createdSaleId} déjà créé] ${cleanError}`
        : cleanError,
    };
  }
}
