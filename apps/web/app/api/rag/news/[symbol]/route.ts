import { forwardApiRequest } from "../../../../../lib/api-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> },
) {
  const { symbol } = await context.params;
  // Fix 9 (1 Dec 2026): news is public market content — guests read
  // the same live Yahoo headlines as signed-in users, through the
  // same backend path (the backend's news endpoint carries no
  // session guard; only the screen endpoints do). The old guest
  // branch served an empty fixture here ("no articles are invented
  // for the demo"), which left the market card saying "No headlines
  // right now" for every guest. No headlines are ever invented: if
  // the live feed genuinely fails, the backend answers available:false
  // and the client shows the honest empty state.
  return forwardApiRequest(
    request,
    `/api/rag/news/${encodeURIComponent(symbol)}`,
  );
}
