import { forwardApiRequest } from "../../../../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../../../../lib/guest";

export function POST(
  request: Request,
  context: { params: Promise<{ goalId: string }> },
) {
  if (isGuestRequest(request)) return guestReadOnly();
  return context.params.then(({ goalId }) =>
    forwardApiRequest(
      request,
      `/api/payments/mock/goals/${encodeURIComponent(goalId)}/contribute`,
    ),
  );
}
