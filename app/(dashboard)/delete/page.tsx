import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import DeletePage from '@/components/DeletePage';

export default async function DeleteRecordsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') redirect('/hitachi');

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
