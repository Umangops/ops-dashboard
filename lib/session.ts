const SESSION_SECRET = process.env.SESSION_SECRET || 'lookupdost_zopper_secret_key_2026';

export interface UserSession {
  userId: string;
  email: string;
  username: string;
  fullName: string;
  role: 'admin' | 'viewer';
  permissions: string[];
  exp: number;
}

function base64UrlEncode(str: string): string {
  if (typeof btoa === 'function') {
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return Buffer.from(str).toString('base64url');
}

function base64UrlDecode(str: string): string {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) {
    str += '=';
  }
  if (typeof atob === 'function') {
    return atob(str);
  }
  return Buffer.from(str, 'base64').toString('utf8');
}

async function getKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(SESSION_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function createSessionToken(user: Omit<UserSession, 'exp'>): Promise<string> {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days
  const payload: UserSession = { ...user, exp };
  const data = base64UrlEncode(JSON.stringify(payload));

  const key = await getKey();
  const enc = new TextEncoder();
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  const sigArray = Array.from(new Uint8Array(sigBuffer));
  const sigStr = String.fromCharCode(...sigArray);
  const signature = base64UrlEncode(sigStr);

  return `${data}.${signature}`;
}

export async function verifySessionToken(token: string): Promise<UserSession | null> {
  try {
    const [data, signature] = token.split('.');
    if (!data || !signature) return null;

    const key = await getKey();
    const enc = new TextEncoder();

    const sigRaw = base64UrlDecode(signature);
    const sigBytes = new Uint8Array(sigRaw.length);
    for (let i = 0; i < sigRaw.length; i++) {
      sigBytes[i] = sigRaw.charCodeAt(i);
    }

    const isValid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(data));
    if (!isValid) return null;

    const payload: UserSession = JSON.parse(base64UrlDecode(data));
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}
