import { forwardAppSyncRequest } from "../../../../lib/app-sync-forward";

// App sync v1: device-token sync for the local-first phone app. The
// dedicated forwarder passes X-Device-Id / X-Device-Secret /
// X-Idempotency-Key through with no session cookie and no web-origin
// check (forwardApiRequest would 403 a phone call).
export function POST(request: Request) {
  return forwardAppSyncRequest(request, "/api/app/sync");
}
