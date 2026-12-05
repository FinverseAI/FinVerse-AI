/**
 * Deep-link cleanup (command palette, item 6): a ?dialog= / ?id= /
 * ?alert= URL is a one-shot trigger that opens a form on load. Once
 * the form closes, the trigger is stripped from the URL so picking
 * the same action again navigates fresh and reopens the form —
 * otherwise the second pick would be a no-op navigation to the URL
 * already shown. Only the named params are stripped; other query
 * params are kept. The call is a no-op when none of them is present.
 */
export function clearDeepLinkParams(
  router: { replace: (href: string) => void },
  pathname: string,
  params: string[],
): void {
  try {
    if (typeof window === "undefined") return;
    const search = new URLSearchParams(window.location.search);
    if (!params.some((param) => search.has(param))) return;
    for (const param of params) search.delete(param);
    const next = search.toString();
    router.replace(next ? `${pathname}?${next}` : pathname);
  } catch {
    // Non-fatal: the URL just keeps the trigger.
  }
}
