'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Copy, EllipsisVertical, RefreshCw, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useOverview } from '@/components/admin/sidebar';
import { toast } from '@/components/ui/toaster';
import { MetricsRow, type Metrics } from './metrics';
import { copy, Detail, Elapsed, Status, Thumbnail } from './detail';
import { beijingDate, channelTypeLabel, modelName, STATUS_OPTIONS, TIME_OPTIONS, type FailureSummary, type GenerationRecord } from './records';
import s from './records.module.css';

const tabs = { total: '\u5168\u90e8\u4efb\u52a1', images: '\u56fe\u7247\u751f\u6210', videos: '\u89c6\u9891\u751f\u6210', failed: '\u5931\u8d25\u4efb\u52a1', review: '\u5f85\u6838\u5bf9' };
type Tab = keyof typeof tabs;
type Report = {
  summary: Record<Tab, number>;
  data: GenerationRecord[];
  failureSummary?: FailureSummary;
  metrics: Metrics;
  total: number;
  availableChannelTypes: string[];
};
const initial = { q: '', kind: '', status: '', channelType: '', userId: '', user: '', period: 'today',
  start: '', end: '', tab: 'total' as Tab, page: 1, limit: 20 };
const day = 86400000;
const midnight = (date: string) => Date.parse(date + 'T00:00:00+08:00');

function query(f: typeof initial, today: string) {
  const p = new URLSearchParams({ metrics: '1', page: String(f.page), limit: String(f.limit), tab: f.tab });
  if (f.status !== 'failed' && f.tab !== 'failed' && f.tab !== 'review') p.set('failures', '0');
  for (const key of ['q', 'kind', 'status', 'channelType', 'userId'] as const) {
    if (f[key].trim()) p.set(key, f[key].trim());
  }
  if (f.period === 'custom') {
    if (f.start) p.set('startTime', String(midnight(f.start)));
    if (f.end) p.set('endTime', String(midnight(f.end) + day - 1));
  } else if (f.period !== 'all') {
    const days = parseInt(f.period) || 1;
    p.set('startTime', String(midnight(today) - (days - 1) * day));
    p.set('endTime', String(midnight(today) + day - 1));
  }
  return p.toString();
}

function Choice({ value, options, change, calendar }: {
  value: string; options: { value: string; label: string }[]; change: (value: string) => void; calendar?: boolean;
}) {
  return <label className={s.choice}>
    {calendar && <CalendarDays size={17} />}
    <select aria-label={calendar ? '\u65f6\u95f4\u8303\u56f4' : options[0].label} value={value} onChange={e => change(e.target.value)}>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select><ChevronDown size={15} />
  </label>;
}

export default function GenerationsPage() {
  const search = useSearchParams();
  const { revision, setSummary, admin } = useOverview();
  const [filters, setFilters] = useState(initial);
  const [auto, setAuto] = useState(true);
  const [selected, select] = useState<string[]>([]);
  const [detail, show] = useState<GenerationRecord>();
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tick, refresh] = useState(0);
  const [now, setNow] = useState(0);
  const today = now ? beijingDate(now).slice(0, 10) : '';
  const { page, limit, tab } = filters;
  const total = report?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / limit));
  const records = report?.data ?? [];
  const failure = report?.failureSummary;
  const failed = report?.metrics.days[6].failed;
  const allSelected = records.length > 0 && selected.length === records.length;

  function filter(values: Partial<typeof initial>) {
    setFilters(prev => ({ ...prev, page: 1, ...values }));
    select([]);
  }

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (search.get('tab') !== 'failed') return;
    const date = search.get('date') || '';
    const days = Number(search.get('days'));
    const custom = /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(midnight(date)) && [1, 7, 30].includes(days);
    filter({ ...initial, tab: 'failed', ...(custom ? {
      period: 'custom', start: beijingDate(midnight(date) - (days - 1) * day).slice(0, 10), end: date,
    } : {}) });
  }, [search]);

  useEffect(() => {
    if (failed !== undefined) setSummary({ period: '\u4eca\u65e5', failed });
    return () => setSummary(null);
  }, [failed, setSummary]);

  useEffect(() => {
    if (!auto || busy || detail || selected.length) return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh(n => n + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, [auto, busy, detail, selected.length]);

  useEffect(() => {
    if (!today || !admin) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const response = await fetch('/api/admin/generations?' + query(filters, today), { signal, cache: 'no-store' });
        if (!response.ok) throw Error();
        const value: Report = await response.json();
        if (signal.aborted) return;
        const last = Math.max(1, Math.ceil(value.total / filters.limit));
        if (filters.page > last) {
          filter({ page: last });
          return;
        }
        setReport(value);
        setError('');
        select(ids => ids.filter(id => value.data.some(row => row.id === id)));
      } catch {
        if (!signal.aborted) setError('\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u5237\u65b0\u91cd\u8bd5');
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    }, filters.q ? 300 : 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [admin, today, filters, tick, revision]);

  async function remove(id: string) {
    if (!confirm('\u786e\u5b9a\u5220\u9664\u6b64\u8bb0\u5f55\uff1f')) return;
    try {
      const res = await fetch('/api/admin/generations', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
      });
      if (!res.ok || !(await res.json()).success) throw Error();
      toast({ title: '\u8bb0\u5f55\u5df2\u5220\u9664' });
      refresh(n => n + 1);
    } catch {
      toast({ title: '\u5220\u9664\u5931\u8d25', variant: 'destructive' });
    }
  }

  if (!admin) return <p>{'\u65e0\u6743\u9650\u67e5\u770b\u751f\u6210\u8bb0\u5f55'}</p>;
  return <div className={s.page} data-generations>
    <header className={s.heading}>
      <div><h1>{'\u751f\u6210\u8bb0\u5f55'}</h1><p>{'\u67e5\u770b\u548c\u7ba1\u7406\u5168\u7ad9 AI \u521b\u4f5c\u4efb\u52a1'}</p></div>
      <button role="switch" aria-checked={auto} onClick={() => setAuto(!auto)}
        title={'\u6bcf 30 \u79d2\u5237\u65b0\uff0c\u67e5\u770b\u8be6\u60c5\u6216\u52fe\u9009\u8bb0\u5f55\u65f6\u6682\u505c'}>{'\u81ea\u52a8\u5237\u65b0'}<i /></button>
      <button className={s.refresh} onClick={() => refresh(n => n + 1)} disabled={busy}>
        <RefreshCw size={17} className={busy ? 'animate-spin' : ''} />{'\u5237\u65b0'}
      </button>
    </header>
    <MetricsRow metrics={report?.metrics} />
    <div className={s.filters}>
      <label className={s.search}><Search size={19} />
        <input type="search" placeholder={'\u641c\u7d22\u7528\u6237\u3001\u90ae\u7bb1\u6216\u63d0\u793a\u8bcd'} value={filters.q} onChange={e => filter({ q: e.target.value })} />
      </label>
      <Choice value={filters.kind} change={kind => filter({ kind, tab: 'total' })}
        options={[{ value: '', label: '\u5168\u90e8\u7c7b\u578b' }, { value: 'image', label: '\u56fe\u7247' }, { value: 'video', label: '\u89c6\u9891' }]} />
      <Choice value={filters.channelType} change={channelType => filter({ channelType })}
        options={[{ value: '', label: '\u5168\u90e8\u6e20\u9053' }, ...(report?.availableChannelTypes || []).map(value => ({ value, label: channelTypeLabel(value) }))]} />
      <Choice value={filters.status} change={status => filter({ status, tab: 'total' })} options={STATUS_OPTIONS} />
      <Choice calendar value={filters.period} change={period => filter({ period })} options={TIME_OPTIONS} />
      <button className={s.reset} onClick={() => filter({ ...initial, limit })}><RotateCcw size={16} />{'\u91cd\u7f6e\u7b5b\u9009'}</button>
    </div>
    {filters.period === 'custom' && <div className={s.dates}>
      <input aria-label={'\u5f00\u59cb\u65e5\u671f'} type="date" value={filters.start} max={filters.end || today} onChange={e => filter({ start: e.target.value })} />
      {'\u81f3'}<input aria-label={'\u7ed3\u675f\u65e5\u671f'} type="date" value={filters.end} min={filters.start} max={today} onChange={e => filter({ end: e.target.value })} />
    </div>}
    <div className={s.tabs}>
      {(Object.keys(tabs) as Tab[]).map(key => <button key={key} aria-pressed={tab === key}
        onClick={() => filter({ tab: key })}>{tabs[key]}<span>{report?.summary[key].toLocaleString() ?? '--'}</span></button>)}
      {filters.userId && <button onClick={() => filter({ userId: '', user: '' })}>{filters.user}<X size={15} /></button>}
      {selected.length > 0 && <button onClick={() => copy(selected.join('\n'))}><Copy size={16} />{'\u590d\u5236\u4efb\u52a1 ID (' + selected.length + ')'}</button>}
    </div>
    {failure && failure.total > 0 && <details className={s.failures}>
      <summary>{'\u5931\u8d25\u539f\u56e0\u5206\u5e03'}</summary>
      {failure.categories.map(c => <span key={c.key} title={c.topMessages.join('\n')}>{c.label + ' ' + c.count}</span>)}
    </details>}
    {error && <p role="alert" className={s.error}>{error}</p>}
    <div className={s.box}>
      <div className={s.scroll}>
        <table aria-busy={busy}>
          <thead><tr>
            <th><input type="checkbox" aria-label={'\u5168\u9009\u5f53\u524d\u9875'} checked={allSelected}
              onChange={() => select(allSelected ? [] : records.map(r => r.id))} /></th>
            {['\u4f5c\u54c1', '\u7528\u6237\u4fe1\u606f', '\u6a21\u578b\u4e0e\u6e20\u9053', '\u63d0\u793a\u8bcd', '\u4efb\u52a1\u72b6\u6001', '\u6d88\u8017\u79ef\u5206', '\u751f\u6210\u8017\u65f6', '\u63d0\u4ea4\u65f6\u95f4', '\u64cd\u4f5c']
              .map(label => <th key={label}>{label}</th>)}
          </tr></thead>
          <tbody>{records.map(r => {
            const checked = selected.includes(r.id);
            const kind = r.type.endsWith('-video') ? '\u89c6\u9891' : r.type.endsWith('-image') ? '\u56fe\u50cf' : r.type;
            const user = r.userName || r.userEmail || r.userId;
            const channel = [r.channelName, kind].filter(Boolean).join(' \u00b7 ');
            return <tr key={r.id} data-checked={checked}>
              <td><input type="checkbox" checked={checked} aria-label={'\u9009\u62e9 ' + r.id}
                onChange={() => select(ids => checked ? ids.filter(id => id !== r.id) : [...ids, r.id])} /></td>
              <td><Thumbnail item={r} open={() => show(r)} /></td>
              <td><button title={'\u53ea\u770b\u8be5\u7528\u6237 ' + user} className={s.user} onClick={() => filter({ userId: r.userId, user })}>
                <b>{user}</b><small title={r.userEmail}>{r.userEmail}</small></button></td>
              <td><b title={modelName(r)}>{modelName(r)}</b><small title={channel}>{channel}</small></td>
              <td><button className={s.prompt} title={r.prompt} onClick={() => show(r)}>{r.prompt || '--'}</button></td>
              <td><Status item={r} /></td>
              <td>{r.cost}</td><td><Elapsed item={r} /></td>
              <td><time>{beijingDate(r.createdAt)}</time></td>
              <td><div className={s.actions}>
                <button onClick={() => show(r)}>{'\u67e5\u770b\u8be6\u60c5'}</button>
                <Menu.Root><Menu.Trigger aria-label={'\u66f4\u591a\u64cd\u4f5c'}><EllipsisVertical size={18} /></Menu.Trigger>
                  <Menu.Portal><Menu.Content align="end" className={s.menu}>
                    <Menu.Item onSelect={() => void copy(r.id)}><Copy size={15} />{'\u590d\u5236\u4efb\u52a1 ID'}</Menu.Item>
                    <Menu.Item onSelect={() => void remove(r.id)}><Trash2 size={15} />{'\u5220\u9664\u8bb0\u5f55'}</Menu.Item>
                  </Menu.Content></Menu.Portal>
                </Menu.Root>
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {!records.length && !error && <div className={s.empty}>{!report || busy ? '\u52a0\u8f7d\u4e2d\u2026' : '\u5f53\u524d\u7b5b\u9009\u6761\u4ef6\u4e0b\u6682\u65e0\u8bb0\u5f55'}</div>}
      <footer className={s.pager}>
        <span>{'\u5171 ' + total.toLocaleString() + ' \u6761\u8bb0\u5f55\uff0c\u6bcf\u9875 ' + limit + ' \u6761'}</span>
        <button disabled={page <= 1} aria-label={'\u4e0a\u4e00\u9875'} onClick={() => filter({ page: page - 1 })}><ChevronLeft size={17} /></button>
        {Array.from(new Set([1, ...Array.from({ length: Math.min(5, pages) }, (_, i) =>
          Math.max(1, Math.min(page - 2, pages - 4)) + i), pages])).map((n, i, a) =>
          <span key={n}>{n > a[i - 1] + 1 && ' \u2026 '}<button aria-current={page === n ? 'page' : undefined}
            onClick={() => filter({ page: n })}>{n}</button></span>)}
        <button disabled={page >= pages} aria-label={'\u4e0b\u4e00\u9875'} onClick={() => filter({ page: page + 1 })}><ChevronRight size={17} /></button>
        <Choice value={String(limit)} change={n => filter({ limit: Number(n) })}
          options={[10, 20, 50, 100].map(n => ({ value: String(n), label: n + ' \u6761/\u9875' }))} />
      </footer>
    </div>
    {detail && <Detail item={detail} close={() => show(undefined)} />}
  </div>;
}

