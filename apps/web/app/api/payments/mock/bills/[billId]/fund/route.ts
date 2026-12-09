import { forwardApiRequest } from "../../../../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../../../../lib/guest";

export function POST(
  request: Request,
  context: { params: Promise<{ billId: string }> },
) {
  if (isGuestRequest(request)) return guestReadOnly();
  return context.params.then(({ billId }) =>
    forwardApiRequest(
      request,
      `/api/payments/mock/bills/${encodeURIComponent(billId)}/fund`,
    ),
  );
}
