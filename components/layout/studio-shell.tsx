'use client';
import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccountMenu } from './account-menu';
import { GroupContact } from './group-contact';
import {
  Bell, CirclePlus, Coins, History, Image as Picture, Images, LayoutGrid,
  ListChecks, Menu, MessageSquare, User, Video, Workflow,
} from 'lucide-react';
import { useSiteConfig } from '@/components/providers/site-config-provider';
import { AnnouncementBanner } from '@/components/ui/announcement';
import { formatBalance } from '@/lib/utils';
import type { SafeUser } from '@/types';
import styles from './studio-shell.module.css';

const links = [
  { href: '/image', icon: Picture, label: '\u56fe\u7247' },
  { href: '/batch-image', icon: Images, label: '\u6279\u91cf' },
  { href: '/video', icon: Video, label: '\u89c6\u9891' },
  { href: '/chat', icon: MessageSquare, label: '\u5bf9\u8bdd' },
  { href: '/workspace', icon: Workflow, label: '\u5de5\u4f5c\u6d41' },
  { href: '/video/character-card', icon: User, label: '\u89d2\u8272\u5361' },
  { href: '/square', icon: LayoutGrid, label: '\u5e7f\u573a' },
  { href: '/history', icon: History, label: '\u5386\u53f2' },
];

interface StudioShellProps {
  user: SafeUser;
  activePath: string;
  children: ReactNode;
}

export function StudioShell({ user, activePath, children }: StudioShellProps) {
  const config = useSiteConfig();
  const tagline = config.siteTagline?.trim();
  const { balance, pending, openRecharge } = useRecharge();
  const [panel, setPanel] = useState<'nav' | 'notice' | null>(null);
  const header = useRef<HTMLElement>(null);
  const toggle = (key: typeof panel) => setPanel(panel === key ? null : key);

  useEffect(() => {
    if (!panel) return;
    function close(event: PointerEvent) {
      if (!header.current?.contains(event.target as Node)) setPanel(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setPanel(null);
    }
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [panel]);

  return (
    <div className={styles.shell}>
      <header className={styles.bar} ref={header}>
        <button className={styles.menu} aria-label={'\u5bfc\u822a'} aria-expanded={panel === 'nav'} onClick={() => toggle('nav')}>
          <Menu size={21} />
        </button>
        <div className={styles.brandGroup}>
          <Link href="/" className={styles.brand}>
            <Image src="/landing/mark.svg" alt="" width={42} height={31} priority />
            <Image src="/landing/wordmark.svg" alt={'\u79d2\u56feAI'} width={122} height={40} priority />
          </Link>
          {tagline && <span className={styles.tagline} lang="en" title={tagline}>{tagline}</span>}
        </div>
        <button className={styles.bell} aria-label={'\u516c\u544a'} aria-expanded={panel === 'notice'} onClick={() => toggle('notice')}>
          <Bell size={21} />
        </button>
        {panel === 'notice' && (
          <div className={styles.notice}>
            <AnnouncementBanner inPopover />
          </div>
        )}
        {user.role === 'admin' && pending && (
          <span
            className={styles.tasks}
            title={`\u5168\u7ad9\u8fdb\u884c\u4e2d \u00b7 \u751f\u56fe ${pending.imageCount} \u00b7 \u751f\u89c6\u9891 ${pending.videoCount}`}
          >
            <ListChecks size={21} aria-hidden="true" />
            <span>{'\u4efb\u52a1'}</span>
            <b>{pending.count}</b>
          </span>
        )}
        <div className={styles.credits}>
          <Coins size={18} />{formatBalance(balance)}
          <button type="button" onClick={() => { setPanel(null); openRecharge(); }} aria-label={'\u5145\u503c'}><CirclePlus size={16} /><span>{'\u5145\u503c'}</span></button>
        </div>
        <AccountMenu user={user} balance={balance} onOpen={() => setPanel(null)} />
        <div className={styles.rail} data-open={panel === 'nav'}>
          <nav className={styles.railLinks} aria-label={'\u521b\u4f5c\u5de5\u5177'}>
            {links.map(({ href, icon: Icon, label }) => {
              if (href === '/chat' && !config.chatPageEnabled) return null;
              if (href === '/square' && !config.squareEnabled) return null;
              if (href === '/video/character-card' && !config.characterCardEnabled) return null;
              return (
                <Link key={href} href={href} aria-current={href === activePath || (href === '/square' && activePath.startsWith('/square/user/')) ? 'page' : undefined} onClick={() => setPanel(null)}>
                  <Icon size={23} strokeWidth={1.7} />{label}
                </Link>
              );
            })}
          </nav>
          <GroupContact />
        </div>
      </header>
      <main className={styles.main} data-scrollable={['/batch-image', '/recharge', '/billing', '/invite', '/workspace', '/square', '/video/character-card'].includes(activePath) || activePath.startsWith('/square/user/') ? '' : undefined}>
        {children}
      </main>
    </div>
  );
}
