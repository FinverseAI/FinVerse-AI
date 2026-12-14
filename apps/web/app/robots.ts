import type { MetadataRoute } from "next";
import { webOrigin } from "../lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/auth/", "/dashboard", "/onboarding"],
    },
    sitemap: `${webOrigin()}/sitemap.xml`,
  };
}
