import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { verifySessionToken } from '@/lib/session';
import IncentivePage from '@/components/IncentivePage';

export default async function IncentiveRoute() {
  const cookieStore = await cookies();
  const ssoCookie = cookieStore.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;
  if (!ssoUser) redirect('/login');

  const isAdmin = ssoUser.role === 'admin';
  const userId = ssoUser.userId || 'user';
  const userName = ssoUser.fullName || ssoUser.username || ssoUser.email || 'Unknown';

  const supabase = await createClient();
  const { data: dates } = await supabase
    .from('incentive_uploads')
    .select('as_on_date, row_count')
    .order('as_on_date', { ascending: false });

  return (
    <IncentivePage
      initialDates={dates ?? []}
      userId={userId}
      userName={userName}
      isAdmin={isAdmin}
    />
  );
}
