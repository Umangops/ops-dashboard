import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  const url =
    typeof window !== 'undefined'
      ? `${window.location.origin}/lookupdost/api/supabase`
      : `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3032'}/lookupdost/api/supabase`;

  return createBrowserClient(
    url,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_anon_key',
  );
}
