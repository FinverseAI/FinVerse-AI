// Bug #1 (5 Dec 2026): opening NIFTY NEXT 50 from the overview index
// cards showed h1 "%5ENSMIDCP" and "Enter a valid symbol", no price,
// while NVDA worked fine. Root cause: Next.js passes the [symbol] param
// URL-encoded on this build, and page.tsx handed symbol.toUpperCase()
// straight to StockProfile with no decode — so the profile's own
// encodeURIComponent re-encoded "%5E" into "%255E" and Yahoo never saw
// "^NSMIDCP". The fix decodes once at the page boundary, in both
// generateMetadata and StockPage. These are source-level agreement
// checks (the page is a server component, so it is never rendered in
// these tests) plus the decode behaviour the page must implement.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

const source = readSource("app/(module-two)/market/stock/[symbol]/page.tsx");

// The exact decode logic page.tsx implements, kept here so the mapping
// cases below are checked against the real behaviour, not just a regex.
function decodeSymbol(raw) {
  try {
    return decodeURIComponent(raw).toUpperCase();
  } catch {
    return raw.toUpperCase();
  }
}

test("stock page decodes the [symbol] param before upper-casing it", () => {
  // The helper exists and decodes with a safe fallback for malformed
  // escapes (a lone "%" must not throw the whole page).
  assert.match(source, /function decodeSymbol\(raw: string\): string \{/);
  assert.match(source, /return decodeURIComponent\(raw\)\.toUpperCase\(\);/);
  assert.match(source, /\} catch \{/);
  assert.match(source, /return raw\.toUpperCase\(\);/);
  // Both call sites go through the helper — no bare toUpperCase() on
  // the raw param may remain anywhere in the file.
  assert.doesNotMatch(source, /symbol\.toUpperCase\(\)/);
  assert.match(source, /const decoded = decodeSymbol\(symbol\);/);
  assert.match(source, /symbol=\{decodeSymbol\(symbol\)\}/);
  // Metadata uses the decoded symbol too, so the h1/tab title never
  // shows the raw "%5E…" segment.
  assert.match(source, /title: decoded,/);
  assert.match(source, /for \$\{decoded\}\./);
});

test("encoded index and commodity symbols decode to the Yahoo symbol", () => {
  // Every symbol the overview links with encodeURIComponent must come
  // back to the exact Yahoo symbol the guest fixtures and the backend
  // key on (benchmarks.tsx: ^NSEI, ^NSMIDCP, GC=F; overview indices:
  // ^BSESN, ^NSEBANK, ^INDIAVIX, ^IXIC, ^NSEMDCP50, SI=F).
  for (const [encoded, expected] of [
    ["%5ENSMIDCP", "^NSMIDCP"],
    ["%5ENSEI", "^NSEI"],
    ["%5EBSESN", "^BSESN"],
    ["%5ENSEBANK", "^NSEBANK"],
    ["%5EINDIAVIX", "^INDIAVIX"],
    ["%5EIXIC", "^IXIC"],
    ["%5ENSEMDCP50", "^NSEMDCP50"],
    ["GC%3DF", "GC=F"],
    ["SI%3DF", "SI=F"],
  ]) {
    assert.equal(decodeSymbol(encoded), expected, encoded);
  }
  // Plain symbols pass through unchanged, and a lower-case segment is
  // still upper-cased after decoding.
  assert.equal(decodeSymbol("NVDA"), "NVDA");
  assert.equal(decodeSymbol("reliance.ns"), "RELIANCE.NS");
  assert.equal(decodeSymbol("%5Ensmidcp"), "^NSMIDCP");
  // A malformed escape falls back to the raw segment, upper-cased,
  // instead of throwing.
  assert.equal(decodeSymbol("%"), "%");
  assert.equal(decodeSymbol("%zz"), "%ZZ");
});

test("the profile's own re-encode is single, not double, after the fix", () => {
  // stock-profile.tsx:888 re-encodes the symbol it receives for its
  // API fetches. With the page decoding once, that re-encode produces
  // the original single-encoded form — never "%255E".
  const profile = readSource(
    "app/(module-two)/market/stock/[symbol]/stock-profile.tsx",
  );
  assert.match(profile, /const encodedSymbol = encodeURIComponent\(symbol\);/);
  for (const encoded of ["%5ENSMIDCP", "GC%3DF", "%5ENSEI"]) {
    const once = encodeURIComponent(decodeSymbol(encoded));
    assert.equal(once, encoded, `${encoded} must round-trip exactly once`);
    assert.doesNotMatch(once, /%25/);
  }
});
