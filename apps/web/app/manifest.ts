import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MixMatch", short_name: "MixMatch", description: "Find your people. Find your sound. Find your next opportunity.",
    start_url: "/discover", display: "standalone", background_color: "#0D0B0A", theme_color: "#0D0B0A",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
