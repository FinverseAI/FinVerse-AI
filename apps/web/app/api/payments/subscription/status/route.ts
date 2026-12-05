import { forwardApiRequest } from "../../../../../lib/api-server";

export function GET(request: Request) {
  return forwardApiRequest(request, "/api/payments/subscription/status");
}
