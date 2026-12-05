import { forwardApiRequest } from "../../../../../lib/api-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await context.params;
  return forwardApiRequest(
    request,
    `/api/payments/${encodeURIComponent(orderId)}/status`,
  );
}
