import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Always allow auth callback
  if (pathname.startsWith('/auth/callback')) {
    return NextResponse.next();
  }

  // Enforce strict privacy & referrer isolation on recovery URLs
  if (pathname.startsWith('/recover')) {
    const response = NextResponse.next();
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  }

  // Enforce private no-cache / no-index headers on Platform Control Centre routes
  if (
    pathname.startsWith('/platform-admin') ||
    pathname.startsWith('/api/platform-admin')
  ) {
    const response = NextResponse.next();
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  }

  // Always allow public, auth, invite, and linking routes without modifying session cookies
  if (
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/link-account' ||
    pathname.startsWith('/join/') ||
    pathname.startsWith('/i/') ||
    pathname.startsWith('/invite/') ||
    pathname.startsWith('/decline/') ||
    pathname.startsWith('/guarantor/')
  ) {
    return NextResponse.next();
  }

  // All other routes just continue
  // ❌ No Supabase client
  // ❌ No cookies touched
  // ❌ No auth checks
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - and assets like svg, png, jpg, etc.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
