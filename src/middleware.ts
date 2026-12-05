import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";

const PROTECTED_PAGE_PREFIXES = ["/onboarding", "/monitor", "/billing"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasCookieToken = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim());

  const isProtectedPage = PROTECTED_PAGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isProtectedPage && !hasCookieToken) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/onboarding/:path*", "/monitor/:path*", "/billing/:path*"],
};
