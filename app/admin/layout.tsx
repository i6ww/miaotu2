import { headers } from 'next/headers';
import { authLink } from '@/lib/studio-navigation';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { AdminShell } from '@/components/admin/sidebar';
import { AuthSessionProvider } from '@/components/providers/session-provider';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect(authLink('/login', headers().get('x-studio-page')));
  }

  if (session.user.role !== 'admin' && session.user.role !== 'moderator') {
    redirect('/');
  }

  return (
    <AuthSessionProvider session={session}>
      <AdminShell role={session.user.role} name={session.user.name || session.user.email || ''}>
        {children}
      </AdminShell>
    </AuthSessionProvider>
  );
}

