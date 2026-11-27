import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import UploadHistoryTable from '@/components/UploadHistoryTable';
import ImportTemplateButtons from '@/components/ImportTemplateButtons';
import { verifySessionToken } from '@/lib/session';

export default async function UploadsPage() {
  const cookieStore = await cookies();
  const ssoCookie = cookieStore.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;

  if (!ssoUser) redirect('/login');
  if (ssoUser.role !== 'admin') redirect('/hitachi');

  const supabase = await createClient();

  // Fetch all imports, newest first
  const { data: imports } = await supabase
    .from('imports')
    .select('id, brand, file_name, uploaded_by_name, total_rows, inserted, updated, skipped, created_at, type')
    .order('created_at', { ascending: false });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Upload History</h1>
          <p className="mt-0.5 text-sm text-ink-3">
            All Excel imports across every brand, newest first.
          </p>
        </div>
        <ImportTemplateButtons />
      </div>

      <UploadHistoryTable imports={imports ?? []} />
    </div>
  );
}
