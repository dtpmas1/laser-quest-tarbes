import Stripe from 'stripe';
import type { APIRoute } from 'astro';
import { getSupabaseServerClient } from '../../lib/supabase';

export const prerender = false;

interface CreateCheckoutBody {
  bookingCode?: string;
  paymentMode?: 'deposit' | 'full';
}

interface BookingQueryRow {
  id: string;
  code: string;
  date: string;
  start_time: string;
  players_count: number;
  total_amount_ttc: number;
  deposit_amount_ttc: number;
  paid_amount_ttc: number;
  payment_status: string;
  customers?: { email?: string | null } | Array<{ email?: string | null }> | null;
}

function getStripeSecretKey(): string | undefined {
  const fromMeta = import.meta.env.STRIPE_SECRET_KEY;
  if (typeof fromMeta === 'string' && fromMeta.trim().length > 0) return fromMeta.trim();
  return typeof process !== 'undefined' ? process.env?.STRIPE_SECRET_KEY?.trim() : undefined;
}

function json(payload: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const stripeKey = getStripeSecretKey();
    if (!stripeKey) {
      return json(
        { error: 'Paiement en ligne indisponible : STRIPE_SECRET_KEY manquante dans .env.' },
        503
      );
    }

    let body: CreateCheckoutBody;
    try {
      body = (await request.json()) as CreateCheckoutBody;
    } catch {
      return json({ error: 'Corps de requête JSON invalide.' }, 400);
    }

    const bookingCode = (body.bookingCode || '').trim().toUpperCase();
    const paymentMode = body.paymentMode;
    if (!bookingCode || (paymentMode !== 'deposit' && paymentMode !== 'full')) {
      return json({ error: 'bookingCode et paymentMode ("deposit" | "full") sont requis.' }, 400);
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return json(
        { error: 'Base Supabase non configurée côté serveur. Impossible de vérifier la réservation.' },
        503
      );
    }

    const { data: bookingRow, error: fetchError } = await supabase
      .from('bookings')
      .select(
        'id, code, date, start_time, players_count, total_amount_ttc, deposit_amount_ttc, paid_amount_ttc, payment_status, customers(email)'
      )
      .eq('code', bookingCode)
      .maybeSingle();

    if (fetchError) return json({ error: `Erreur Supabase : ${fetchError.message}` }, 500);
    if (!bookingRow) return json({ error: `Réservation ${bookingCode} introuvable côté serveur.` }, 404);

    const booking = bookingRow as BookingQueryRow;
    if (booking.payment_status === 'cancelled') {
      return json({ error: 'Cette réservation a été annulée.' }, 409);
    }
    if (booking.payment_status === 'paid') {
      return json({ error: 'Cette réservation est déjà entièrement soldée.' }, 409);
    }

    const totalTtc = Number(booking.total_amount_ttc) || 0;
    const depositTtc = Number(booking.deposit_amount_ttc) || 0;
    const paidTtc = Number(booking.paid_amount_ttc) || 0;
    const remainingTtc = Math.max(0, Number((totalTtc - paidTtc).toFixed(2)));
    if (remainingTtc <= 0) return json({ error: 'Aucun montant restant à régler.' }, 400);

    const depositNotYetPaid = depositTtc > 0 && paidTtc < depositTtc;
    const isDepositCharge = paymentMode === 'deposit' && depositNotYetPaid;
    const amountDueTtc = isDepositCharge
      ? Math.min(remainingTtc, Number((depositTtc - paidTtc).toFixed(2)))
      : remainingTtc;

    const amountCents = Math.round(amountDueTtc * 100);
    if (amountCents < 50) return json({ error: 'Montant inférieur au minimum Stripe (0,50 €).' }, 400);

    const isPending = ['unpaid', 'pending_link', 'pending_payment'].includes(booking.payment_status);
    const lockPatch: Record<string, unknown> = isPending
      ? { expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() }
      : {};

    const customerObj = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
    const customerEmail =
      customerObj?.email && customerObj.email.includes('@') ? customerObj.email.trim() : undefined;

    const startTime = typeof booking.start_time === 'string' ? booking.start_time.slice(0, 5) : '';
    const itemLabel = isDepositCharge
      ? `Acompte Laser Quest Tarbes — ${booking.code}`
      : paidTtc > 0
      ? `Solde Laser Quest Tarbes — ${booking.code}`
      : `Réservation Laser Quest Tarbes — ${booking.code}`;

    const stripe = new Stripe(stripeKey);
    const origin = url.origin;

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: customerEmail,
      line_items: [
        {
          price_data: {
            currency: 'eur',
            unit_amount: amountCents,
            product_data: {
              name: itemLabel,
              description: `Session du ${booking.date} à ${startTime} (${booking.players_count} joueur${booking.players_count > 1 ? 's' : ''})`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        booking_code: booking.code,
        payment_mode: paymentMode,
      },
      success_url: `${origin}/reservation/${encodeURIComponent(booking.code)}?payment=success`,
      cancel_url: `${origin}/reservation/${encodeURIComponent(booking.code)}?payment=cancelled`,
    });

    await supabase
      .from('bookings')
      .update({ ...lockPatch, stripe_session_id: session.id })
      .eq('id', booking.id);

    return json({ url: session.url, sessionId: session.id }, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur lors de la création du paiement.';
    return json({ error: message }, 500);
  }
};
