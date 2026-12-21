import { forwardApiRequest } from "../../../../lib/api-server";
import { guestReadOnly, isGuestRequest } from "../../../../lib/guest";

// Week 6 (21 Dec 2026): bulk import of transactions from a bank CSV.
export function POST(request: Request) {
  // TEMPORARY dev-only guest demo — remove before shipping. Guest mode
  // is read-only.
  if (isGuestRequest(request)) return guestReadOnly();
  return forwardApiRequest(request, "/api/transactions/import");
}
