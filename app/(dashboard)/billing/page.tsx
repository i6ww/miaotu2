'use client';

import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Loader2, ReceiptText, RefreshCw } from 'lucide-react';
import { formatBalance } from '@/lib/utils';
import type { ConsumptionRecord, PaymentOrder } from '@/types';
import styles from '../account.module.css';

interface FinanceRecords {
  paymentOrders: PaymentOrder[];
  consumptionRecords: ConsumptionRecord[];
}

const labels: Record<ConsumptionRecord['type'], string> = {
  'sora-video': '\u89c6\u9891\u521b\u4f5c',
  'sora-image': '\u56fe\u50cf\u521b\u4f5c',
  'gemini-image': '\u56fe\u50cf\u521b\u4f5c',
  'zimage-image': '\u56fe\u50cf\u521b\u4f5c',
  'gitee-image': '\u56fe\u50cf\u521b\u4f5c',
  chat: '\u5bf9\u8bdd',
  'character-card': '\u89d2\u8272\u5361',
};

const statusLabels = {
  completed: '\u5df2\u5b8c\u6210', processing: '\u5904\u7406\u4e2d', pending: '\u6392\u961f\u4e2d',
  cancelled: '\u5df2\u53d6\u6d88', failed: '\u5931\u8d25', succeeded: '\u5df2\u652f\u4ed8',
};

function formatTime(value: number) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function Payments({ orders }: { orders: PaymentOrder[] }) {
  return (
    <table>
      <thead>
        <tr>{['\u8ba2\u5355\u53f7', '\u8ba2\u5355\u91d1\u989d', '\u5230\u8d26\u79ef\u5206', '\u72b6\u6001', '\u65f6\u95f4'].map((label) => <th key={label}>{label}</th>)}</tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id}>
            <td className="font-mono">{order.outTradeNo}</td>
            <td>{'\u00a5'}{(order.paidAmountCents / 100).toFixed(2)}</td>
            <td className={styles.positive}>{order.status === 'succeeded' ? '+' + formatBalance(order.points) : '\u2014'}</td>
            <td><span data-state={order.status}>{order.status === 'pending' ? '\u5f85\u652f\u4ed8' : statusLabels[order.status]}</span></td>
            <td>{formatTime(order.paidAt || order.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Consumption({ records }: { records: ConsumptionRecord[] }) {
  return (
    <table>
      <thead>
        <tr>{['\u7c7b\u578b', '\u63d0\u793a\u8bcd', '\u6d88\u8017\u79ef\u5206', '\u72b6\u6001', '\u65f6\u95f4'].map((label) => <th key={label}>{label}</th>)}</tr>
      </thead>
      <tbody>
        {records.map((record) => (
          <tr key={record.id}>
            <td>{labels[record.type] || record.type}</td>
            <td className={styles.prompt}>
              {record.prompt?.length > 20 ? (
                <details>
                  <summary title={record.prompt}>{record.prompt}</summary>
                  <p>{record.prompt}</p>
                </details>
              ) : record.prompt || '\u2014'}
            </td>
            <td>
              {record.refunded ? (
                <><del>-{formatBalance(record.cost)}</del> <span className={styles.positive}>{'\u5df2\u9000\u8fd8'}</span></>
              ) : <span className="text-orange-200">-{formatBalance(record.cost)}</span>}
            </td>
            <td><span data-state={record.status}>{statusLabels[record.status]}</span></td>
            <td>{formatTime(record.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function BillingPage() {
  const { openRecharge } = useRecharge();
  const [records, setRecords] = useState<FinanceRecords>();
  const [payments, setPayments] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function loadRecords() {
      setLoading(true);
      setFailed(false);
      try {
        const response = await fetch('/api/user/finance', { cache: 'no-store', signal });
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        if (!signal.aborted) setRecords(data);
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void loadRecords();
    return () => controller.abort();
  }, [refresh]);

  const count = payments ? records?.paymentOrders.length : records?.consumptionRecords.length;
  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1><ReceiptText />{'\u8d26\u5355\u8bb0\u5f55'}</h1>
        <button className={styles.outline} onClick={() => openRecharge()}>{'\u5145\u503c\u548c\u5151\u6362'}<ArrowUpRight size={17} /></button>
      </div>
      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <button aria-pressed={!payments} onClick={() => setPayments(false)}>{'\u6d88\u8d39\u8bb0\u5f55'}</button>
          <button aria-pressed={payments} onClick={() => setPayments(true)}>{'\u5145\u503c\u8bb0\u5f55'}</button>
          <span>{payments ? '\u6700\u8fd1 20 \u7b14\u8ba2\u5355' : '\u6700\u8fd1 30 \u7b14\u6d88\u8d39'}</span>
          <button aria-label={'\u5237\u65b0\u8d26\u5355'} disabled={loading} onClick={() => setRefresh((value) => value + 1)}>
            <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
        {failed ? (
          <div className={styles.empty} role="alert">
            {'\u8d26\u5355\u52a0\u8f7d\u5931\u8d25'}<button className={styles.outline} onClick={() => setRefresh((value) => value + 1)}>{'\u91cd\u8bd5'}</button>
          </div>
        ) : loading ? (
          <div className={styles.empty} role="status"><Loader2 size={20} className="animate-spin" />{'\u6b63\u5728\u8bfb\u53d6\u8d26\u5355'}</div>
        ) : !count || !records ? (
          <div className={styles.empty}><ReceiptText />{payments ? '\u6682\u65e0\u5145\u503c\u8bb0\u5f55' : '\u6682\u65e0\u6d88\u8d39\u8bb0\u5f55'}</div>
        ) : (
          <div className={styles.tableWrap}>
            {payments ? <Payments orders={records.paymentOrders} /> : <Consumption records={records.consumptionRecords} />}
          </div>
        )}
      </section>
    </div>
  );
}
