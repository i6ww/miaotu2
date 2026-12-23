'use client';

import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';
import { usePathname } from 'next/navigation';
import type { SafeUser } from '@/types';
import { Header } from '@/components/layout/header';
import { StudioShell } from './studio-shell';
import { Sidebar } from '@/components/layout/sidebar';
import { AnnouncementBanner } from '@/components/ui/announcement';

interface DashboardShellProps {
  user: SafeUser;
  children: React.ReactNode;
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  const pathname = usePathname();
  const { balance } = useRecharge();
  if (['/image', '/batch-image', '/video', '/history', '/recharge', '/billing', '/invite', '/workspace', '/square', '/video/character-card'].includes(pathname) || pathname.startsWith('/square/user/')) {
    return <StudioShell user={user} activePath={pathname}>{children}</StudioShell>;
  }

  if (pathname.startsWith('/workspace/')) {
    return <main className="relative z-10 h-[var(--page-height)] overflow-hidden">{children}</main>;
  }

  return (
    <>
      <Header user={user} balance={balance} />
      <div className="flex relative z-10 min-h-[var(--page-height)]">
        <Sidebar user={user} balance={balance} />
        <main className="flex-1 min-w-0 lg:ml-56 p-4 lg:p-8 mt-14 pb-24 lg:pb-8">
          <AnnouncementBanner />
          <div className="animate-rise">{children}</div>
        </main>
      </div>
    </>
  );
}
