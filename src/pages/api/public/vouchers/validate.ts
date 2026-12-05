import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '../../../../lib/supabase';
import { roundCurrency } from '../../../../services/vat';
import { evaluateVoucherApplication, normalizeVoucherCode } from '../../../../services/vouchers';
import type {
  VoucherDiscountType,
  VoucherKind,
  VoucherRecord,
  VoucherStatus,
  VoucherType,
  VoucherVatRegime,
} from '../../../../types';

export const prerender = false;

/**
 * Endpoint public sécurisé POST /api/public/vouchers/validate
 * - Valide { code, orderTotalTtc } côté serveur via SUPABASE_SERVICE_ROLE_KEY.
 * - Lecture / simulation uniquement : ne modifie jamais la base de données.
 * - N'expose jamais la liste des bons ni les notes internes.
 * - Montants en TTC (HT = TTC / (1 + TVA/100)).
 */

interface DbVoucherRow {
  id: string;
  code: string;
  type: VoucherType | null;
  label: string | null;
  voucher_kind: VoucherKind;
  vat_regime: VoucherVatRegime;
  discount_type: VoucherDiscountType;
  discount_value: number;
  initial_amount_ttc: number;
  remaining_amount_ttc: number;
  max_uses: number;
  uses_count: number;
  min_order_ttc: number;
  valid_from: string | null;
  expires_at: string | null;
  is_active: boolean;
  status: VoucherStatus;
  created_at: string;
  updated_at: string | null;
}

const PUBLIC_VOUCHER_SELECT =
  'id, code, type, label, voucher_kind, vat_regime, discount_type, discount_value, initial_amount_ttc, remaining_amount_ttc, max_uses, uses_count, min_order_ttc, valid_from, expires_at, is_active, status, created_at, updated_at';

function readServerEnv(key: string): string | undefined {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = metaEnv?.[key];
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) return fromMeta.trim();
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = process.env[key];
    if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) return fromProcess.trim();
  }
  return undefined;
}

function getRequiredServiceSupabase(): SupabaseClient | null {
  const supabaseUrl = readServerEnv('PUBLIC_SUPABASE_URL') || readServerEnv('SUPABASE_URL');
  const serviceRoleKey = readServerEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return null;
  return getSupabaseServerClient();
}

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function mapDbRowToVoucherRecord(row: DbVoucherRow): VoucherRecord {
  return {
    id: row.id,
    code: row.code,
    type: row.type ?? undefined,
    label: row.label ?? null,
    voucherKind: row.voucher_kind,
    vatRegime: row.vat_regime,
    discountType: row.discount_type,
    discountValue: roundCurrency(Number(row.discount_value) || 0),
    initialAmountTtc: roundCurrency(Number(row.initial_amount_ttc) || 0),
    remainingAmountTtc: roundCurrency(Number(row.remaining_amount_ttc) || 0),
    maxUses: Math.max(1, Math.floor(Number(row.max_uses) || 1)),
    usesCount: Math.max(0, Math.floor(Number(row.uses_count) || 0)),
    minOrderTtc: roundCurrency(Math.max(0, Number(row.min_order_ttc) || 0)),
    validFrom: row.valid_from ?? null,
    expiresAt: row.expires_at ?? null,
    isActive: Boolean(row.is_active),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
  };
}

export const POST: APIRoute = async ({ request }) => {
  const supabase = getRequiredServiceSupabase();
  if (!supabase) {
    return jsonResponse(
      { error: 'Service indisponible : SUPABASE_SERVICE_ROLE_KEY non configurée côté serveur.' },
      503
    );
  }

  let body: { code?: unknown; orderTotalTtc?: unknown };
  try {
    body = (await request.json()) as { code?: unknown; orderTotalTtc?: unknown };
  } catch {
    return jsonResponse({ error: 'Corps de requête JSON invalide.' }, 400);
  }

  const normalizedCode = typeof body?.code === 'string' ? normalizeVoucherCode(body.code) : '';
  if (!normalizedCode || normalizedCode.length > 64) {
    return jsonResponse({ error: 'Veuillez saisir un code bon ou promo valide.' }, 400);
  }

  const rawTotal = Number(body?.orderTotalTtc);
  if (!Number.isFinite(rawTotal) || rawTotal < 0) {
    return jsonResponse(
      { error: 'Le montant orderTotalTtc doit être un nombre TTC positif ou nul.' },
      400
    );
  }
  const safeOrderTotalTtc = roundCurrency(rawTotal);

  try {
    const { data, error } = await supabase
      .from('vouchers')
      .select(PUBLIC_VOUCHER_SELECT)
      .eq('code', normalizedCode)
      .maybeSingle();

    if (error) return jsonResponse({ error: `Erreur Supabase : ${error.message}` }, 500);

    if (!data) {
      return jsonResponse(
        {
          valid: false,
          code: normalizedCode,
          appliedAmountTtc: 0,
          finalTotalTtc: safeOrderTotalTtc,
          message: 'Code introuvable ou invalide.',
        },
        200
      );
    }

    const evaluation = evaluateVoucherApplication(
      mapDbRowToVoucherRecord(data as DbVoucherRow),
      safeOrderTotalTtc
    );

    return jsonResponse(
      {
        valid: evaluation.valid,
        code: evaluation.code,
        ...(evaluation.label ? { label: evaluation.label } : {}),
        ...(evaluation.voucherKind ? { voucherKind: evaluation.voucherKind } : {}),
        appliedAmountTtc: evaluation.appliedAmountTtc,
        finalTotalTtc: evaluation.finalTotalTtc,
        message: evaluation.message,
      },
      200
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur inattendue.';
    return jsonResponse({ error: message }, 500);
  }
};
