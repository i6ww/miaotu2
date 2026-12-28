'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRecharge } from './recharge-context';
import {
  Check, CircleCheck, Coins, CreditCard, ExternalLink, Loader2, ReceiptText, Ticket, Wallet,
} from 'lucide-react';
import { useSiteConfig } from '@/components/providers/site-config-provider';
import { formatBalance } from '@/lib/utils';
import { QRCodeSVG } from 'qrcode.react';
import account from '../account.module.css';
import styles from './recharge.module.css';

interface PublicPaymentConfig {
  enabled: boolean;
  pointsPerCny: number;
  methods: {
    color: string;
    name: string;
    type: string;
    qrCode?: boolean;
    minAmountCny?: number;
  }[];
  amountOptions: number[];
  amountDiscounts: Record<string, number>;
  minAmountCny: number;
}

function quote(config: PublicPaymentConfig, amount: number) {
  const rate = config.amountDiscounts[String(amount)] || 1;
  const discount = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const cents = Math.max(1, Math.round(Math.round(amount * 100) * discount));
  return {
    discount,
    price: '\u00a5' + (cents / 100).toFixed(2),
    points: formatBalance(Math.round(amount * config.pointsPerCny)),
  };
}

function normalizeExternalUrl(value?: string): string {
  const trimmed = value?.trim();
  if (!trimmed) return '';

  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function reservePaymentTab(): Window | null {
  const tab = window.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  return tab;
}

// EasyPay's submit URL creates a gateway order. Discard it after the first navigation.
function launchPayment(tab: Window | null, url: string) {
  if (tab && !tab.closed) {
    try {
      tab.location.replace(url);
      return { current: tab };
    } catch {
      tab.close();
    }
  }
  return { unusedUrl: url };
}

function formatElapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remaining = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remaining}`;
}

function PaymentForm({ config }: { config: PublicPaymentConfig }) {
  const { setOrder, creating: pending, beginCheckout, endCheckout } = useRecharge();
  const [method, setMethod] = useState(config.methods[0]?.type || '');
  const minimum = config.methods.find((item) => item.type === method)?.minAmountCny ?? config.minAmountCny;
  const options = config.amountOptions.filter((amount) => amount >= minimum);
  const [selected, setSelected] = useState<number | null>(options[0] ?? null);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const amount = selected ?? Number(custom);
  const valid = Number.isFinite(amount) && amount >= minimum && amount > 0;
  const precise = selected !== null || !custom || /^\d*(\.\d{0,2})?$/.test(custom);
  const total = valid && precise ? quote(config, amount) : null;

  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!total || !method || !beginCheckout()) return;
    setError('');
    let tab: Window | null = null;
    try {
      const selectedMethod = config.methods.find((item) => item.type === method);
      if (!selectedMethod?.qrCode) tab = reservePaymentTab();
      const response = await fetch('/api/payments/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountCny: amount, paymentType: method }),
      });
      const result = await response.json();
      const paymentUrl = normalizeExternalUrl(result.data?.paymentUrl);
      const qrCode = typeof result.data?.qrCode === 'string' && result.data.qrCode.length <= 2048
        ? result.data.qrCode : '';
      const qrImage = normalizeExternalUrl(result.data?.qrImage);
      const outTradeNo = result.data?.outTradeNo;
      if (!response.ok || (!paymentUrl && !qrCode && !qrImage) || !outTradeNo) throw new Error(result.error);
      const paymentTab = paymentUrl ? launchPayment(tab, paymentUrl) : undefined;
      if (!paymentUrl) tab?.close();
      setOrder({ paymentTab, paymentUrl: paymentUrl || undefined, qrCode: qrCode || undefined,
        qrImage: qrImage || undefined, outTradeNo, status: 'pending', points: result.data.points });
    } catch (err) {
      tab?.close();
      setError((err instanceof Error && err.message) || '\u521b\u5efa\u652f\u4ed8\u8ba2\u5355\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5');
    } finally {
      endCheckout();
    }
  }

  return (
    <form onSubmit={pay}>
      <fieldset disabled={pending}>
        <legend>{'\u5145\u503c\u91d1\u989d'}<span>{'1 \u5143 = '}{formatBalance(config.pointsPerCny)}{' \u79ef\u5206'}</span></legend>
        <div className={styles.amounts}>
          {options.map((value) => {
            const { price, points, discount } = quote(config, value);
            return (
              <button key={value} type="button" aria-pressed={selected === value}
                onClick={() => { setSelected(value); setCustom(''); setError(''); }}>
                <strong>{'\u00a5'}{value}</strong>
                {discount < 1 && <em>{Number((discount * 10).toFixed(2))}{'\u6298'}</em>}
                <span>{points}{' \u79ef\u5206'}</span>
                {discount < 1 && <small>{'\u5b9e\u4ed8 '}{price}</small>}
                {selected === value && <Check size={15} strokeWidth={3} />}
              </button>
            );
          })}
        </div>
        <label className={styles.custom} data-active={selected === null}>
          <span>{'\u81ea\u5b9a\u4e49\u91d1\u989d'}</span>
          <input type="number" inputMode="decimal" min={minimum} step="0.01"
            value={custom} placeholder={'\u6700\u4f4e ' + minimum + ' \u5143'}
            onChange={(event) => { setSelected(null); setCustom(event.target.value); setError(''); }} />
          {'\u5143'}
        </label>
        {!precise && <p role="alert">{'\u91d1\u989d\u6700\u591a\u4fdd\u7559\u4e24\u4f4d\u5c0f\u6570'}</p>}
        {precise && custom && !valid && <p role="alert">{'\u6700\u4f4e\u5145\u503c\u91d1\u989d\u4e3a '}{minimum}{' \u5143'}</p>}
      </fieldset>
      <fieldset disabled={pending}>
        <legend>{'\u652f\u4ed8\u65b9\u5f0f'}</legend>
        <div className={styles.methods}>
          {config.methods.map((item) => (
            <button key={item.type} type="button" aria-pressed={method === item.type}
              onClick={() => { setMethod(item.type); setError(''); }}>
              <CreditCard size={18} />{item.name}
              {method === item.type && <CircleCheck size={16} />}
            </button>
          ))}
        </div>
      </fieldset>
      <div className={styles.checkout}>
        <div>
          <span>{'\u5b9e\u4ed8\u91d1\u989d'}</span>
          <strong>{total?.price ?? '\u2014'}</strong>
          <p>{'\u9884\u8ba1\u5230\u8d26 '}{total?.points ?? '\u2014'}{' \u79ef\u5206'}</p>
        </div>
        <button className={styles.submit} disabled={!total || !method || pending}>
          {pending && <Loader2 size={18} className="animate-spin" />}
          {pending ? '\u6b63\u5728\u8df3\u8f6c' : '\u7acb\u5373\u5145\u503c'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function PendingPayment() {
  const { order, setOrder } = useRecharge();
  const [unavailable, setUnavailable] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [checking, setChecking] = useState(false);
  const orderId = order?.outTradeNo;
  useEffect(() => {
    if (!orderId) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [orderId]);

  if (!order || order.status !== 'pending') return null;
  const { paymentTab } = order;
  const outTradeNo = order.outTradeNo;
  const unused = paymentTab ? 'unusedUrl' in paymentTab : false;

  async function checkNow() {
    if (checking) return;
    setChecking(true);
    try {
      const response = await fetch('/api/payments/status?outTradeNo=' + encodeURIComponent(outTradeNo), {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const result = await response.json();
      if (result.status === 'succeeded' || result.status === 'failed') {
        setOrder((current) => current?.outTradeNo === outTradeNo
          ? { ...current, status: result.status, points: Number(result.points) || current.points }
          : current);
      }
    } catch {
      // Keep the automatic polling loop responsible for transient failures.
    } finally {
      setChecking(false);
    }
  }

  const waitingMeta = (
    <div className={styles.pendingMeta}>
      <span>{'\u5df2\u7b49\u5f85 '}{formatElapsed(elapsed)}</span>
      <span>{'\u6bcf 4 \u79d2\u81ea\u52a8\u68c0\u67e5\u652f\u4ed8\u72b6\u6001'}</span>
      <button type="button" className={styles.checkNow} onClick={checkNow} disabled={checking}>
        {checking ? '\u6b63\u5728\u68c0\u67e5' : '\u6211\u5df2\u5b8c\u6210\u652f\u4ed8\uff0c\u7acb\u5373\u68c0\u67e5'}
      </button>
    </div>
  );

  if (order.qrCode || order.qrImage) {
    return (
      <div className={styles.qrPayment}>
        <div className={styles.qrBox}>
          {order.qrImage ? <img src={order.qrImage} alt="支付二维码" /> : <QRCodeSVG value={order.qrCode!} size={196} level="M" />}
        </div>
        <p>请使用支付宝或微信扫码完成支付，页面会自动确认到账。</p>
        <small>二维码有效期有限，过期后请重新下单。</small>
        {waitingMeta}
      </div>
    );
  }

  function showPayment() {
    if (unused && paymentTab && 'unusedUrl' in paymentTab) {
      const next = launchPayment(reservePaymentTab(), paymentTab.unusedUrl);
      if ('unusedUrl' in next) {
        setBlocked(true);
        return;
      }
      setBlocked(false);
      setOrder((current) => current?.status === 'pending' && current.paymentTab === paymentTab
        ? { ...current, paymentTab: next }
        : current);
      return;
    }
    if (!paymentTab || !('current' in paymentTab)) {
      setUnavailable(true);
      return;
    }
    try {
      if (!paymentTab.current.closed) {
        paymentTab.current.focus();
        return;
      }
    } catch {
      // Cross-origin isolation can make a still-open tab inaccessible.
    }
    setUnavailable(true);
  }

  if (unavailable) {
    return <p role="status">{'\u65e0\u6cd5\u5207\u56de\u539f\u652f\u4ed8\u9875\u3002\u82e5\u5df2\u4ed8\u6b3e\uff0c\u8bf7\u7b49\u5f85\u5230\u8d26\uff0c\u5207\u52ff\u91cd\u590d\u652f\u4ed8\u3002\u786e\u8ba4\u672a\u4ed8\u6b3e\u540e\uff0c\u53ef\u8fd4\u56de\u9009\u62e9\u91d1\u989d\u91cd\u65b0\u4e0b\u5355\u3002'}</p>;
  }

  return (
    <>
      <p role="status">{unused
        ? (blocked ? '\u8bf7\u5141\u8bb8\u672c\u7ad9\u6253\u5f00\u65b0\u7a97\u53e3\uff0c\u7136\u540e\u91cd\u8bd5\u3002' : '\u652f\u4ed8\u9875\u672a\u6253\u5f00\uff0c\u8bf7\u70b9\u51fb\u4e0b\u65b9\u6309\u94ae\u3002')
        : '\u8bf7\u5728\u539f\u652f\u4ed8\u9875\u5b8c\u6210\u4ed8\u6b3e\uff0c\u82e5\u65e0\u6cd5\u81ea\u52a8\u5207\u6362\uff0c\u8bf7\u67e5\u770b\u6d4f\u89c8\u5668\u4e2d\u7684\u652f\u4ed8\u6807\u7b7e\u9875\u3002'}</p>
      {waitingMeta}
      <button type="button" className={styles.submit} onClick={showPayment}>
        {unused ? '\u6253\u5f00\u652f\u4ed8\u9875' : '\u5207\u56de\u652f\u4ed8\u9875'}<ExternalLink size={16} />
      </button>
    </>
  );
}

function OrderStatus() {
  const { order, setOrder, balance } = useRecharge();
  if (!order) return null;
  const succeeded = order.status === 'succeeded';
  return (
    <div className={styles.order}>
      <strong role="status">
        {order.status === 'pending' ? '\u7b49\u5f85\u652f\u4ed8\u5b8c\u6210' : order.status === 'failed' ? '\u652f\u4ed8\u672a\u5b8c\u6210' : '\u5145\u503c\u6210\u529f'}
      </strong>
      <p>{'\u8ba2\u5355\u53f7 '}{order.outTradeNo}</p>
      {order.status === 'pending' && <PendingPayment key={order.outTradeNo} />}
      {succeeded && (
        <div className={styles.successPanel} role="status">
          <p className={styles.successPoints}>{'+'}{formatBalance(order.points)}{' \u79ef\u5206\u5df2\u5230\u8d26'}</p>
          <p className={styles.successBalance}>{'\u5f53\u524d\u4f59\u989d '}{formatBalance(balance)}{' \u79ef\u5206'}</p>
          <small>{'\u652f\u4ed8\u5df2\u786e\u8ba4\uff0c\u4f60\u53ef\u4ee5\u5b89\u5fc3\u7ee7\u7eed\u521b\u4f5c\u3002'}</small>
        </div>
      )}
      <button type="button" onClick={() => setOrder(null)}>
        {order.status === 'pending' ? '\u8fd4\u56de\u91d1\u989d\u9009\u62e9' : '\u7ee7\u7eed\u5145\u503c'}
      </button>
    </div>
  );
}

function OnlineRecharge({ onUnavailable }: { onUnavailable: () => void }) {
  const { order } = useRecharge();
  const [config, setConfig] = useState<PublicPaymentConfig>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (order) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch('/api/payments/config', { cache: 'no-store', signal });
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        if (signal.aborted) return;
        if (!data) throw new Error();
        setConfig(data);
        if (!data.enabled || !data.methods.length) onUnavailable();
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, onUnavailable, order]);

  return (
    <section className={styles.online} aria-labelledby="recharge-title">
      <h2 id="recharge-title"><CreditCard size={22} />{'\u5728\u7ebf\u5145\u503c'}</h2>
      {order ? <OrderStatus /> : failed ? (
        <div className={styles.state} role="alert">
          {'\u5145\u503c\u914d\u7f6e\u52a0\u8f7d\u5931\u8d25'}
          <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{'\u91cd\u65b0\u52a0\u8f7d'}</button>
        </div>
      ) : !config ? (
        <div className={styles.state} role="status"><Loader2 size={19} className="animate-spin" />{'\u6b63\u5728\u52a0\u8f7d\u5145\u503c\u65b9\u5f0f'}</div>
      ) : config.enabled && config.methods.length ? (
        <PaymentForm config={config} />
      ) : (
        <div className={styles.state}>{'\u5728\u7ebf\u5145\u503c\u6682\u672a\u5f00\u653e'}</div>
      )}
    </section>
  );
}

function RedeemForm({ purchaseUrl, onSuccess }: { purchaseUrl: string; onSuccess: () => void }) {
  const { refreshBalance } = useRecharge();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function redeem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !code.trim()) return;
    setPending(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error);
      setSuccess('\u5151\u6362\u6210\u529f\uff0c\u83b7\u5f97 ' + formatBalance(result.points) + ' \u79ef\u5206');
      setCode('');
      refreshBalance();
      onSuccess();
    } catch (err) {
      setError((err instanceof Error && err.message) || '\u5151\u6362\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className={styles.redeem} aria-labelledby="redeem-title">
      <h2 id="redeem-title"><Ticket size={23} />{'\u5151\u6362\u7801\u5151\u6362'}</h2>
      <div aria-hidden="true" className={styles.art}>
        <div className={styles.ticket}><Coins size={36} strokeWidth={1.6} /><i /></div>
      </div>
      {purchaseUrl && (
        <a href={purchaseUrl} target="_blank" rel="noopener noreferrer" className={styles.purchase}>
          {'\u8d2d\u4e70\u5151\u6362\u7801'}<ExternalLink size={19} aria-hidden="true" />
        </a>
      )}
      <form onSubmit={redeem}>
        <label htmlFor="redeem-code">{'\u5151\u6362\u7801'}</label>
        <input id="redeem-code" autoComplete="off" spellCheck={false} placeholder={'\u8f93\u5165\u6216\u7c98\u8d34\u5151\u6362\u7801'}
          value={code} disabled={pending} aria-invalid={!!error} aria-describedby="redeem-feedback"
          onChange={(event) => { setCode(event.target.value.toUpperCase()); setSuccess(''); setError(''); }} />
        <button className={styles.submit} disabled={pending || !code.trim()}>
          {pending && <Loader2 size={18} className="animate-spin" />}
          {pending ? '\u6b63\u5728\u5151\u6362' : '\u7acb\u5373\u5151\u6362'}
        </button>
        <div id="redeem-feedback" aria-live="polite">
          {error ? <p role="alert">{error}</p> : success ? (
            <p className={styles.success}><CircleCheck size={18} />{success}</p>
          ) : <p>{'\u5151\u6362\u7801\u4ec5\u53ef\u4f7f\u7528\u4e00\u6b21\uff0c\u79ef\u5206\u5c06\u5b58\u5165\u5f53\u524d\u8d26\u53f7\u3002'}</p>}
        </div>
      </form>
    </section>
  );
}

interface PanelProps {
  payment?: string | null;
  required?: number;
  onContinue?: () => void;
}

export function RechargePanel({ payment, required = 0, onContinue }: PanelProps) {
  const { pointsPurchaseUrl } = useSiteConfig();
  const purchaseUrl = normalizeExternalUrl(pointsPurchaseUrl);
  const { order, balance, refreshBalance } = useRecharge();
  const [redeemed, setRedeemed] = useState(false);
  const complete = redeemed || order?.status === 'succeeded';
  const handled = useRef(false);
  const [redeeming, setRedeeming] = useState(false);
  const showRedeem = useCallback(() => { if (!order) setRedeeming(true); }, [order]);

  useEffect(() => {
    if (payment === 'success' && !handled.current) {
      handled.current = true;
      refreshBalance();
    }
  }, [payment, refreshBalance]);

  return (
    <div className={account.page}>
      <div className={account.heading}>
        <h1><Wallet />{'\u5145\u503c\u548c\u5151\u6362'}</h1>
        <Link href="/billing" target={onContinue ? "_blank" : undefined} rel="noopener noreferrer" className={account.outline}><ReceiptText size={17} />{'\u8d26\u5355\u8bb0\u5f55'}</Link>
      </div>
      <div className={styles.balance}>
        <Coins size={20} />{'\u5f53\u524d\u4f59\u989d'}
        <strong>{formatBalance(balance)}</strong>{'\u79ef\u5206'}
      </div>
      {required > balance && (
        <p className={styles.shortfall} role="status">
          {'\u672c\u6b21\u751f\u6210\u9700\u8981 '}{formatBalance(required)}{' \u79ef\u5206\uff0c\u8fd8\u5dee '}{formatBalance(required - balance)}{' \u79ef\u5206'}
        </p>
      )}
      {complete && onContinue && (
        <div className={styles.completed} role="status">
          <CircleCheck size={18} />{redeemed ? '\u5151\u6362\u6210\u529f' : '\u5145\u503c\u6210\u529f'}
          <button type="button" onClick={onContinue}>{'\u7ee7\u7eed\u521b\u4f5c'}</button>
        </div>
      )}
      {payment && (
        <p role="status" className={styles.result}>
          {payment === 'processing' ? '\u8bf7\u5728\u539f\u5145\u503c\u7a97\u53e3\u67e5\u770b\u5230\u8d26\u72b6\u6001\uff0c\u5df2\u4ed8\u6b3e\u8bf7\u52ff\u91cd\u590d\u652f\u4ed8\u3002' :
            payment === 'success' ? '\u652f\u4ed8\u6210\u529f\uff0c\u79ef\u5206\u5230\u8d26\u540e\u4f59\u989d\u4f1a\u81ea\u52a8\u5237\u65b0\u3002' : '\u652f\u4ed8\u672a\u5b8c\u6210\uff0c\u8bf7\u5728\u8d26\u5355\u8bb0\u5f55\u4e2d\u67e5\u770b\u8ba2\u5355\u72b6\u6001\u3002'}
        </p>
      )}
      <div className={styles.switcher}>
        <button aria-pressed={!redeeming} onClick={() => setRedeeming(false)}>{'\u5728\u7ebf\u5145\u503c'}</button>
        <button aria-pressed={redeeming} onClick={() => setRedeeming(true)}>
          {purchaseUrl ? '\u8d2d\u4e70\u4e0e\u5151\u6362' : '\u5151\u6362\u7801\u5151\u6362'}
        </button>
      </div>
      <div className={styles.modules} data-redeeming={redeeming}>
        <OnlineRecharge onUnavailable={showRedeem} />
        <RedeemForm purchaseUrl={purchaseUrl} onSuccess={() => setRedeemed(true)} />
      </div>
    </div>
  );
}
