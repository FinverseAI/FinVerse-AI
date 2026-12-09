/**
 * Mock (demo) payment gateway flag — mirrors the GUEST_LOGIN_ENABLED
 * pattern in lib/guest.ts. Server pages read the env var and pass a
 * boolean prop down; client components never read the env directly.
 * The backend enforces the same flag on the mock endpoints, so the
 * UI can never demo-pay against a server that has it off.
 *
 * Default off everywhere: only the exact string "true" enables it.
 */
export function parseMockPaymentsFlag(
  value: string | undefined | null,
): boolean {
  return value?.trim().toLowerCase() === "true";
}

/** Server-only: read MOCK_PAYMENTS_ENABLED for the page prop. */
export function isMockPaymentsEnabled(): boolean {
  return parseMockPaymentsFlag(process.env.MOCK_PAYMENTS_ENABLED);
}

export type MockPaymentMethod = "UPI" | "CARD" | "NETBANKING";

export const MOCK_METHODS: Array<{ id: MockPaymentMethod; label: string }> = [
  { id: "UPI", label: "UPI" },
  { id: "CARD", label: "Card" },
  { id: "NETBANKING", label: "NetBanking" },
];

/** Demo orders/subscriptions carry a `demo_` id prefix (backend). */
export function isDemoPaymentId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("demo_");
}
