import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import IncentivePage from '@/components/IncentivePage';

export default async function IncentiveRoute() {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .single();

  const isAdmin = profile?.role === 'admin';

  const { data: dates } = await supabase
    .from('incentive_uploads')
    .select('as_on_date, row_count')
    .order('as_on_date', { ascending: false });

  return (
    <IncentivePage
      initialDates={dates ?? []}
      userId={user.id}
      userName={(profile as { full_name?: string } | null)?.full_name ?? user.email ?? 'Unknown'}
      isAdmin={isAdmin}
    />
  );
}
