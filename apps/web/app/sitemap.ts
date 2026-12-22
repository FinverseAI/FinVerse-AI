import type { MetadataRoute } from "next";
import { webOrigin } from "../lib/env";

/**
 * Public pages only: every app page needs an account, and /auth is kept
 * out of search results (see robots.ts). Week 3 (20 Dec 2026) adds the
 * legal pages, which anyone should be able to find.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${webOrigin()}/`,
      changeFrequency: "weekly",
      priority: 1,
    },
    ...[
      "privacy",
      "terms",
      "ai-disclaimer",
      "refunds",
      "support",
      "grievance",
    ].map((page) => ({
      url: `${webOrigin()}/legal/${page}`,
      changeFrequency: "monthly" as const,
      priority: 0.3,
    })),
  ];
}
