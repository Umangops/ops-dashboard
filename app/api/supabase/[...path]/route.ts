import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/session';

export const dynamic = 'force-dynamic';

async function handleProxy(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  // 1. Session authentication check — enforce SalesDost SSO session
  const sessionCookie = request.cookies.get('lookupdost_session')?.value;
  const session = sessionCookie ? await verifySessionToken(sessionCookie) : null;

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized: Session required' }, { status: 401 });
  }

  // 2. Resolve target URL
  const { path } = await params;
  const targetPath = (path || []).join('/');
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://cvaukaariozbpfpvezfu.supabase.co';
  const targetUrl = `${supabaseUrl.replace(/\/+$/, '')}/${targetPath}${request.nextUrl.search || ''}`;

  // 3. Prepare headers for upstream Supabase
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'sb_secret_i_HL4J9OxERnA2WNF31lfg_DZ5z3rbO';
  const headers = new Headers();

  // Forward client headers
  const forwardHeaderNames = [
    'accept',
    'content-type',
    'prefer',
    'range',
    'range-unit',
    'accept-profile',
    'content-profile',
    'x-client-info',
  ];

  for (const name of forwardHeaderNames) {
    const val = request.headers.get(name);
    if (val) {
      headers.set(name, val);
    }
  }

  // Inject Service Role Key
  headers.set('apikey', serviceRoleKey);
  headers.set('Authorization', `Bearer ${serviceRoleKey}`);

  // 4. Prepare body if method has body
  let body: ArrayBuffer | undefined = undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > 0) {
      body = buf;
    }
  }

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
    });

    const responseHeaders = new Headers();
    const forwardResponseHeaders = [
      'content-type',
      'content-range',
      'content-location',
      'preference-applied',
      'range-unit',
      'location',
    ];

    for (const name of forwardResponseHeaders) {
      const val = upstreamRes.headers.get(name);
      if (val) {
        responseHeaders.set(name, val);
      }
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upstream request failed';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
export const HEAD = handleProxy;
