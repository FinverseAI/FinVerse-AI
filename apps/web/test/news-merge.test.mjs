import assert from "node:assert/strict";
import test from "node:test";
import { mergeNewsArticles, normalizeHeadline } from "../lib/news-merge.ts";

const article = (overrides) => ({
  title: "Story",
  publisher: "Yahoo",
  publishedAt: "2026-12-02T10:00:00Z",
  url: "https://example.com/1",
  sentiment: {
    score: 0,
    label: "neutral",
    matchedPositive: [],
    matchedNegative: [],
  },
  ...overrides,
});

test("normalizeHeadline ignores case, punctuation and spacing", () => {
  assert.equal(
    normalizeHeadline("Infosys Q2 net profit rises 5%!"),
    normalizeHeadline("infosys  q2 NET profit rises 5%"),
  );
});

test("the same story from two wires appears once", () => {
  const merged = mergeNewsArticles([
    {
      symbol: "INFY.NS",
      articles: [
        article({
          title: "Infosys Q2 net profit rises 5%",
          publisher: "CNW",
          url: "https://example.com/cnw-infy",
          publishedAt: "2026-12-02T09:00:00Z",
        }),
        article({
          title: "Infosys Q2 net profit rises 5%",
          publisher: "PR Newswire",
          url: "https://example.com/prn-infy",
          publishedAt: "2026-12-02T09:05:00Z",
        }),
      ],
    },
  ]);
  assert.equal(merged.length, 1);
  // The newest copy of the story wins — the merge keeps one headline,
  // not the first wire's.
  assert.equal(merged[0].publisher, "PR Newswire");
});

test("the same URL twice appears once", () => {
  const merged = mergeNewsArticles([
    {
      symbol: "INFY.NS",
      articles: [
        article({ url: "https://example.com/same" }),
        article({ url: "https://example.com/same", title: "Other title" }),
      ],
    },
  ]);
  assert.equal(merged.length, 1);
});

test("a single-article symbol is never crowded out of the top 10", () => {
  const fresh = Array.from({ length: 9 }, (_, i) =>
    article({
      title: `HDFC story ${i}`,
      url: `https://example.com/hdfc-${i}`,
      publishedAt: `2026-12-02T1${i}:00:00Z`,
    }),
  );
  const merged = mergeNewsArticles([
    {
      symbol: "HDFCBANK.NS",
      articles: [
        ...fresh,
        article({
          title: "HDFC story 9",
          url: "https://example.com/hdfc-9",
          publishedAt: "2026-12-02T19:00:00Z",
        }),
      ],
    },
    {
      symbol: "RELIANCE.NS",
      articles: [
        article({
          title: "Reliance announces new energy push",
          publisher: "Reuters",
          url: "https://example.com/reliance-1",
          publishedAt: "2026-11-20T08:00:00Z",
        }),
      ],
    },
  ]);
  assert.equal(merged.length, 10);
  assert.ok(
    merged.some((a) => a.title === "Reliance announces new energy push"),
    "Reliance keeps one headline",
  );
});

test("round 1 takes one per symbol, round 2 fills by recency, newest first", () => {
  const merged = mergeNewsArticles([
    {
      symbol: "A",
      articles: [
        article({
          title: "A new",
          url: "https://example.com/a-new",
          publishedAt: "2026-12-02T10:00:00Z",
        }),
        article({
          title: "A old",
          url: "https://example.com/a-old",
          publishedAt: "2026-12-01T10:00:00Z",
        }),
      ],
    },
    {
      symbol: "B",
      articles: [
        article({
          title: "B new",
          url: "https://example.com/b-new",
          publishedAt: "2026-12-02T09:00:00Z",
        }),
      ],
    },
  ]);
  assert.deepEqual(
    merged.map((a) => a.title),
    ["A new", "B new", "A old"],
  );
});

test("empty feeds merge to an empty list, never invented headlines", () => {
  assert.deepEqual(mergeNewsArticles([]), []);
  assert.deepEqual(mergeNewsArticles([{ symbol: "X", articles: [] }]), []);
});
