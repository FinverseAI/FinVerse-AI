/**
 * News merge for the Market page's 10-headline rail (item: news dedupe).
 *
 * Two real defects in the old inline merge (market.tsx):
 * 1. It deduped by URL only. The same story syndicated through two
 *    wires (e.g. Infosys via CNW and via PR Newswire) arrives with
 *    different URLs and different publishers, so it appeared twice.
 *    Headlines are now deduped by normalized title as well.
 * 2. It took a flat global top-10 by recency. A symbol with one
 *    article (e.g. Reliance) could be crowded out entirely by
 *    symbols with many fresh stories. The merge now guarantees one
 *    headline per symbol that has one, then fills the remaining slots
 *    by recency.
 *
 * Pure and tested — market.tsx only calls it.
 */

import type { NewsArticle } from "./rag";

/** Lowercase, letters/digits only, single spaces — so "Infosys Q2 net
 *  profit rises 5%!" and "Infosys Q2 net profit rises 5%" match. */
export function normalizeHeadline(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function mergeNewsArticles(
  perSymbol: { symbol: string; articles: NewsArticle[] }[],
  limit = 10,
): NewsArticle[] {
  // Dedupe globally: same URL, or same normalized headline (same
  // story through two wires). The first symbol's copy wins.
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const bySymbol: { symbol: string; articles: NewsArticle[] }[] = [];
  for (const { symbol, articles } of perSymbol) {
    const kept: NewsArticle[] = [];
    const sorted = [...articles].sort((a, b) =>
      b.publishedAt.localeCompare(a.publishedAt),
    );
    for (const article of sorted) {
      if (seenUrls.has(article.url)) continue;
      const titleKey = normalizeHeadline(article.title);
      if (titleKey && seenTitles.has(titleKey)) continue;
      seenUrls.add(article.url);
      if (titleKey) seenTitles.add(titleKey);
      // Groww Phase 3 (G15): keep the source symbol on the article
      // so the overview rail can summarise the headline against it.
      kept.push({ ...article, symbol });
    }
    bySymbol.push({ symbol, articles: kept });
  }

  // Round 1 — one headline per symbol (its newest), in symbol order,
  // so a single-article symbol can never be crowded out.
  const picked: NewsArticle[] = [];
  const pickedUrls = new Set<string>();
  for (const { articles } of bySymbol) {
    if (picked.length >= limit) break;
    const first = articles[0];
    if (first) {
      picked.push(first);
      pickedUrls.add(first.url);
    }
  }
  // Round 2 — fill the remaining slots by recency.
  const rest = bySymbol
    .flatMap(({ articles }) => articles)
    .filter((article) => !pickedUrls.has(article.url))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  for (const article of rest) {
    if (picked.length >= limit) break;
    picked.push(article);
  }
  // Display order stays newest-first.
  picked.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return picked;
}
