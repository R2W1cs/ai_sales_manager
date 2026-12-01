import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/inbox",
  "/pipeline",
  "/products",
  "/analytics",
  "/playground",
  "/website",
  "/settings",
  "/onboarding",
  "/operator",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function hasSessionCookie(request: NextRequest): boolean {
  return (
    request.cookies.has("better-auth.session_token") ||
    request.cookies.has("__Secure-better-auth.session_token")
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  if (!hasSessionCookie(request)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/inbox/:path*",
    "/pipeline/:path*",
    "/products/:path*",
    "/analytics/:path*",
    "/playground/:path*",
    "/website/:path*",
    "/settings/:path*",
    "/onboarding/:path*",
    "/operator/:path*",
  ],
};
