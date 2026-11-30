import Stripe from 'stripe';
import type { APIRoute } from 'astro';
import type { BookingAddonSelection, CustomerDetails, LaserFormula } from '../../types';

const stripe = new Stripe(import.meta.env.STRIPE_SECRET_KEY);

interface CheckoutRequestBody {
  formula: LaserFormula;
  date: string;
  timeSlot: string;
  playersCount: number;
  customer: CustomerDetails;
  addons: BookingAddonSelection[];
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const body = (await request.json()) as CheckoutRequestBody;

    if (!body.formula || !body.date || !body.timeSlot || body.playersCount < body.formula.minPlayers) {
      return new Response(JSON.stringify({ error: 'Données de réservation invalides.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isFlatPack = body.formula.pricingType === 'flat_pack';
    const includedPlayers = body.formula.includedPlayers ?? body.formula.minPlayers;
    const extraPlayers = isFlatPack ? Math.max(0, body.playersCount - includedPlayers) : 0;
    const extraPlayerPrice = body.formula.extraPlayerPrice ?? 0;

    const formulaLineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];

    if (isFlatPack) {
      formulaLineItems.push(
        body.formula.stripePriceId
          ? {
              price: body.formula.stripePriceId,
              quantity: 1,
            }
          : {
              price_data: {
                currency: 'eur',
                unit_amount: Math.round(body.formula.pricePerPlayer * 100),
                product_data: {
                  name: `Forfait ${body.formula.name} (${body.date} à ${body.timeSlot} · jusqu'à ${includedPlayers} joueurs)`,
                  description: body.formula.tagline || undefined,
                },
              },
              quantity: 1,
            }
      );

      if (extraPlayers > 0 && extraPlayerPrice > 0) {
        formulaLineItems.push({
          price_data: {
            currency: 'eur',
            unit_amount: Math.round(extraPlayerPrice * 100),
            product_data: {
              name: `Joueur supplémentaire — ${body.formula.name}`,
            },
          },
          quantity: extraPlayers,
        });
      }
    } else {
      formulaLineItems.push(
        body.formula.stripePriceId
          ? {
              price: body.formula.stripePriceId,
              quantity: body.playersCount,
            }
          : {
              price_data: {
                currency: 'eur',
                unit_amount: Math.round(body.formula.pricePerPlayer * 100),
                product_data: {
                  name: `${body.formula.name} (${body.date} à ${body.timeSlot})`,
                  description: body.formula.tagline || undefined,
                },
              },
              quantity: body.playersCount,
            }
      );
    }

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      ...formulaLineItems,
      ...body.addons.map((addon) => ({
        price_data: {
          currency: 'eur',
          unit_amount: Math.round(addon.unitPrice * 100),
          product_data: { name: addon.name },
        },
        quantity: addon.quantity,
      })),
    ];

    const origin = url.origin;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: body.customer.email || undefined,
      line_items: lineItems,
      metadata: {
        formulaId: body.formula.id,
        formulaName: body.formula.name,
        date: body.date,
        timeSlot: body.timeSlot,
        playersCount: String(body.playersCount),
        customerName: body.customer.fullName,
        customerPhone: body.customer.phone,
        customerNotes: body.customer.notes || '',
        childName: body.customer.childName || '',
        childAge: body.customer.childAge ? String(body.customer.childAge) : '',
      },
      success_url: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?checkout=cancelled`,
    });

    return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur lors de la création du paiement Stripe';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const GET: APIRoute = async ({ url }) => {
  const sessionId = url.searchParams.get('session_id');
  if (!sessionId) {
    return new Response(JSON.stringify({ error: 'session_id manquant' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['payment_intent.payment_method'],
    });

    if (session.payment_status !== 'paid') {
      return new Response(JSON.stringify({ paid: false }), {
        status: 402,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const paymentIntent =
      typeof session.payment_intent === 'object' && session.payment_intent !== null
        ? (session.payment_intent as Stripe.PaymentIntent)
        : null;
    const paymentMethod =
      paymentIntent && typeof paymentIntent.payment_method === 'object' && paymentIntent.payment_method !== null
        ? (paymentIntent.payment_method as Stripe.PaymentMethod)
        : null;

    return new Response(
      JSON.stringify({
        paid: true,
        stripePaymentId: paymentIntent?.id || session.id,
        cardBrand: paymentMethod?.card?.brand || 'Carte',
        last4: paymentMethod?.card?.last4 || '••••',
        amountTotal: (session.amount_total || 0) / 100,
        metadata: session.metadata,
        customerEmail: session.customer_details?.email || session.customer_email || '',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Impossible de vérifier la session Stripe';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
