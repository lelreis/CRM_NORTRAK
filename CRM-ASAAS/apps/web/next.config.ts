import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3333";

const nextConfig: NextConfig = {
  // O navegador fala só com o painel (mesma origem); /api/* é repassado para a API.
  // Assim o cookie de sessão é first-party, httpOnly e SameSite=Lax.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  poweredByHeader: false,
};

export default nextConfig;
