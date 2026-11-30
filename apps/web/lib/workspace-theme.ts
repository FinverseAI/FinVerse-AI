export const workspaceThemeCookie = "finverse-dashboard-theme";

export type WorkspaceTheme = "light" | "dark";

export function parseWorkspaceTheme(value?: string): WorkspaceTheme {
  // Phase 1 — Forest & Volt: light is the default canvas (plan v1.0
  // §1/§3). Only an explicit stored "dark" keeps the forest theme.
  return value === "dark" ? "dark" : "light";
}
