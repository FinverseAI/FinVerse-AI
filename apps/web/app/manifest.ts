import type { MetadataRoute } from "next";

/**
 * Week 6 (21 Dec 2026): the web app manifest, so FinVerse can be
 * installed to a phone's home screen or a desktop. Opens on the
 * dashboard (the sign-in guard sends signed-out visitors to login).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FinVerse",
    short_name: "FinVerse",
    description:
      "Budget in rupees, track bills and goals, and ask FinVerse AI what's behind your numbers.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FAF6EC",
    theme_color: "#FAF6EC",
    categories: ["finance", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
