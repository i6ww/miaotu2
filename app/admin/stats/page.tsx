'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, Loader2 } from 'lucide-react';
import type { StatsReport } from '@/lib/admin-overview';
import { Orders } from './orders';
import { Report, type Metric } from './report';
import { useStats } from './use-stats';
import s from './stats.module.css';

const day = 86_400_000;
const beijingToday = () => new Date(Date.now() + 28_800_000).toISOString().slice(0, 10);
const firstDate = (last: string, days: number) => new Date(Date.parse(last) - (days - 1) * day).toISOString().slice(0, 10);

export default function StatsPage() {
  const [orders, setOrders] = useState(false);
  const [metric, setMetric] = useState<Metric>('cents');
  const [today, setToday] = useState('');
  const [days, setDays] = useState(30);
  const [custom, setCustom] = useState(false);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  useEffect(() => {
    const sync = () => setOrders(window.location.hash === '#orders');
    sync();
    window.addEventListener('hashchange', sync);
    setToday(beijingToday());
    const timer = setInterval(() => setToday(beijingToday()), 30000);
    return () => { clearInterval(timer); window.removeEventListener('hashchange', sync); };
  }, []);

  const end = custom ? until : today;
  const start = custom ? from : today && firstDate(today, days);
  const length = custom ? (Date.parse(end) - Date.parse(start)) / day + 1 : days;
  const valid = start && end && end <= today && start >= '1970-01-01' && length > 0 && length <= 90;
  const range = valid ? 'days=' + length + '&date=' + end : '';
  const { data, error, retry } = useStats<StatsReport>(range && range + '&view=report&points=current');

  return <div className={s.page} data-stats="">
    <div className={s.row}>
      <div>
        <h1>{'\u6570\u636e\u7edf\u8ba1'}</h1>
        <p>{valid ? start + ' \u81f3 ' + end + ' \u00b7 \u5317\u4eac\u65f6\u95f4' : '\u5317\u4eac\u65f6\u95f4'}</p>
      </div>
      <div className={s.periods}>
        {[7, 30, 90].map(n => <button key={n} aria-pressed={!custom && days === n}
          onClick={() => { setDays(n); setCustom(false); }}>{'\u8fd1 ' + n + ' \u5929'}</button>)}
        <button aria-pressed={custom} onClick={() => {
          if (!custom) { setFrom(start); setUntil(end); }
          setCustom(!custom);
        }}><CalendarDays size={16} />{'\u81ea\u5b9a\u4e49'}</button>
      </div>
    </div>
    {custom && <div className={s.dates}>
      <input type="date" aria-label={'\u5f00\u59cb\u65e5\u671f'} min="1970-01-01" max={today} value={from} onChange={e => setFrom(e.target.value)} />
      {'\u81f3'}
      <input type="date" aria-label={'\u7ed3\u675f\u65e5\u671f'} min={from} max={today} value={until} onChange={e => setUntil(e.target.value)} />
      <span>{'\u6700\u591a 90 \u5929'}</span>
    </div>}
    {today && !valid ? <div role="alert" className={s.notice}>{'\u8bf7\u9009\u62e9\u6709\u6548\u7684\u65e5\u671f\u8303\u56f4\uff0c\u6700\u591a 90 \u5929\uff0c\u622a\u6b62\u5230\u4eca\u5929\u3002'}</div>
      : error ? <div role="alert" className={s.notice}>{'\u7edf\u8ba1\u52a0\u8f7d\u5931\u8d25'}<button onClick={retry}>{'\u91cd\u8bd5'}</button></div>
      : data ? <>
        <Report report={data} orders={orders} metric={metric} setMetric={setMetric} />
        {orders && <Orders range={range} channels={data.channels} />}
      </> : <div className={s.notice} role="status"><Loader2 className="animate-spin" />{'\u6b63\u5728\u52a0\u8f7d\u7edf\u8ba1\u2026'}</div>}
  </div>;
}

