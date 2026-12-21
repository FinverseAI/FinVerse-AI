import { forwardApiRequest } from "../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../lib/guest";

// Week 6 (21 Dec 2026): pause, resume, edit or delete a recurring rule.
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, `/api/recurring/${encodeURIComponent(id)}`);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, `/api/recurring/${encodeURIComponent(id)}`);
}
