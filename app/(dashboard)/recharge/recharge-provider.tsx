'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { RechargeContext, type Checkout, type PendingCounts } from './recharge-context';
import { RechargePanel } from './recharge-panel';
import styles from './recharge.module.css';

export function RechargeProvider({ children, initialBalance }: { children: ReactNode; initialBalance: number }) {
  const { data: session } = useSession();
  const isAdmin = session?.user.role === 'admin';
  const [pending, setPending] = useState<PendingCounts>();
  const [balance, setBalance] = useState(initialBalance);
  const [required, setRequired] = useState<number | null>(null);
  const [order, setOrder] = useState<Checkout | null>(null);
  const [creating, setCreating] = useState(false);
  const submitting = useRef(false);
  function beginCheckout() {
    if (submitting.current || order) return false;
    submitting.current = true;
    setCreating(true);
    return true;
  }
  function endCheckout() {
    submitting.current = false;
    setCreating(false);
  }

  const previousFocus = useRef<HTMLElement | null>(null);
  const open = required !== null;

  const initialRefresh = useRef(false);
  const requestRefresh = useRef<(() => void) | null>(null);
  const refreshBalance = useCallback(() => {
    if (requestRefresh.current) requestRefresh.current();
    else initialRefresh.current = true;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let busy = false;
    let dirty = false;
    let delayed: number | undefined;
    const refresh = async () => {
      if (signal.aborted || document.hidden || busy) return;
      busy = true;
      dirty = false;
      const request = new AbortController();
      const timeout = window.setTimeout(() => request.abort(), 15_000);
      const abort = () => request.abort();
      signal.addEventListener('abort', abort);
      try {
        const response = await fetch('/api/status/pending', { cache: 'no-store', signal: request.signal });
        if (!response.ok) return;
        const { data } = await response.json();
        if (request.signal.aborted || dirty) return;
        if (Number.isFinite(data?.balance)) setBalance(data.balance);
        if (isAdmin) {
          setPending(Number.isFinite(data?.count) ? {
            count: data.count, imageCount: data.imageCount, videoCount: data.videoCount, updatedAt: Date.now(),
          } : undefined);
        }
      } catch {
        // A transient network failure must not clear the displayed balance.
      } finally {
        window.clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        busy = false;
        if (dirty && !signal.aborted && !document.hidden) requestRefresh.current?.();
      }
    };
    requestRefresh.current = () => {
      dirty = true;
      if (busy || delayed !== undefined) return;
      delayed = window.setTimeout(() => {
        delayed = undefined;
        void refresh();
      }, 150);
    };
    if (isAdmin || initialRefresh.current) void refresh();
    initialRefresh.current = false;
    const timer = window.setInterval(refresh, isAdmin ? 5_000 : 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      requestRefresh.current = null;
      controller.abort();
      window.clearTimeout(delayed);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [isAdmin, session?.user.id]);

  const openRecharge = useCallback((cost = 0) => {
    if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('[role="dialog"]')) {
      previousFocus.current = document.activeElement;
    }
    setRequired((current) => current ?? cost);
  }, []);

  useEffect(() => {
    const onShortfall = () => openRecharge();
    window.addEventListener('generation:insufficient-balance', onShortfall);
    return () => window.removeEventListener('generation:insufficient-balance', onShortfall);
  }, [openRecharge]);

  const checkBalance = useCallback((cost: number) => {
    if (cost > balance) {
      openRecharge(cost);
      return false;
    }
    return true;
  }, [balance, openRecharge]);

  useEffect(() => {
    if (!order || order.status !== 'pending') return;
    const { outTradeNo } = order;
    const controller = new AbortController();
    const { signal } = controller;
    let busy = false;
    const check = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const response = await fetch('/api/payments/status?outTradeNo=' + encodeURIComponent(outTradeNo), {
          signal, cache: 'no-store',
        });
        if (!response.ok) return;
        const { status, points } = await response.json();
        if (signal.aborted || (status !== 'succeeded' && status !== 'failed')) return;
        setOrder((current) => current?.outTradeNo === outTradeNo
          ? { ...current, status, points }
          : current);
        if (status === 'succeeded') refreshBalance();
      } catch {
        // Retry transient network errors while this order is pending.
      } finally {
        busy = false;
      }
    };
    void check();
    const timer = window.setInterval(check, open ? 4000 : 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [order, open, refreshBalance]);

  useEffect(() => {
    if (!order || order.status !== 'succeeded') return;
    refreshBalance();
    try {
      if (order.paymentTab && 'current' in order.paymentTab && !order.paymentTab.current.closed) {
        order.paymentTab.current.close();
      }
    } catch {
      // Cross-origin tabs may reject close after the user interacted with them.
    }
  }, [order, refreshBalance]);

  const close = () => {
    setRequired(null);
    if (order?.status !== 'pending') setOrder(null);
  };

  return (
    <RechargeContext.Provider value={{ balance, pending: isAdmin ? pending : undefined, openRecharge, checkBalance, refreshBalance, order, setOrder, creating, beginCheckout, endCheckout }}>
      {children}
      <Dialog.Root open={open} onOpenChange={(next) => { if (!next) close(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content className={styles.modal} aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              previousFocus.current?.focus({ preventScroll: true });
            }}>
            <Dialog.Title className="sr-only">{'\u5145\u503c\u548c\u5151\u6362'}</Dialog.Title>
            <Dialog.Close aria-label={'\u5173\u95ed\u5145\u503c\u7a97\u53e3'} className={styles.close}><X size={21} /></Dialog.Close>
            <RechargePanel required={required ?? 0} onContinue={close} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </RechargeContext.Provider>
  );
}
