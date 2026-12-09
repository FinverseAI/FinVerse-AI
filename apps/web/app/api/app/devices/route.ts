import { forwardAppSyncRequest } from "../../../../lib/app-sync-forward";

// App sync v1: device registration (no auth, rate-limited in the
// backend service). The dedicated forwarder passes the device
// headers through with no session cookie and no web-origin check.
export function POST(request: Request) {
  return forwardAppSyncRequest(request, "/api/app/devices");
}
