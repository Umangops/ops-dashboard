import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import DashboardShell from '@/components/layout/DashboardShell';
import { verifySessionToken } from '@/lib/session';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const ssoCookie = cookieStore.get('lookupdost_session')?.value;
  const ssoUser = ssoCookie ? await verifySessionToken(ssoCookie) : null;

  if (!ssoUser) redirect('/login');

  const fullName = ssoUser.fullName || ssoUser.username || ssoUser.email || 'User';
  const role: 'admin' | 'viewer' = ssoUser.role === 'admin' ? 'admin' : 'viewer';

  return (
    <DashboardShell fullName={fullName} role={role}>
      {children}
    </DashboardShell>
  );
}
