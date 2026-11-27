import { NextResponse, type NextRequest } from 'next/server';
import { verifySessionToken } from '@/lib/session';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const publicPaths = ['/login', '/preview', '/api/auth'];
  const isPublic = publicPaths.some((p) => pathname.startsWith(p));

  // Check SalesDost SSO session cookie
  const ssoCookie = request.cookies.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;
  const isAuthenticated = Boolean(ssoUser);

  // Not logged in → send to login
  if (!isAuthenticated && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // Logged in, on login page → send to dashboard
  if (isAuthenticated && pathname === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/hitachi';
    return NextResponse.redirect(url);
  }

  return NextResponse.next({ request });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
