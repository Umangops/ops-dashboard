import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import DeletePage from '@/components/DeletePage';
import { verifySessionToken } from '@/lib/session';

export default async function DeleteRecordsPage() {
  const cookieStore = await cookies();
  const ssoCookie = cookieStore.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;

  const supabase = await createClient();
  const {
    data: { user: supabaseUser },
  } = await supabase.auth.getUser();

  if (!ssoUser && !supabaseUser) redirect('/login');

  let role: string = 'viewer';
  if (ssoUser) {
    role = ssoUser.role;
  } else if (supabaseUser) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', supabaseUser.id)
      .single();
    role = profile?.role ?? 'viewer';
  }

  if (role !== 'admin') redirect('/hitachi');

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-ink">Delete Records</h1>
        <p className="mt-0.5 text-sm text-ink-3">
          Upload a CSV or Excel file with Plan ID and Brand columns to remove records from the database.
        </p>
      </div>
      <DeletePage />
    </div>
  );
}
