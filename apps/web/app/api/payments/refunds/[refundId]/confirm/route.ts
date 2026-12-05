import { forwardApiRequest } from "../../../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../../../lib/guest";

export function POST(
  request: Request,
  context: { params: Promise<{ refundId: string }> },
) {
  if (isGuestRequest(request)) return guestReadOnly();
  return context.params.then(({ refundId }) =>
    forwardApiRequest(
      request,
      `/api/payments/refunds/${encodeURIComponent(refundId)}/confirm`,
    ),
  );
}
