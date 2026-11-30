import type { APIRoute } from 'astro';
import { unauthorizedAdminResponse, verifyAdminRequest } from '../../../services/adminAuth';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const result = await verifyAdminRequest(request);

  if (!result.authenticated || !result.isAdmin) {
    return unauthorizedAdminResponse(result);
  }

  return new Response(
    JSON.stringify({
      authenticated: true,
      isAdmin: true,
      user: result.user,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
};
