import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createClient() {
  const cookieStore = await cookies();

  // Only use service role key if it looks like a real JWT (starts with eyJ).
  // The docker-compose default is a placeholder that Supabase rejects.
  const srk = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiKey = (srk && srk.startsWith('eyJ'))
    ? srk
    : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  return createServerClient(
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!,
    apiKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component — cookie setting is handled by middleware
          }
        },
      },
    },
  );
}
