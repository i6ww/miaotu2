import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { AuthSessionProvider } from '@/components/providers/session-provider';
import styles from './auth.module.css';

export const metadata: Metadata = {
  title: '\u79d2\u56feAI \u00b7 \u767b\u5f55\u4e0e\u6ce8\u518c',
  description: '\u767b\u5f55\u6216\u6ce8\u518c\u79d2\u56feAI \u8d26\u53f7',
};

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  return (
    <AuthSessionProvider session={session}>
      <div className={styles.auth}>
        <div className={styles.space} aria-hidden="true">
          <div className={styles.floor} />
        </div>
        {children}
      </div>
    </AuthSessionProvider>
  );
}
