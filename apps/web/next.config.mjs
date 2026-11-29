/** @type {import('next').NextConfig} */
import { fileURLToPath } from "node:url";
import path from "node:path";

export default {
  // Standalone output is for the Docker image only (NEXT_STANDALONE=true); local dev and `next start` use the normal build.
  ...(process.env.NEXT_STANDALONE === "true" ? { output: "standalone" } : {}), outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."),
  transpilePackages: ["@mixmatch/contracts"], reactStrictMode: true, devIndicators: false, poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
    ] }];
  },
};
