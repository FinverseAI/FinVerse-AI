import { forwardApiRequest } from "../../../../../lib/api-server";

export function GET(
  request: Request,
  context: { params: Promise<{ refundId: string }> },
) {
  return context.params.then(({ refundId }) =>
    forwardApiRequest(
      request,
      `/api/payments/refunds/${encodeURIComponent(refundId)}`,
    ),
  );
}
