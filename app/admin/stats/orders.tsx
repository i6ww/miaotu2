import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import type { PaymentOrderListResult } from '@/types';
import type { StatsReport } from '@/lib/admin-overview';
import { count } from '../overview-charts';
import { channelName, money } from './report';
import { useStats } from './use-stats';
import s from './stats.module.css';

const statuses = { succeeded: '\u5df2\u652f\u4ed8', pending: '\u5f85\u652f\u4ed8', failed: '\u5931\u8d25' };
const limit = 20;
const time = (ms: number) => new Date(ms + 28_800_000).toISOString().slice(0, 19).replace('T', ' ');

export function Orders({ range, channels }: { range: string; channels: StatsReport['channels'] }) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('all');
  const [source, setSource] = useState('cash');
  const [page, setPage] = useState(1);
  const pointsOnly = source === 'manual' || source === 'redemption';
  useEffect(() => {
    if (term === search.trim()) return;
    const timer = setTimeout(() => { setTerm(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search, term]);

  const channel = channels.find(c => c.provider + ':' + c.paymentType === source);
  const query = new URLSearchParams({
    view: 'orders', paymentLimit: String(limit), paymentPage: String(page), paymentSearch: term,
    paymentStatus: status, provider: channel?.provider ?? (pointsOnly ? source : 'cash'),
  });
  if (channel) query.set('paymentType', channel.paymentType);
  const { data, error, retry } = useStats<PaymentOrderListResult>(range + '&' + query);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / limit));
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);

  return <section className={s.panel}>
    <div className={s.row}>
      <h2>{pointsOnly ? source === 'manual' ? '\u7ba1\u7406\u5458\u52a0\u5206\u8bb0\u5f55' : '\u5151\u6362\u7801\u8bb0\u5f55' : '\u5145\u503c\u8ba2\u5355'}</h2>
      <a href="#trends">{'\u67e5\u770b\u8d8b\u52bf\u5206\u6790 \u2192'}</a>
    </div>
    <div className={s.filters}>
      <label><Search size={18} />
        <input type="search" aria-label={'\u641c\u7d22\u7528\u6237\u3001\u90ae\u7bb1\u6216\u8ba2\u5355\u53f7'} placeholder={'\u641c\u7d22\u7528\u6237\u3001\u90ae\u7bb1\u6216\u8ba2\u5355\u53f7'}
          value={search} onChange={e => setSearch(e.target.value)} />
      </label>
      <select aria-label={'\u8ba2\u5355\u6765\u6e90'} value={source} onChange={e => { setSource(e.target.value); setPage(1); }}>
        <option value="cash">{'\u5168\u90e8\u652f\u4ed8\u6e20\u9053'}</option>
        {channels.map(c => {
          const key = c.provider + ':' + c.paymentType;
          return <option key={key} value={key}>{channelName(c.provider, c.paymentType)}</option>;
        })}
        <optgroup label={'\u975e\u73b0\u91d1\u8bb0\u5f55'}>
          <option value="redemption">{'\u5151\u6362\u7801'}</option>
          <option value="manual">{'\u7ba1\u7406\u5458\u52a0\u5206'}</option>
        </optgroup>
      </select>
      <select aria-label={'\u8ba2\u5355\u72b6\u6001'} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
        <option value="all">{'\u5168\u90e8\u72b6\u6001'}</option>
        {Object.entries(statuses).map(([key, label]) => (
          <option key={key} value={key}>{pointsOnly && key === 'succeeded' ? '\u5df2\u5230\u8d26' : label}</option>
        ))}
      </select>
      <button onClick={() => { setSearch(''); setTerm(''); setStatus('all'); setSource('cash'); setPage(1); }}>{'\u91cd\u7f6e'}</button>
    </div>
    {pointsOnly && <p>{'\u975e\u73b0\u91d1\u8bb0\u5f55\u4e0d\u8ba1\u5165\u4e0a\u65b9\u5b9e\u6536\u91d1\u989d\u548c\u4ed8\u8d39\u7528\u6237\u3002'}</p>}
    {error ? <div role="alert" className={s.notice}>{'\u8ba2\u5355\u52a0\u8f7d\u5931\u8d25'}<button onClick={retry}>{'\u91cd\u8bd5'}</button></div>
      : !data ? <div className={s.notice} role="status">{'\u6b63\u5728\u52a0\u8f7d\u8ba2\u5355\u2026'}</div>
      : <>
        <div className={s.tableWrap}>
          <table>
            <thead><tr>{['\u7528\u6237', '\u8ba2\u5355\u53f7', '\u6765\u6e90', '\u5b9e\u6536\u91d1\u989d', '\u5230\u8d26\u79ef\u5206', '\u72b6\u6001', '\u4ea4\u6613\u65f6\u95f4'].map(t => <th key={t}>{t}</th>)}</tr></thead>
            <tbody>{data.orders.map(o => {
              const paid = o.status === 'succeeded';
              return <tr key={o.id}>
                <td>{o.userName || '\u2014'}<small>{o.userEmail || o.userId}</small></td>
                <td><code>{o.outTradeNo}</code>{o.providerTradeNo && <small>{o.providerTradeNo}</small>}</td>
                <td>{channelName(o.provider, o.paymentType)}</td>
                <td className={s.amount}>{paid && !pointsOnly ? money(o.paidAmountCents) : '\u2014'}</td>
                <td>{paid ? count(o.points) : '\u2014'}</td>
                <td><span className={s.badge} data-status={o.status}>{pointsOnly && paid ? '\u5df2\u5230\u8d26' : statuses[o.status]}</span></td>
                <td>{time(o.paidAt || o.createdAt)}</td>
              </tr>;
            })}</tbody>
          </table>
          {!data.orders.length && <div className={s.notice}>{'\u6ca1\u6709\u5339\u914d\u7684\u8bb0\u5f55'}</div>}
        </div>
        <footer className={s.row}>
          <span>{'\u5171 ' + count(data.total) + ' \u6761'}</span>
          <div className={s.pager}>
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}>{'\u4e0a\u4e00\u9875'}</button>
            {page + ' / ' + pages}
            <button disabled={page >= pages} onClick={() => setPage(page + 1)}>{'\u4e0b\u4e00\u9875'}</button>
          </div>
        </footer>
      </>}
  </section>;
}
