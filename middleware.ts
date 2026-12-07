import { NextResponse, type NextRequest } from 'next/server';
import { verifySessionToken } from '@/lib/session';

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Check SalesDost SSO session cookie
  const ssoCookie = request.cookies.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;
  const isAuthenticated = Boolean(ssoUser);

  // Logged in, on login page → send to dashboard
  if (isAuthenticated && pathname === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/hitachi';
    url.search = '';
    return NextResponse.redirect(url);
  }

  // Public/internal paths that don't need redirect
  if (pathname.startsWith('/api/auth') || pathname.startsWith('/api/template') || pathname.startsWith('/preview')) {
    return NextResponse.next({ request });
  }

  // Only allow /login if there's an explicit error param (so the user can see why access was denied)
  if (pathname === '/login' && searchParams.has('error')) {
    return NextResponse.next({ request });
  }

  // Not logged in (or visiting /login without error) → redirect directly to SalesDost SSO (opens Choose Account screen)
  if (!isAuthenticated) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const authUrl = request.nextUrl.clone();
    authUrl.pathname = '/api/auth/salesdost';
    if (pathname !== '/login' && pathname !== '/') {
      authUrl.searchParams.set('return_to', pathname + request.nextUrl.search);
    }
    return NextResponse.redirect(authUrl);
  }

  return NextResponse.next({ request });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
