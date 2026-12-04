import "@app/shared/web";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const appDir = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(appDir, "../..");
const turbopackRoot = existsSync(join(workspaceRoot, "packages")) ? workspaceRoot : appDir;

const rawAllowedDevOrigins = process.env.NEXT_ALLOWED_DEV_ORIGINS?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function addOriginWithWs(sources: Set<string>, rawUrl?: string): void {
  if (!rawUrl) return;
  try {
    const parsed = new URL(rawUrl);
    sources.add(parsed.origin);
    if (parsed.protocol === "https:") {
      sources.add(`wss://${parsed.host}`);
    } else if (parsed.protocol === "http:") {
      sources.add(`ws://${parsed.host}`);
    }
  } catch {
    // Ignore malformed env URL; default 'self' remains active
  }
}

function buildConnectSources(rawApiUrl: string, isProd: boolean): string {
  const sources = new Set<string>(["'self'"]);
  addOriginWithWs(sources, rawApiUrl);
  addOriginWithWs(sources, process.env.NEXT_PUBLIC_WS_URL);
  addOriginWithWs(sources, process.env.NEXT_PUBLIC_SOCKET_URL);
  if (!isProd) {
    sources.add("ws://localhost:*");
    sources.add("ws://127.0.0.1:*");
  }
  return Array.from(sources).join(" ");
}

function buildSecurityHeaders(options: { allowEmbed: boolean }) {
  const isProd = process.env.NODE_ENV === "production";
  const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
  const scriptSrc = isProd ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'";
  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    `connect-src ${buildConnectSources(rawApiUrl, isProd)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${options.allowEmbed ? "*" : "'none'"}`,
  ].join("; ");

  const headers: { key: string; value: string }[] = [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];

  if (!options.allowEmbed) {
    headers.push({ key: "X-Frame-Options", value: "DENY" });
  }

  if (isProd) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=31536000; includeSubDomains",
    });
  }

  return headers;
}

const nextConfig: NextConfig = {
  typedRoutes: true,
  reactCompiler: true,
  turbopack: {
    root: turbopackRoot,
  },
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  ...(rawAllowedDevOrigins && rawAllowedDevOrigins.length > 0
    ? { allowedDevOrigins: rawAllowedDevOrigins }
    : {}),
  async headers() {
    return [
      {
        source: "/((?!embed(?:/|$)).*)",
        headers: buildSecurityHeaders({ allowEmbed: false }),
      },
      {
        source: "/embed/:path*",
        headers: buildSecurityHeaders({ allowEmbed: true }),
      },
    ];
  },
  async rewrites() {
    const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    const apiUrl = rawApiUrl.replace("//localhost:", "//127.0.0.1:");
    return [
      {
        source: "/health",
        destination: `${apiUrl}/health`,
      },
      {
        source: "/api/auth/:path*",
        destination: `${apiUrl}/api/auth/:path*`,
      },
      {
        source: "/api/v1/:path*",
        destination: `${apiUrl}/api/v1/:path*`,
      },
      {
        source: "/integrations/:path*",
        destination: `${apiUrl}/integrations/:path*`,
      },
      {
        source: "/webhooks/:path*",
        destination: `${apiUrl}/webhooks/:path*`,
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
