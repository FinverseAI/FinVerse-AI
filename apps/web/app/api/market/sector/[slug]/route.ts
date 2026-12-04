import { forwardApiRequest } from "../../../../../lib/api-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  // No guest fixture: sector detail is live Yahoo data only, so guest
  // mode forwards to the backend like a signed-in request and the
  // sector page shows its honest error state if the backend answers
  // 401 (an unknown slug is a backend 404, passed through as-is).
  // The backend serves GET /api/market/sector/:slug.
  return forwardApiRequest(
    request,
    `/api/market/sector/${encodeURIComponent(slug)}`,
  );
}
