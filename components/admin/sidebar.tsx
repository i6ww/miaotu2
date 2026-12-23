'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeft, BarChart3, Bell, ChevronDown, ChevronRight, Coins, CreditCard, Globe, History,
  ImageIcon, LayoutDashboard, LogOut, Megaphone, Menu as MenuIcon, MessageSquare,
  RefreshCw, Ticket, UserPlus, Users, Video, X, type LucideIcon,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import s from './admin-shell.module.css';

const imageCreationHref = '/image';

type Section = { title: string; links: [string, string, LucideIcon, boolean?][] };
const sections: Section[] = [
  { title: '\u8fd0\u8425\u4e2d\u5fc3', links: [
    ['/admin', '\u6570\u636e\u6982\u89c8', LayoutDashboard, true],
    ['/admin/stats', '\u6570\u636e\u7edf\u8ba1', BarChart3, true],
    ['/admin/generations', '\u751f\u6210\u8bb0\u5f55', History],
  ] },
  { title: '\u7528\u6237\u7ba1\u7406', links: [
    ['/admin/users', '\u7528\u6237\u5217\u8868', Users, true],
    ['/admin/invites', '\u9080\u8bf7\u7ba1\u7406', UserPlus],
    ['/admin/redemption', '\u5361\u5bc6\u7ba1\u7406', Ticket, true],
  ] },
  { title: '\u6a21\u578b\u4e0e\u6e20\u9053', links: [
    ['/admin/image-channels', '\u56fe\u50cf\u6e20\u9053', ImageIcon],
    ['/admin/video-channels', '\u89c6\u9891\u6e20\u9053', Video],
    ['/admin/models', '\u804a\u5929\u6a21\u578b', MessageSquare],
    ['/admin/pricing', '\u65e7\u7248\u63a5\u53e3\u5b9a\u4ef7', Coins],
  ] },
  { title: '\u8d22\u52a1\u4e2d\u5fc3', links: [['/admin/payments', '\u652f\u4ed8\u8bbe\u7f6e', CreditCard]] },
  { title: '\u7f51\u7ad9\u7ba1\u7406', links: [
    ['/admin/site', '\u7f51\u7ad9\u914d\u7f6e', Globe],
    ['/admin/announcement', '\u516c\u544a\u7ba1\u7406', Megaphone],
  ] },
];

function Clock() {
  const [time, setTime] = useState('');
  useEffect(() => {
    const format = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', dateStyle: 'long', timeStyle: 'medium', hour12: false,
    });
    const tick = () => setTime(format.format(new Date()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return <time title="UTC+8" className={s.clock}>{time}</time>;
}

type FailureSummary = { period: string; failed: number; date?: string; days?: number };
const OverviewContext = createContext<{
  admin: boolean;
  revision: number;
  setSummary: (value: FailureSummary | null) => void;
}>({ admin: false, revision: 0, setSummary: () => {} });
export const useOverview = () => useContext(OverviewContext);

export function AdminShell({ role, name, children }: {
  role: 'admin' | 'moderator'; name: string; children: ReactNode;
}) {
  const path = usePathname();
  const reporting = path === '/admin' || path === '/admin/generations' || path === '/admin/stats';
  const admin = role === 'admin';
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [revision, setRevision] = useState(0);
  const [summary, setSummary] = useState<FailureSummary | null>(null);
  const [online, setOnline] = useState<boolean>();
  const group = sections.find(section => section.links.some(([href]) => path === href));
  const current = group?.links.find(([href]) => path === href);
  const roleName = admin ? '\u8d85\u7ea7\u7ba1\u7406\u5458' : '\u534f\u7ba1\u5458';
  const avatar = <span className={s.avatar}>{Array.from(name || roleName)[0].toUpperCase()}</span>;

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => { setMobile(false); }, [path]);

  function navigation(compact: boolean) {
    return <>
      <Link href="/admin" className={s.logo} onClick={() => setMobile(false)} aria-label={'\u79d2\u56feAI \u7ba1\u7406\u540e\u53f0'}>
        <strong><b>{'\u79d2'}</b>{!compact && '\u56feAI'}</strong>{!compact && <small>ADMIN</small>}
      </Link>
      <nav className={s.nav} aria-label={'\u7ba1\u7406\u5bfc\u822a'}>
        {sections.map(({ title, links }) => {
          const visible = links.filter(([, , , shared]) => admin || shared);
          if (!visible.length) return null;
          return <section key={title}>
            {!compact && <h2 data-active={title === group?.title}>{title}</h2>}
            {visible.map(([href, label, Icon]) => (
              <Link key={href} href={href} prefetch={false} onClick={() => setMobile(false)}
                aria-current={path === href ? 'page' : undefined} title={label} aria-label={label}>
                <Icon size={18} />{!compact && label}
              </Link>
            ))}
          </section>;
        })}
      </nav>
      <div className={s.footer}>
        {!compact && <div className={s.identity}>{avatar}<span>{name || roleName}</span><small>{roleName}</small></div>}
        <Link href={imageCreationHref} aria-label={'\u8fd4\u56de\u524d\u53f0'} title={'\u8fd4\u56de\u524d\u53f0'}><ArrowLeft size={20} />{!compact && '\u8fd4\u56de\u524d\u53f0'}</Link>
      </div>
    </>;
  }

  return (
    <div className={s.shell} data-compact={collapsed}>
      <aside className={s.sidebar}>{navigation(collapsed)}</aside>
      <div className={s.column}>
        <header className={s.top}>
          <button className={s.desktop} onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed} aria-label={collapsed ? '\u5c55\u5f00\u5bfc\u822a' : '\u6536\u8d77\u5bfc\u822a'}><MenuIcon /></button>
          <Dialog.Root open={mobile} onOpenChange={setMobile}>
            <Dialog.Trigger className={s.mobile} aria-label={'\u6253\u5f00\u5bfc\u822a'}><MenuIcon /></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className={s.overlay} />
              <Dialog.Content className={s.drawer} aria-describedby={undefined}>
                <Dialog.Title className="sr-only">{'\u7ba1\u7406\u5bfc\u822a'}</Dialog.Title>
                <Dialog.Close className={s.close} aria-label={'\u5173\u95ed\u5bfc\u822a'}><X size={20} /></Dialog.Close>
                {navigation(false)}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <div className={s.trail}>
            <span>{group?.title || '\u7ba1\u7406\u540e\u53f0'}</span><ChevronRight size={16} />
            <b>{current?.[1] || '\u7cfb\u7edf\u8bbe\u7f6e'}</b>
          </div>
          <div className={s.actions}>
            {online !== undefined && <span className={s.status} data-online={online}>
              {online ? '\u7f51\u7edc\u5728\u7ebf' : '\u7f51\u7edc\u79bb\u7ebf'}
            </span>}
            <Clock />
            {reporting && admin && summary && <Menu.Root>
              <Menu.Trigger className={s.bell} aria-label={'\u751f\u6210\u5f02\u5e38\u63d0\u9192'}>
                <Bell size={20} />
                {summary.failed > 0 && <span>{summary.failed > 99 ? '99+' : summary.failed}</span>}
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={12} className={s.menu}>
                  <Menu.Label className={s.summary}>{summary.period}<br />
                    {'\u751f\u6210\u5931\u8d25 ' + summary.failed + ' \u6b21'}
                  </Menu.Label>
                  <Menu.Item asChild>
                    <Link href={`/admin/generations?tab=failed&date=${summary.date || ''}&days=${summary.days || 1}`}>{'\u67e5\u770b\u751f\u6210\u8bb0\u5f55'}<ChevronRight size={15} /></Link>
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>}
            {reporting ? (
              <button aria-label={'\u5237\u65b0\u6570\u636e'} title={'\u5237\u65b0\u6570\u636e'} onClick={() => setRevision(n => n + 1)}>
                <RefreshCw key={revision} size={20} className={revision ? s.spin : undefined} />
              </button>
            ) : null}
            <ThemeToggle />
            <Menu.Root>
              <Menu.Trigger className={s.account} aria-label={'\u8d26\u6237\u83dc\u5355'}>
                {avatar}<span>{name || roleName}</span><ChevronDown size={16} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={12} className={s.menu}>
                  <Menu.Item asChild><Link href={imageCreationHref}><ArrowLeft size={16} />{'\u8fd4\u56de\u524d\u53f0'}</Link></Menu.Item>
                  <Menu.Item onSelect={() => void signOut({ callbackUrl: '/login' })}>
                    <LogOut size={16} />{'\u9000\u51fa\u767b\u5f55'}
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </header>
        <main className={s.main}>
          <OverviewContext.Provider value={{ admin, revision, setSummary }}>{children}</OverviewContext.Provider>
        </main>
      </div>
    </div>
  );
}
