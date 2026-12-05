import { forwardApiRequest } from "../../../../lib/api-server";
import {
  guestJson,
  guestProfileResponse,
  isGuestRequest,
} from "../../../../lib/guest";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  // TEMPORARY dev-only guest demo — remove before shipping. Served
  // only when GUEST_LOGIN_ENABLED=true (checked in isGuestRequest).
  // Guests get the fixture goal with no recorded milestones.
  if (isGuestRequest(request)) {
    const goal = guestProfileResponse().goals.find((item) => item.id === id);
    if (!goal)
      return guestJson({ message: "This goal no longer exists." }, 404);
    return guestJson({ ...goal, milestones: [] });
  }
  return forwardApiRequest(request, `/api/goals/${encodeURIComponent(id)}`);
}
