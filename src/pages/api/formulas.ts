import Stripe from 'stripe';
import type { APIRoute } from 'astro';
import type { FormulaType, LaserFormula, PricingType } from '../../types';
import { unauthorizedAdminResponse, verifyAdminRequest } from '../../services/adminAuth';

export const prerender = false;

const stripe = new Stripe(import.meta.env.STRIPE_SECRET_KEY);

function parseFormulaType(value?: string): FormulaType {
  return value === 'birthday' ? 'birthday' : 'session';
}

function parsePricingType(value?: string): PricingType {
  return value === 'flat_pack' ? 'flat_pack' : 'per_player';
}

// LECTURE : Récupérer le catalogue
export const GET: APIRoute = async () => {
  try {
    const products = await stripe.products.list({
      limit: 100,
      expand: ['data.default_price'],
    });
    const formulas: LaserFormula[] = products.data.map((product) => {
      const price =
        typeof product.default_price === 'object' && product.default_price !== null
          ? (product.default_price as Stripe.Price)
          : null;
      const minPlayers = parseInt(product.metadata.minPlayers || '1', 10);
      const pricingType = parsePricingType(product.metadata.pricingType);
      return {
        id: product.id,
        stripePriceId: price?.id,
        name: product.name,
        tagline: product.description || '',
        description: product.metadata.descriptionLong || '',
        type: parseFormulaType(product.metadata.type),
        pricingType,
        pricePerPlayer: price?.unit_amount ? price.unit_amount / 100 : 0,
        includedPlayers: product.metadata.includedPlayers
          ? parseInt(product.metadata.includedPlayers, 10)
          : minPlayers,
        extraPlayerPrice: product.metadata.extraPlayerPrice
          ? parseFloat(product.metadata.extraPlayerPrice)
          : 0,
        minPlayers,
        gamesCount: parseInt(product.metadata.gamesCount || '1', 10),
        includesTable: product.metadata.includesTable === 'true',
        tableDurationMinutes: parseInt(product.metadata.tableDurationMinutes || '0', 10),
        perks: product.metadata.perks ? product.metadata.perks.split('|').filter(Boolean) : [],
        availableOptionIds: product.metadata.availableOptionIds !== undefined
          ? product.metadata.availableOptionIds.split(',').map((v) => v.trim()).filter(Boolean)
          : undefined,
        isActive: product.active,
        hasTimeRestriction: product.metadata.hasTimeRestriction === 'true',
        allowedDaysOfWeek: product.metadata.allowedDaysOfWeek
          ? product.metadata.allowedDaysOfWeek
              .split(',')
              .filter((v) => v.trim() !== '')
              .map((v) => parseInt(v, 10))
          : [],
        allowedStartTime: product.metadata.allowedStartTime || undefined,
        allowedEndTime: product.metadata.allowedEndTime || undefined,
        validFromDate: product.metadata.validFromDate || undefined,
        validUntilDate: product.metadata.validUntilDate || undefined,
      };
    });
    return new Response(JSON.stringify(formulas), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur serveur Stripe';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};

// CRÉATION : Ajouter une nouvelle formule
export const POST: APIRoute = async ({ request }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) return unauthorizedAdminResponse(auth);

  try {
    const body = (await request.json()) as LaserFormula;
    const pricingType: PricingType = body.pricingType === 'flat_pack' ? 'flat_pack' : 'per_player';
    const includedPlayers = body.includedPlayers ?? body.minPlayers;
    const extraPlayerPrice = body.extraPlayerPrice ?? 0;

    const product = await stripe.products.create({
      name: body.name,
      description: body.tagline || undefined,
      active: body.isActive ?? true,
      metadata: {
        descriptionLong: body.description || '',
        type: body.type,
        pricingType,
        includedPlayers: includedPlayers.toString(),
        extraPlayerPrice: extraPlayerPrice.toString(),
        minPlayers: body.minPlayers.toString(),
        gamesCount: body.gamesCount.toString(),
        includesTable: body.includesTable ? 'true' : 'false',
        tableDurationMinutes: body.tableDurationMinutes.toString(),
        perks: (body.perks || []).join('|'),
        availableOptionIds: (body.availableOptionIds || []).join(','),
        hasTimeRestriction: body.hasTimeRestriction ? 'true' : 'false',
        allowedDaysOfWeek: (body.allowedDaysOfWeek || []).join(','),
        allowedStartTime: body.allowedStartTime || '',
        allowedEndTime: body.allowedEndTime || '',
        validFromDate: body.validFromDate || '',
        validUntilDate: body.validUntilDate || '',
      },
      default_price_data: {
        currency: 'eur',
        unit_amount: Math.round(body.pricePerPlayer * 100), // Conversion en centimes
      },
    });
    return new Response(JSON.stringify({ success: true, id: product.id }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur création Stripe';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};

// MODIFICATION : Mettre à jour une formule existante (y compris le prix s'il a changé)
export const PUT: APIRoute = async ({ request }) => {
  const auth = await verifyAdminRequest(request);
  if (!auth.isAdmin) return unauthorizedAdminResponse(auth);

  try {
    const body = (await request.json()) as LaserFormula;
    const existing = await stripe.products.retrieve(body.id, {
      expand: ['default_price'],
    });

    let newDefaultPriceId: string | undefined;
    const currentPrice =
      typeof existing.default_price === 'object' && existing.default_price !== null
        ? (existing.default_price as Stripe.Price)
        : null;
    const targetUnitAmount = Math.round(body.pricePerPlayer * 100);

    if (!currentPrice || currentPrice.unit_amount !== targetUnitAmount) {
      const createdPrice = await stripe.prices.create({
        product: body.id,
        currency: 'eur',
        unit_amount: targetUnitAmount,
      });
      newDefaultPriceId = createdPrice.id;
    }

    const pricingType: PricingType = body.pricingType === 'flat_pack' ? 'flat_pack' : 'per_player';
    const includedPlayers = body.includedPlayers ?? body.minPlayers;
    const extraPlayerPrice = body.extraPlayerPrice ?? 0;

    await stripe.products.update(body.id, {
      name: body.name,
      description: body.tagline || '',
      active: body.isActive ?? true,
      ...(newDefaultPriceId ? { default_price: newDefaultPriceId } : {}),
      metadata: {
        descriptionLong: body.description || '',
        type: body.type,
        pricingType,
        includedPlayers: includedPlayers.toString(),
        extraPlayerPrice: extraPlayerPrice.toString(),
        minPlayers: body.minPlayers.toString(),
        gamesCount: body.gamesCount.toString(),
        includesTable: body.includesTable ? 'true' : 'false',
        tableDurationMinutes: body.tableDurationMinutes.toString(),
        perks: (body.perks || []).join('|'),
        availableOptionIds: (body.availableOptionIds || []).join(','),
        hasTimeRestriction: body.hasTimeRestriction ? 'true' : 'false',
        allowedDaysOfWeek: (body.allowedDaysOfWeek || []).join(','),
        allowedStartTime: body.allowedStartTime || '',
        allowedEndTime: body.allowedEndTime || '',
        validFromDate: body.validFromDate || '',
        validUntilDate: body.validUntilDate || '',
      },
    });

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur modification Stripe';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};