import type { MetadataRoute } from "next";

/** Lets phones and desktop browsers install the site as an app; it opens on the logo upload. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/draw",
    name: "PaceCasso",
    short_name: "PaceCasso",
    description: "Upload a logo or a picture and get a running route that draws it on New York City streets.",
    start_url: "/create",
    scope: "/",
    display: "standalone",
    background_color: "#f7f4ee",
    theme_color: "#ffffff",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
