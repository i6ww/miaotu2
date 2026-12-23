import { headers } from 'next/headers';
import { authLink } from '@/lib/studio-navigation';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { RechargeProvider } from './recharge/recharge-provider';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { DashboardBackgroundWrapper } from '@/components/ui/dashboard-background-wrapper';
import { AuthSessionProvider } from '@/components/providers/session-provider';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect(authLink('/login', headers().get('x-studio-page')));
  }

  return (
    <div className="min-h-[var(--page-height)] relative overflow-hidden">
      <DashboardBackgroundWrapper />
      <AuthSessionProvider session={session}>
        <RechargeProvider initialBalance={session.user.balance}>
          <DashboardShell user={session.user}>{children}</DashboardShell>
        </RechargeProvider>
      </AuthSessionProvider>
    </div>
  );
}
