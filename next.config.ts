import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native-ish Node libraries used only in route handlers; keep them out of the server bundle.
  serverExternalPackages: ["@react-pdf/renderer", "exceljs"],
  // The PDF route reads embedded fonts from disk at runtime; make sure they ship with the build output.
  experimental: {
    // Receipt photos (downscaled in the browser) and voice notes go through Server Actions.
    // Per-type caps (8 MB image / 10 MB audio) are enforced in the action; this is the transport ceiling.
    serverActions: { bodySizeLimit: "12mb" },
  },
  poweredByHeader: false,
  async headers() {
    const https = (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://");
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // The voice recorder needs the microphone on our own origin only.
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=()" },
      ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
    ];
    return [
      { source: "/:path*", headers: base },
      // Portal URLs carry a bearer token: never send them as Referer, never index or cache them publicly.
      {
        source: "/portal/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/projects/[id]/estimate/pdf": ["./assets/fonts/**"],
  },
};

export default nextConfig;
