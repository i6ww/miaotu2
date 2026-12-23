'use client';
import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Dialog from '@radix-ui/react-dialog';
import { signOut } from 'next-auth/react';
import {
  ChevronDown, ChevronRight, Coins, CreditCard, Gift, LogOut, Moon,
  ReceiptText, Shield, ShieldCheck, Sun, X,
} from 'lucide-react';
import { useTheme } from '@/components/providers/theme-provider';
import { useSiteConfig } from '@/components/providers/site-config-provider';
import { formatBalance } from '@/lib/utils';
import type { SafeUser } from '@/types';
import { SecurityForm } from './security-form';
import styles from './account-menu.module.css';

const shortcuts = [
  { href: '/billing', label: '\u8d26\u5355\u8bb0\u5f55', icon: ReceiptText },
  { href: '/invite', label: '\u9080\u8bf7\u597d\u53cb', icon: Gift },
];

interface AccountMenuProps {
  user: SafeUser;
  balance: number;
  onOpen?: () => void;
}

export function AccountMenu({ user, balance, onOpen }: AccountMenuProps) {
  const { openRecharge } = useRecharge();
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const { inviteEnabled } = useSiteConfig();
  const { resolvedTheme, toggleTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const [dialog, setDialog] = useState<'security' | 'logout' | null>(null);
  const legacy = pathname === '/image' && params.get('account') === 'security';
  const active = legacy ? 'security' : dialog;
  const name = user.name || user.email;
  const initial = Array.from(name)[0]?.toUpperCase();
  const security = '\u8d26\u53f7\u4e0e\u5b89\u5168';
  const logout = '\u9000\u51fa\u767b\u5f55';

  function closeDialog() {
    setDialog(null);
    if (legacy) {
      const query = new URLSearchParams(params.toString());
      query.delete('account');
      router.replace(query.size ? pathname + '?' + query : pathname, { scroll: false });
    }
  }

  return (
    <>
      <Menu.Root modal={false} onOpenChange={(open) => { if (open) onOpen?.(); }}>
        <Menu.Trigger ref={trigger} className={styles.trigger} aria-label={'\u8d26\u6237'}>
          <span className={styles.avatar}>{initial}</span>
          <ChevronDown size={16} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className={styles.menu} align="end" sideOffset={10} collisionPadding={10}
            onCloseAutoFocus={(event) => { if (active) event.preventDefault(); }}>
            <div className={styles.card}>
              <span className={styles.avatar}>{initial}</span>
              <div className="min-w-0">
                <strong className="block truncate" title={name}>{name}</strong>
                <span className={styles.balance}><Coins size={15} />{formatBalance(balance)}{' \u79ef\u5206'}</span>
              </div>
              <Menu.Item asChild onSelect={() => openRecharge()}>
                <button type="button">{'\u5145\u503c'}</button>
              </Menu.Item>
            </div>
            <Menu.Item className={styles.item} onSelect={() => openRecharge()}>
              <CreditCard size={19} />{'\u5145\u503c\u548c\u5151\u6362'}<ChevronRight size={16} />
            </Menu.Item>
            {shortcuts.map(({ href, icon: Icon, label }) => (
              href === '/invite' && !inviteEnabled ? null : (
                <Menu.Item asChild key={href}>
                  <Link className={styles.item} href={href} aria-current={pathname === href ? 'page' : undefined}>
                    <Icon size={19} />{label}<ChevronRight size={16} />
                  </Link>
                </Menu.Item>
              )
            ))}
            <Menu.Separator className={styles.line} />
            <Menu.Item className={styles.item} onSelect={() => setDialog('security')}>
              <ShieldCheck size={19} />{security}<ChevronRight size={16} />
            </Menu.Item>
            <Menu.Item className={styles.item} onSelect={(event) => { event.preventDefault(); toggleTheme(); }}>
              {dark ? <Moon size={19} /> : <Sun size={19} />}
              {'\u5916\u89c2\u8bbe\u7f6e'}
              <span>{dark ? '\u5207\u6362\u6d45\u8272' : '\u5207\u6362\u6df1\u8272'}</span>
            </Menu.Item>
            {(user.role === 'admin' || user.role === 'moderator') && (
              <Menu.Item asChild>
                <Link href="/admin" className={styles.item}>
                  <Shield size={19} />{'\u7ba1\u7406\u540e\u53f0'}<ChevronRight size={16} />
                </Link>
              </Menu.Item>
            )}
            <Menu.Separator className={styles.line} />
            <Menu.Item className={styles.item} onSelect={() => setDialog('logout')}>
              <LogOut size={19} />{logout}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <Dialog.Root open={!!active} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content className={styles.dialog} aria-describedby={undefined}
            onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
            <Dialog.Title>
              {active === 'security' ? <ShieldCheck size={23} /> : <LogOut size={23} />}
              {active === 'security' ? security : logout}
            </Dialog.Title>
            <Dialog.Close className={styles.close} aria-label={'\u5173\u95ed'}><X size={20} /></Dialog.Close>
            {active === 'security' ? (
              <SecurityForm user={user} balance={balance} />
            ) : (
              <>
                <Dialog.Description className={styles.description}>
                  {'\u786e\u5b9a\u8981\u9000\u51fa\u5f53\u524d\u8d26\u53f7\u5417\uff1f'}
                </Dialog.Description>
                <div className={styles.actions}>
                  <Dialog.Close>{'\u53d6\u6d88'}</Dialog.Close>
                  <button className={styles.primary} onClick={() => signOut({ callbackUrl: '/login' })}>{logout}</button>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
