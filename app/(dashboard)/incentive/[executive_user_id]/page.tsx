import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import IncentiveExecutivePage from '@/components/IncentiveExecutivePage';

interface Props {
  params: Promise<{ executive_user_id: string }>;
}

export default async function ExecutiveDetailRoute({ params }: Props) {
  const { executive_user_id } = await params;
  const id = decodeURIComponent(executive_user_id);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  const isAdmin = profile?.role === 'admin';

  // Fetch ALL entries for this executive (all upload dates)
  const { data: entries } = await supabase
    .from('incentive_entries')
    .select('*')
    .eq('executive_user_id', id)
    .order('as_on_date', { ascending: true });

  if (!entries || entries.length === 0) {
    redirect('/incentive');
  }

  // Upload dates for "tracked since" info
  const { data: uploads } = await supabase
    .from('incentive_uploads')
    .select('as_on_date')
    .order('as_on_date', { ascending: true });

  return (
    <IncentiveExecutivePage
      executiveId={id}
      entries={entries}
      uploadCount={uploads?.length ?? 0}
      isAdmin={isAdmin}
    />
  );
}
