import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const ssoBaseUrl = process.env.SALESDOST_SSO_URL || 'https://salesdost.zopper.com';
  const clientId = process.env.SALESDOST_CLIENT_ID || 'sd_lookupdost_2026';

  const rawHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  const isLocal = rawHost.includes('localhost') || rawHost.includes('127.0.0.1');
  const origin = isLocal ? `http://${rawHost}` : `https://${rawHost}`;

  // When basePath is configured, callback is under /lookupdost
  const redirectUri = process.env.SALESDOST_REDIRECT_URI || `${origin}/lookupdost/api/auth/callback/salesdost`;

  const returnTo = request.nextUrl.searchParams.get('return_to') || '/hitachi';
  const random = crypto.randomBytes(16).toString('hex');
  const state = `${random}_${Buffer.from(returnTo).toString('base64url')}`;

  const authorizeUrl = new URL('/api/oauth/authorize', ssoBaseUrl);
  authorizeUrl.searchParams.set('client_id', clientId);
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('prompt', 'select_account'); // Enforce choose account screen on SalesDost SSO

  const response = NextResponse.redirect(authorizeUrl.toString());
  response.cookies.set('oauth_state', state, {
    httpOnly: true,
    secure: !isLocal,
    sameSite: 'lax',
    maxAge: 300,
    path: '/',
  });

  return response;
}
