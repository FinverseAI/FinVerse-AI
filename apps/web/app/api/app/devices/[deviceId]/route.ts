import { forwardAppSyncRequest } from "../../../../../lib/app-sync-forward";

// App sync v1: revoke a lost phone (DeviceGuard on the backend —
// a device can only revoke itself).
export async function DELETE(
  request: Request,
  context: { params: Promise<{ deviceId: string }> },
) {
  const { deviceId } = await context.params;
  return forwardAppSyncRequest(
    request,
    `/api/app/devices/${encodeURIComponent(deviceId)}`,
  );
}
