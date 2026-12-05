import Stripe from 'stripe';
import type { APIRoute } from 'astro';
import { getSupabaseServerClient } from '../../lib/supabase';
import { syncBookingPaymentToHiboutik } from '../../services/hiboutik';
import { roundCurrency } from '../../services/vat';
import { redeemVoucherForBooking } from '../../services/voucherRedemption';
import type { BookingItem, PaymentStatus, VoucherVatRegime } from '../../types';

export const prerender = false;

interface WebhookEventRow {
  event_id: string;
  status: 'processing' | 'processed' | 'failed';
  hiboutik_sale_id: string | null;
}

interface BookingItemDbRow {
  id: string;
  booking_id: string;
  label: string;
  quantity: number;
  unit_price_ttc: number;
  vat_rate: number;
  hiboutik_product_id: string | null;
}

interface BookingDbRow {
  id: string;
  code: string;
  subtotal_amount_ttc?: number | null;
  voucher_code?: string | null;
  voucher_kind?: string | null;
  voucher_vat_regime?: string | null;
  voucher_discount_ttc?: number | null;
  voucher_redeemed_at?: string | null;
  total_amount_ttc: number;
  deposit_amount_ttc: number;
  paid_amount_ttc: number;
  payment_status: PaymentStatus;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  hiboutik_sale_id: string | null;
  hiboutik_sync_status: string | null;
  items: unknown;
  customers?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null;
  booking_items?: BookingItemDbRow[] | null;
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

function json(payload: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function normalizeBookingItems(booking: BookingDbRow): BookingItem[] {
  if (Array.isArray(booking.booking_items) && booking.booking_items.length > 0) {
    return booking.booking_items.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      label: row.label,
      quantity: Number(row.quantity) || 1,
      unitPriceTtc: Number(row.unit_price_ttc) || 0,
      vatRate: Number(row.vat_rate) || 20,
      hiboutikProductId: row.hiboutik_product_id ?? null,
    }));
  }

  if (Array.isArray(booking.items)) {
    return booking.items
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
      .map((entry) => ({
        label: String(entry.label ?? entry.name ?? 'Prestation Laser Quest'),
        quantity: Number(entry.quantity) || 1,
        unitPriceTtc: Number(entry.unitPriceTtc ?? entry.unit_price_ttc ?? 0) || 0,
        vatRate: Number(entry.vatRate ?? entry.vat_rate ?? 20) || 20,
        hiboutikProductId:
          typeof (entry.hiboutikProductId ?? entry.hiboutik_product_id) === 'string'
            ? String(entry.hiboutikProductId ?? entry.hiboutik_product_id)
            : null,
      }));
  }

  return [];
}

export const POST: APIRoute = async ({ request }) => {
  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature');

  if (!signature) {
    return json({ error: 'Missing stripe-signature header' }, 400);
  }

  const stripeSecretKey = readEnv('STRIPE_SECRET_KEY');
  const webhookSecret = readEnv('STRIPE_WEBHOOK_SECRET');
  if (!stripeSecretKey || !webhookSecret) {
    return json(
      { error: 'Webhook Stripe non configuré : STRIPE_SECRET_KEY ou STRIPE_WEBHOOK_SECRET manquante.' },
      503
    );
  }

  const stripe = new Stripe(stripeSecretKey);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Signature Stripe invalide';
    return json({ error: `Invalid Stripe signature: ${message}` }, 400);
  }

  if (
    event.type !== 'checkout.session.completed' &&
    event.type !== 'checkout.session.async_payment_succeeded'
  ) {
    return json({ received: true, ignored: true }, 200);
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (event.type === 'checkout.session.completed' && session.payment_status !== 'paid') {
    return json({ received: true, ignored: true, reason: 'payment_not_paid' }, 200);
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return json({ error: 'Base Supabase non configurée côté serveur.' }, 503);
  }

  const bookingCodeMeta = (session.metadata?.booking_code || '').trim().toUpperCase();
  const paymentMode: 'deposit' | 'full' =
    session.metadata?.payment_mode === 'deposit' ? 'deposit' : 'full';
  const sessionId = session.id;
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id ?? null;
  const paidAmountTtc = roundCurrency((session.amount_total ?? 0) / 100);

  // 1. Idempotence stricte via stripe_webhook_events
  const { data: existingEventRow, error: eventLookupError } = await supabase
    .from('stripe_webhook_events')
    .select('event_id, status, hiboutik_sale_id')
    .eq('event_id', event.id)
    .maybeSingle();

  if (eventLookupError) {
    return json({ error: `Erreur Supabase (webhook_events): ${eventLookupError.message}` }, 500);
  }

  const existingEvent = existingEventRow as WebhookEventRow | null;
  if (existingEvent?.status === 'processed') {
    return json({ received: true, duplicate: true }, 200);
  }

  if (!existingEvent) {
    const { error: insertEventError } = await supabase.from('stripe_webhook_events').insert({
      event_id: event.id,
      event_type: event.type,
      booking_code: bookingCodeMeta || null,
      status: 'processing',
    });

    if (insertEventError) {
      if (insertEventError.code === '23505') return json({ received: true, duplicate: true }, 200);
      return json({ error: `Erreur insertion webhook_events: ${insertEventError.message}` }, 500);
    }
  } else {
    await supabase
      .from('stripe_webhook_events')
      .update({ status: 'processing', booking_code: bookingCodeMeta || null, error_message: null })
      .eq('event_id', event.id);
  }

  // 2. Charger la réservation (par booking_code puis fallback stripe_session_id)
  const bookingSelect =
    'id, code, subtotal_amount_ttc, voucher_code, voucher_kind, voucher_vat_regime, voucher_discount_ttc, voucher_redeemed_at, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, stripe_session_id, stripe_payment_intent_id, hiboutik_sale_id, hiboutik_sync_status, items, customers(full_name), booking_items(id, booking_id, label, quantity, unit_price_ttc, vat_rate, hiboutik_product_id)';

  let booking: BookingDbRow | null = null;
  if (bookingCodeMeta) {
    const { data, error } = await supabase
      .from('bookings')
      .select(bookingSelect)
      .eq('code', bookingCodeMeta)
      .maybeSingle();
    if (error) {
      await supabase
        .from('stripe_webhook_events')
        .update({ status: 'failed', error_message: error.message })
        .eq('event_id', event.id);
      return json({ error: `Erreur lecture réservation: ${error.message}` }, 500);
    }
    booking = data as BookingDbRow | null;
  }

  if (!booking && sessionId) {
    const { data, error } = await supabase
      .from('bookings')
      .select(bookingSelect)
      .eq('stripe_session_id', sessionId)
      .maybeSingle();
    if (error) {
      await supabase
        .from('stripe_webhook_events')
        .update({ status: 'failed', error_message: error.message })
        .eq('event_id', event.id);
      return json({ error: `Erreur lecture réservation (session): ${error.message}` }, 500);
    }
    booking = data as BookingDbRow | null;
  }

  if (!booking) {
    const msg = `Réservation introuvable (booking_code=${bookingCodeMeta || 'N/A'}, session=${sessionId}).`;
    await supabase
      .from('stripe_webhook_events')
      .update({ status: 'failed', error_message: msg })
      .eq('event_id', event.id);
    return json({ error: msg }, 404);
  }

  // 3. Mettre à jour le paiement confirmé dans bookings (sans double-comptage sur retry)
  const totalAmountTtc = roundCurrency(Number(booking.total_amount_ttc) || 0);
  const existingPaidTtc = roundCurrency(Number(booking.paid_amount_ttc) || 0);
  const samePaymentRecorded = Boolean(
    paymentIntentId && booking.stripe_payment_intent_id === paymentIntentId
  );
  const nextPaidAmountTtc = samePaymentRecorded
    ? Math.max(existingPaidTtc, paidAmountTtc)
    : roundCurrency(existingPaidTtc + paidAmountTtc);

  const nextPaymentStatus: PaymentStatus =
    paymentMode === 'full' || (totalAmountTtc > 0 && nextPaidAmountTtc >= totalAmountTtc - 0.01)
      ? 'paid'
      : 'deposit_paid';

  const { error: updateBookingError } = await supabase
    .from('bookings')
    .update({
      payment_status: nextPaymentStatus,
      paid_amount_ttc: nextPaidAmountTtc,
      stripe_session_id: sessionId,
      stripe_payment_intent_id: paymentIntentId,
      expires_at: null,
    })
    .eq('id', booking.id);

  if (updateBookingError) {
    await supabase
      .from('stripe_webhook_events')
      .update({
        status: 'failed',
        booking_code: booking.code,
        error_message: `Erreur mise à jour bookings: ${updateBookingError.message}`,
      })
      .eq('event_id', event.id);
    return json({ error: `Erreur mise à jour bookings: ${updateBookingError.message}` }, 500);
  }

  const nowIso = new Date().toISOString();

  // 3b. Consommation idempotente du bon/promo si présent et pas encore consommé
  if (booking.voucher_code && !booking.voucher_redeemed_at) {
    const redemptionResult = await redeemVoucherForBooking(supabase, booking.id);
    if (!redemptionResult.redeemed && !redemptionResult.alreadyRedeemed) {
      console.error(
        `[stripe-webhook] Échec consommation bon ${booking.voucher_code} pour ${booking.code}:`,
        redemptionResult.error
      );
    }
  }

  // 4. Synchronisation Hiboutik NF525 (uniquement si aucune vente Hiboutik n'est déjà liée)
  if (booking.hiboutik_sale_id) {
    await supabase
      .from('stripe_webhook_events')
      .update({
        status: 'processed',
        booking_code: booking.code,
        hiboutik_sale_id: booking.hiboutik_sale_id,
        error_message: null,
        processed_at: nowIso,
      })
      .eq('event_id', event.id);

    return json(
      {
        received: true,
        bookingCode: booking.code,
        hiboutik: 'already_synced',
        hiboutikSaleId: booking.hiboutik_sale_id,
      },
      200
    );
  }

  const customerObj = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  const voucherVatRegime =
    booking.voucher_vat_regime === 'bum' ||
    booking.voucher_vat_regime === 'buu' ||
    booking.voucher_vat_regime === 'commercial_discount'
      ? (booking.voucher_vat_regime as VoucherVatRegime)
      : null;

  const hiboutikResult = await syncBookingPaymentToHiboutik({
    bookingCode: booking.code,
    paymentMode,
    paidAmountTtc,
    totalAmountTtc,
    stripePaymentIntentId: paymentIntentId,
    stripeSessionId: sessionId,
    customerName: customerObj?.full_name ?? null,
    voucherCode: booking.voucher_code ?? null,
    voucherDiscountTtc: roundCurrency(Math.max(0, Number(booking.voucher_discount_ttc) || 0)),
    voucherVatRegime,
    items: normalizeBookingItems(booking),
  });

  if (hiboutikResult.status === 'synced') {
    await supabase
      .from('bookings')
      .update({
        hiboutik_sale_id: hiboutikResult.hiboutikSaleId ?? null,
        hiboutik_sync_status: 'synced',
        hiboutik_synced_at: nowIso,
        hiboutik_last_error: null,
      })
      .eq('id', booking.id);

    await supabase
      .from('stripe_webhook_events')
      .update({
        status: 'processed',
        booking_code: booking.code,
        hiboutik_sale_id: hiboutikResult.hiboutikSaleId ?? null,
        error_message: null,
        processed_at: nowIso,
      })
      .eq('event_id', event.id);

    return json(
      {
        received: true,
        bookingCode: booking.code,
        hiboutik: 'synced',
        hiboutikSaleId: hiboutikResult.hiboutikSaleId,
      },
      200
    );
  }

  if (hiboutikResult.status === 'skipped') {
    await supabase
      .from('bookings')
      .update({
        hiboutik_sync_status: 'skipped',
        hiboutik_last_error: hiboutikResult.reason ?? 'HIBOUTIK_NOT_CONFIGURED',
      })
      .eq('id', booking.id);

    await supabase
      .from('stripe_webhook_events')
      .update({
        status: 'processed',
        booking_code: booking.code,
        error_message: null,
        processed_at: nowIso,
      })
      .eq('event_id', event.id);

    return json({ received: true, bookingCode: booking.code, hiboutik: 'skipped' }, 200);
  }

  // Cas 'failed' : on conserve le paiement Stripe confirmé dans bookings et on renvoie 500 pour retry Stripe.
  const errorMsg = hiboutikResult.error ?? 'Échec synchronisation Hiboutik';
  await supabase
    .from('bookings')
    .update({
      ...(hiboutikResult.hiboutikSaleId ? { hiboutik_sale_id: hiboutikResult.hiboutikSaleId } : {}),
      hiboutik_sync_status: 'failed',
      hiboutik_last_error: errorMsg,
    })
    .eq('id', booking.id);

  await supabase
    .from('stripe_webhook_events')
    .update({
      status: 'failed',
      booking_code: booking.code,
      hiboutik_sale_id: hiboutikResult.hiboutikSaleId ?? null,
      error_message: errorMsg,
    })
    .eq('event_id', event.id);

  return json(
    {
      error: 'Synchronisation Hiboutik échouée (paiement Stripe enregistré dans Supabase).',
      bookingCode: booking.code,
      details: errorMsg,
    },
    500
  );
};
