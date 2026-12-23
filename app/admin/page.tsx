'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import {
  ArrowRight, ArrowBigDown, ArrowBigUp, Coins, Clock, ImageIcon, UserRound, Video,
  TriangleAlert, Loader2, ChevronUp,
} from 'lucide-react';
import { useOverview } from '@/components/admin/sidebar';
import type { DayStat, Overview, LiveStat } from '@/lib/admin-overview';
import { Curve, Monitor, Trend, count, percent, seconds } from './overview-charts';
import s from './overview.module.css';

const periods = ['\u4eca\u65e5', '\u6628\u65e5', '\u8fd17\u5929', '\u8fd130\u5929'];
const currency = (cents: number) => '\u00a5' + (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2 });
const calendar = (back = 0) => new Date(Date.now() + 28_800_000 - back * 86_400_000).toISOString().slice(0, 10);
const clock = (ms: number) => new Date(ms + 28_800_000).toISOString().slice(0, 19).replace('T', ' ');
const sum = (data: DayStat[], key: Exclude<keyof DayStat, 'date'>) => data.reduce((n, d) => n + d[key], 0);
const cards = [
  { key: 'cents', label: '\u5145\u503c', icon: Coins, color: '#04ddfb' },
  { key: 'users', label: '\u65b0\u589e\u7528\u6237', icon: UserRound, color: '#1199ff' },
  { key: 'images', label: '\u56fe\u7247\u751f\u6210', icon: ImageIcon, color: '#8064ff' },
  { key: 'videos', label: '\u89c6\u9891\u751f\u6210', icon: Video, color: '#00daeb' },
  { key: 'live', label: '\u751f\u6210\u4e2d', icon: Clock, color: '#ff9e16' },
  { key: 'failed', label: '\u751f\u6210\u5931\u8d25', icon: TriangleAlert, color: '#ff485d' },
] as const;

function Metrics({ report, today }: { report: Overview; today: string }) {
  const { daily, days, live } = report;
  const [samples, setSamples] = useState<number[]>([]);
  useEffect(() => {
    if (live) setSamples(values => [...values.slice(-11), live.count]);
  }, [live]);
  return (
    <div className={s.metrics}>
      {cards.map(({ key, label, color, icon: Icon }) => {
        if (key === 'live' && !live) return null;
        const value = key === 'live' ? live?.count ?? 0 : sum(daily.slice(-days), key);
        const previous = key === 'live' ? 0 : sum(daily.slice(-days * 2, -days), key);
        const delta = previous ? (value - previous) / previous : null;
        const points = key === 'live' ? [] : daily.slice(-Math.max(days, 7)).map(d => d[key]);
        const prefix = days === 1 && report.last === today && (key === 'cents' || key === 'users') ? '\u4eca\u65e5' : '';
        return (
          <section key={key} className={s.metric} style={{ '--tone': color } as CSSProperties}>
            <h2><span><Icon /></span>{prefix + label}</h2>
            <strong title={key === 'cents' ? currency(value) : count(value)}>{key === 'cents' ? currency(value) : count(value)}</strong>
            {key === 'live' && live ? <div className={s.comparison}>
              <div className={s.liveCaption}>
                <span>{'\u5168\u7ad9\u4efb\u52a1'}</span>
                <b>{'\u5b9e\u65f6'}</b>
              </div>
              {samples.length > 1 && <Curve mini values={samples} max={Math.max(...samples)} color={color} />}
            </div> : <div className={s.comparison}>
              <div>
                <b data-bad={key === 'failed'} data-down={value < previous}>
                  {delta !== null && delta !== 0 && (delta > 0 ? <ArrowBigUp /> : <ArrowBigDown />)}
                  {delta === null ? value ? '\u65b0\u589e' : '\u6301\u5e73' : (delta > 0 ? '+' : '') + percent(delta)}
                </b>
                <span>{days === 1 ? report.last === today ? '\u8f83\u6628\u65e5' : '\u8f83\u524d\u65e5' : '\u8f83\u4e0a\u671f'}</span>
              </div>
              <Curve mini values={points} max={Math.max(...points)} color={color} />
            </div>}
          </section>
        );
      })}
    </div>
  );
}

const paymentLabels: Record<string, string> = {
  alipay_official: '\u652f\u4ed8\u5b9d\u5b98\u65b9', alipay: '\u652f\u4ed8\u5b9d', wxpay: '\u5fae\u4fe1\u652f\u4ed8', wechat: '\u5fae\u4fe1\u652f\u4ed8', qqpay: 'QQ\u94b1\u5305',
};
const statusLabels = { succeeded: '\u5df2\u5b8c\u6210', pending: '\u5f85\u652f\u4ed8', failed: '\u5931\u8d25' };

function Orders({ orders }: Pick<Overview, 'orders'>) {
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h2>{'\u6700\u65b0\u5145\u503c\u8ba2\u5355'}</h2>
        <Link href="/admin/stats#orders">{'\u67e5\u770b\u66f4\u591a'}<ArrowRight size={16} /></Link>
      </div>
      <div className={s.tableWrap}>
        <table>
          <thead><tr>{['\u7528\u6237', '\u5145\u503c\u91d1\u989d', '\u652f\u4ed8\u65b9\u5f0f', '\u8ba2\u5355\u72b6\u6001', '\u652f\u4ed8\u65f6\u95f4'].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{orders.map(({ id, name, cents, method, status, paid }, i) => (
            <tr key={id}>
              <td><div className={s.user} title={name}>
                <b style={{ '--hue': 200 + i * 47 } as CSSProperties}>{Array.from(name || '?')[0]}</b>
                <span>{name || '\u5df2\u6ce8\u9500'}</span>
              </div></td>
              <td>{currency(cents)}</td><td>{paymentLabels[method] || method}</td>
              <td><span className={s.badge} data-state={status}>{statusLabels[status]}</span></td>
              <td>{paid > 0 ? clock(paid) : '\u2014'}</td>
            </tr>
          ))}</tbody>
        </table>
        {!orders.length && <div className={s.empty}>{'\u6240\u9009\u671f\u95f4\u6682\u65e0\u5145\u503c\u8ba2\u5355'}</div>}
      </div>
    </section>
  );
}

function Channels({ channels }: Pick<Overview, 'channels'>) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h2 title={'\u4ec5\u7edf\u8ba1\u6709\u6e20\u9053\u8bb0\u5f55\u7684\u4efb\u52a1\uff0c\u72b6\u6001\u6765\u81ea\u6e20\u9053\u914d\u7f6e'}>{'\u6e20\u9053\u8fd0\u884c\u72b6\u6001'}</h2>
        {channels.length > 6
          ? <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {expanded ? '\u6536\u8d77' : '\u67e5\u770b\u5168\u90e8'}{expanded ? <ChevronUp size={16} /> : <ArrowRight size={16} />}
          </button>
          : <Link href="/admin/image-channels">{'\u6e20\u9053\u7ba1\u7406'}<ArrowRight size={16} /></Link>}
      </div>
      <div className={s.tableWrap}>
        <table className={s.channels}>
          <thead><tr>{['\u6e20\u9053\u540d\u79f0', '\u542f\u7528\u72b6\u6001', '\u6210\u529f\u7387', '\u5e73\u5747\u8017\u65f6', '\u8c03\u7528\u91cf'].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{(expanded ? channels : channels.slice(0, 6)).map(c => (
            <tr key={c.kind + c.id}>
              <td><Link href={c.kind === 'image' ? '/admin/image-channels' : '/admin/video-channels'} title={c.name}>
                {c.name + (c.kind === 'image' ? '\uff08\u56fe\u7247\uff09' : '\uff08\u89c6\u9891\uff09')}
              </Link></td>
              <td><span className={s.enabled} data-on={c.enabled}>{c.enabled ? '\u5df2\u542f\u7528' : '\u5df2\u505c\u7528'}</span></td>
              <td>{percent(c.rate)}</td><td>{seconds(c.average)}</td>
              <td><div className={s.barRow}><span><i style={{ width: c.total * 100 / (channels[0].total || 1) + '%' }} /></span>{count(c.total)}</div></td>
            </tr>
          ))}</tbody>
        </table>
        {!channels.length && <div className={s.empty}>{'\u6682\u65e0\u6e20\u9053\u914d\u7f6e'}</div>}
      </div>
    </section>
  );
}

function Dashboard({ report, today }: { report: Overview; today: string }) {
  const selected = report.daily.slice(-report.days);
  const completed = sum(selected, 'completed');
  const settled = completed + sum(selected, 'failed');
  const timed = sum(selected, 'timed');
  return <>
    <Metrics report={report} today={today} />
    <div className={s.charts}>
      <Trend daily={report.daily} key={report.last + report.days} />
      {report.live && <Monitor live={report.live} rate={settled ? completed / settled : null}
        average={timed ? sum(selected, 'elapsed') / timed : null} />}
    </div>
    <div className={s.tables}>
      <Orders orders={report.orders} />
      {report.live && <Channels channels={report.channels} />}
    </div>
  </>;
}

async function read<T>(query: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/admin/overview?' + query, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Overview unavailable');
  return response.json();
}

export default function AdminPage() {
  const { admin, revision, setSummary } = useOverview();
  const [period, setPeriod] = useState(0);
  const [date, setDate] = useState('');
  const [today, setToday] = useState('');
  const [report, setReport] = useState<Overview>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [stale, setStale] = useState(false);
  const last = period === -1 ? date : period === 1 && today ? calendar(1) : today;
  const days = period === 3 ? 30 : period === 2 ? 7 : 1;
  const failureCount = report && report.last === last && report.days === days
    ? sum(report.daily.slice(-days), 'failed') : null;
  useEffect(() => {
    if (admin && !error && failureCount !== null) {
      setSummary({ period: periods[period] || date, failed: failureCount, date: last, days });
    }
    return () => setSummary(null);
  }, [admin, date, days, error, failureCount, last, period, setSummary]);

  useEffect(() => {
    setToday(calendar());
    const timer = setInterval(() => setToday(calendar()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!last) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh(liveOnly = false) {
      if (!liveOnly || !document.hidden) {
        try {
          if (liveOnly) {
            const live = await read<LiveStat>('live=1', signal);
            if (!signal.aborted) setReport(old => old && { ...old, live });
          } else {
            const data = await read<Overview>('days=' + days + '&date=' + last, signal);
            if (!signal.aborted) setReport(data);
          }
          if (!signal.aborted) setStale(false);
        } catch {
          if (!signal.aborted) {
            if (liveOnly) setStale(true);
            else { setError(true); return; }
          }
        }
      }
      if (!signal.aborted && admin) timer = setTimeout(() => refresh(true), 10000);
    }
    setError(false);
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [admin, revision, days, last, retry]);

  return (
    <div className={s.overview} data-overview="" data-admin={admin}>
      <div className={s.heading}>
        <div>
          <h1>{'\u8fd0\u8425\u6982\u89c8'}</h1>
          <p>{'\u5b9e\u65f6\u638c\u63e1\u5e73\u53f0\u8fd0\u8425\u4e0e\u751f\u6210\u52a8\u6001'}</p>
        </div>
        <div className={s.filters}>
          <div>{periods.map((label, i) => (
            <button key={label} aria-pressed={i === period} onClick={() => setPeriod(i)}>{label}</button>
          ))}</div>
          <input type="date" aria-label={'\u9009\u62e9\u65e5\u671f\uff08\u5317\u4eac\u65f6\u95f4\uff09'} title={'\u9009\u62e9\u65e5\u671f\uff08\u5317\u4eac\u65f6\u95f4\uff09'}
            min="1970-01-01" max={today} value={last} onChange={event => {
              if (event.target.value && event.target.validity.valid) {
                setDate(event.target.value);
                setPeriod(-1);
              }
            }} />
        </div>
      </div>
      {error ? <div role="alert" className={s.empty}>
        {'\u6570\u636e\u52a0\u8f7d\u5931\u8d25'}<button onClick={() => setRetry(n => n + 1)}>{'\u91cd\u8bd5'}</button>
      </div> : report && report.last === last && report.days === days ? <>
        {stale && <p role="status" className={s.warning}>{'\u5b9e\u65f6\u4efb\u52a1\u5237\u65b0\u5931\u8d25\uff0c\u663e\u793a\u4e0a\u6b21\u6570\u636e'}</p>}
        <Dashboard report={report} today={today} />
      </> : <div className={s.empty} role="status"><Loader2 className="animate-spin" />{'\u52a0\u8f7d\u8fd0\u8425\u6570\u636e'}</div>}
    </div>
  );
}

