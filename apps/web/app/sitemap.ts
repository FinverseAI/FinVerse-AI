import type { MetadataRoute } from "next";
import { webOrigin } from "../lib/env";

/**
 * Only the landing page is public: every app page needs an account,
 * and /auth is kept out of search results (see robots.ts), so the
 * sitemap lists the one page a search engine should index.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${webOrigin()}/`,
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
