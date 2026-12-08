import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  // If direct Supabase credentials are available (local dev), use them.
  // Production Docker deployment omits NEXT_PUBLIC_SUPABASE_URL and routes
  // through the /api/supabase proxy instead.
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }

  const url =
    typeof window !== 'undefined'
      ? `${window.location.origin}/lookupdost/api/supabase`
      : `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3032'}/lookupdost/api/supabase`;

  return createBrowserClient(
    url,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_anon_key',
  );
}
