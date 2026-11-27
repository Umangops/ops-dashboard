import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import DeletePage from '@/components/DeletePage';
import { verifySessionToken } from '@/lib/session';

export default async function DeleteRecordsPage() {
  const cookieStore = await cookies();
  const ssoCookie = cookieStore.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;

  if (!ssoUser) redirect('/login');
  if (ssoUser.role !== 'admin') redirect('/hitachi');

  const userId = ssoUser.userId || 'admin';
  const userName = ssoUser.fullName || ssoUser.username || ssoUser.email || 'Admin';

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-ink">Delete Records</h1>
        <p className="mt-0.5 text-sm text-ink-3">
          Upload a CSV or Excel file with Plan ID and Brand columns to remove records from the database.
        </p>
      </div>
      <DeletePage userId={userId} userName={userName} />
    </div>
  );
}
