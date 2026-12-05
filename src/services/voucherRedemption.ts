import type { SupabaseClient } from '@supabase/supabase-js';
import type { VoucherDiscountType, VoucherKind, VoucherStatus } from '../types';
import { roundCurrency } from './vat';
import { isBalanceTrackedVoucher, normalizeVoucherCode } from './vouchers';

/**
 * Service serveur de consommation atomique et idempotente des bons cadeaux, bons CE et codes promo.
 *
 * RAPPEL COMPTABLE & FISCAL FRANCE :
 * - Tous les prix sont en TTC (`unitPriceTtc`, `subtotal_amount_ttc`, `voucher_discount_ttc`,
 *   `remaining_amount_ttc`). Conversion comptable : HT = TTC / (1 + TVA/100).
 * - Traitement comptable final BUU / BUM / remise commerciale (ventilation TVA et mappage
 *   Hiboutik NF525) à faire valider par l'expert-comptable.
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface BookingVoucherRow {
  id: string;
  code: string;
  voucher_code: string | null;
  voucher_discount_ttc: number | null;
  voucher_redeemed_at: string | null;
}

interface VoucherRedemptionDbRow {
  id: string;
  code: string;
  voucher_kind: VoucherKind;
  discount_type: VoucherDiscountType;
  remaining_amount_ttc: number;
  max_uses: number;
  uses_count: number;
  is_active: boolean;
  status: VoucherStatus;
  expires_at: string | null;
}

export interface VoucherRedemptionResult {
  redeemed: boolean;
  alreadyRedeemed: boolean;
  voucherCode?: string;
  appliedAmountTtc?: number;
  remainingAmountTtc?: number;
  usesCount?: number;
  redeemedAt?: string;
  error?: string;
}

export async function redeemVoucherForBooking(
  supabaseAdmin: SupabaseClient,
  bookingIdOrCode: string
): Promise<VoucherRedemptionResult> {
  const lookup = typeof bookingIdOrCode === 'string' ? bookingIdOrCode.trim() : '';
  if (!lookup) {
    return { redeemed: false, alreadyRedeemed: false, error: 'Identifiant réservation manquant.' };
  }

  const query = supabaseAdmin
    .from('bookings')
    .select('id, code, voucher_code, voucher_discount_ttc, voucher_redeemed_at');
  const { data: bookingData, error: bookingErr } = UUID_REGEX.test(lookup)
    ? await query.eq('id', lookup).maybeSingle()
    : await query.eq('code', lookup.toUpperCase()).maybeSingle();

  if (bookingErr) {
    return { redeemed: false, alreadyRedeemed: false, error: `Erreur Supabase : ${bookingErr.message}` };
  }
  if (!bookingData) {
    return { redeemed: false, alreadyRedeemed: false, error: `Réservation ${lookup} introuvable.` };
  }

  const booking = bookingData as BookingVoucherRow;
  const code = booking.voucher_code ? normalizeVoucherCode(booking.voucher_code) : '';

  // 1. Idempotence stricte : aucun bon attaché ou déjà consommé
  if (!code || booking.voucher_redeemed_at !== null) {
    return {
      redeemed: false,
      alreadyRedeemed: true,
      ...(code ? { voucherCode: code } : {}),
      ...(booking.voucher_redeemed_at ? { redeemedAt: booking.voucher_redeemed_at } : {}),
    };
  }

  return executeVoucherDebit(supabaseAdmin, booking, code);
}

async function executeVoucherDebit(
  supabaseAdmin: SupabaseClient,
  booking: BookingVoucherRow,
  code: string
): Promise<VoucherRedemptionResult> {
  const appliedAmountTtc = roundCurrency(Math.max(0, Number(booking.voucher_discount_ttc) || 0));

  // 2. Charger le bon correspondant dans public.vouchers
  const { data: voucherData, error: voucherErr } = await supabaseAdmin
    .from('vouchers')
    .select(
      'id, code, voucher_kind, discount_type, remaining_amount_ttc, max_uses, uses_count, is_active, status, expires_at'
    )
    .eq('code', code)
    .maybeSingle();

  if (voucherErr) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Erreur Supabase (lecture bon ${code}) : ${voucherErr.message}`,
    };
  }
  if (!voucherData) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Bon ${code} introuvable.`,
    };
  }

  const voucher = voucherData as VoucherRedemptionDbRow;
  const usesCount = Math.max(0, Math.floor(Number(voucher.uses_count) || 0));
  const maxUses = Math.max(1, Math.floor(Number(voucher.max_uses) || 1));
  const remainingTtc = roundCurrency(Math.max(0, Number(voucher.remaining_amount_ttc) || 0));
  const balanceTracked = isBalanceTrackedVoucher({
    voucherKind: voucher.voucher_kind,
    discountType: voucher.discount_type,
  });

  // 3. Re-vérifier l'éligibilité avant débit
  const expMs = voucher.expires_at ? new Date(voucher.expires_at).getTime() : Number.NaN;
  if (!voucher.is_active) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Le bon ${code} n'est plus actif.`,
    };
  }
  if (voucher.status === 'expired' || (!Number.isNaN(expMs) && Date.now() > expMs)) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Le bon ${code} est expiré.`,
    };
  }
  if (usesCount >= maxUses) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Le bon ${code} a atteint son nombre maximum d'utilisations.`,
    };
  }
  if (balanceTracked && remainingTtc + 0.001 < appliedAmountTtc) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Solde insuffisant sur le bon ${code}.`,
    };
  }

  // 4. Poser le verrou d'idempotence atomique sur bookings.voucher_redeemed_at
  const redeemedAtIso = new Date().toISOString();
  const { data: locked, error: lockErr } = await supabaseAdmin
    .from('bookings')
    .update({ voucher_redeemed_at: redeemedAtIso })
    .eq('id', booking.id)
    .is('voucher_redeemed_at', null)
    .select('id')
    .maybeSingle();

  if (lockErr) {
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Erreur verrouillage bon : ${lockErr.message}`,
    };
  }
  if (!locked) {
    return { redeemed: false, alreadyRedeemed: true, voucherCode: code };
  }

  // 5. Débiter public.vouchers (incrément uses_count, solde TTC >= 0, statut/is_active)
  const nextUsesCount = usesCount + 1;
  const nextRemainingTtc = balanceTracked
    ? roundCurrency(Math.max(0, remainingTtc - appliedAmountTtc))
    : remainingTtc;
  const exhausted = nextUsesCount >= maxUses || (balanceTracked && nextRemainingTtc <= 0);

  const { error: updateErr } = await supabaseAdmin
    .from('vouchers')
    .update({
      uses_count: nextUsesCount,
      remaining_amount_ttc: nextRemainingTtc,
      status: exhausted ? 'used' : voucher.status,
      is_active: exhausted ? false : voucher.is_active,
    })
    .eq('id', voucher.id);

  if (updateErr) {
    await supabaseAdmin
      .from('bookings')
      .update({ voucher_redeemed_at: null })
      .eq('id', booking.id)
      .eq('voucher_redeemed_at', redeemedAtIso);
    return {
      redeemed: false,
      alreadyRedeemed: false,
      voucherCode: code,
      error: `Erreur mise à jour bon ${code} : ${updateErr.message}`,
    };
  }

  return {
    redeemed: true,
    alreadyRedeemed: false,
    voucherCode: code,
    appliedAmountTtc,
    remainingAmountTtc: nextRemainingTtc,
    usesCount: nextUsesCount,
    redeemedAt: redeemedAtIso,
  };
}

