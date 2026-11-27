import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import DashboardShell from '@/components/layout/DashboardShell';
import { verifySessionToken } from '@/lib/session';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const ssoCookie = cookieStore.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;

  const supabase = await createClient();
  const { data: { user: supabaseUser } } = await supabase.auth.getUser();

  if (!ssoUser && !supabaseUser) redirect('/login');

  let fullName = 'User';
  let role: 'admin' | 'viewer' = 'viewer';

  if (ssoUser) {
    fullName = ssoUser.fullName || ssoUser.email || ssoUser.username || 'User';
    role = ssoUser.role;
  } else if (supabaseUser) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, role')
      .eq('id', supabaseUser.id)
      .single();

    fullName = profile?.full_name ?? supabaseUser.email ?? 'User';
    role     = (profile?.role ?? 'viewer') as 'admin' | 'viewer';
  }

  return (
    <DashboardShell fullName={fullName} role={role}>
      {children}
    </DashboardShell>
  );
}
