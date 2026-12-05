import { forwardApiRequest } from "../../../../../../lib/api-server";

export function GET(
  request: Request,
  context: { params: Promise<{ payoutId: string }> },
) {
  return context.params.then(({ payoutId }) =>
    forwardApiRequest(
      request,
      `/api/payments/payouts/${encodeURIComponent(payoutId)}/status`,
    ),
  );
}
