import { NextRequest, NextResponse } from 'next/server';
import { createSessionToken } from '@/lib/session';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  const rawHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  const isLocal = rawHost.includes('localhost') || rawHost.includes('127.0.0.1');
  const origin = isLocal ? `http://${rawHost}` : `https://${rawHost}`;
  const loginUrl = new URL('/lookupdost/login', origin);

  if (error || !code) {
    loginUrl.searchParams.set('error', error || 'no_code');
    return NextResponse.redirect(loginUrl.toString());
  }

  const ssoBaseUrl = process.env.SALESDOST_SSO_URL || 'https://salesdost.zopper.com';
  const clientId = process.env.SALESDOST_CLIENT_ID || 'sd_lookupdost_2026';
  const clientSecret = process.env.SALESDOST_CLIENT_SECRET || 'f5a918e7c10b42de863d0b2f518e390c9162ab89c02e5f17d3a8264e107b539c';
  const redirectUri = process.env.SALESDOST_REDIRECT_URI || `${origin}/lookupdost/api/auth/callback/salesdost`;

  try {
    // 1. Exchange authorization code for access token
    const tokenUrl = new URL('/api/oauth/token', ssoBaseUrl);
    const tokenRes = await fetch(tokenUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      console.error('[SSO CALLBACK] Token exchange failed:', errText);
      loginUrl.searchParams.set('error', 'token_failed');
      return NextResponse.redirect(loginUrl.toString());
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData.access_token;

    // 2. Fetch UserInfo & Permissions from SalesDost
    const userInfoUrl = new URL('/api/oauth/userinfo', ssoBaseUrl);
    const userRes = await fetch(userInfoUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!userRes.ok) {
      console.error('[SSO CALLBACK] UserInfo fetch failed:', await userRes.text());
      loginUrl.searchParams.set('error', 'userinfo_failed');
      return NextResponse.redirect(loginUrl.toString());
    }

    const userData = await userRes.json();
    const permissions: string[] = userData.permissions || [];

    // 3. Check Permissions for Ops Dashboard (LookupDost)
    let role: 'admin' | 'viewer' | null = null;
    if (permissions.includes('OPS_ADMIN')) {
      role = 'admin';
    } else if (permissions.includes('OPS_VIEW')) {
      role = 'viewer';
    }

    if (!role) {
      console.warn(`[SSO CALLBACK] User ${userData.email} denied access: missing OPS_ADMIN or OPS_VIEW.`);
      loginUrl.searchParams.set('error', 'unauthorized');
      return NextResponse.redirect(loginUrl.toString());
    }

    // 4. Create secure signed Session
    const sessionToken = await createSessionToken({
      userId: userData.id,
      email: userData.email,
      username: userData.username,
      fullName: userData.employee?.name || userData.username || userData.email,
      role,
      permissions,
    });

    // Extract return_to from state if provided
    const state = searchParams.get('state');
    let returnTo = '/lookupdost/hitachi';
    if (state && state.includes('_')) {
      try {
        const b64 = state.split('_')[1];
        const decoded = Buffer.from(b64, 'base64url').toString('utf-8');
        if (decoded.startsWith('/') && !decoded.startsWith('//')) {
          returnTo = `/lookupdost${decoded.replace(/^\/lookupdost/, '')}`;
        }
      } catch (e) {}
    }

    const targetUrl = new URL(returnTo, origin);
    const response = NextResponse.redirect(targetUrl.toString());

    response.cookies.set('lookupdost_session', sessionToken, {
      httpOnly: true,
      secure: !isLocal,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    return response;
  } catch (err) {
    console.error('[SSO CALLBACK] Exception during callback:', err);
    loginUrl.searchParams.set('error', 'server_error');
    return NextResponse.redirect(loginUrl.toString());
  }
}
