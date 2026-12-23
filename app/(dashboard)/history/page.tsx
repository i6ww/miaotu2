'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, Check, Grid2X2, Images, List, Loader2, Search, Trash2, X } from 'lucide-react';
import { CustomSelect } from '@/components/ui/select-custom';
import { toast } from '@/components/ui/toaster';
import shell from '@/components/layout/studio-shell.module.css';
import type { HistoryItem, HistoryResult } from '@/lib/history-query';
import { storeRemix } from '@/lib/history-remix';
import { Artwork, Details, eventTime, isActive, isCard, isVideo } from './artwork';
import styles from './history.module.css';

const tabs = [['all', '\u5168\u90e8'], ['image', '\u56fe\u7247'], ['video', '\u89c6\u9891'], ['character', '\u89d2\u8272\u5361']];
const dates = [['all', '\u5168\u90e8\u65e5\u671f'], ['0', '\u4eca\u5929'], ['1', '\u6628\u5929'], ['7', '\u6700\u8fd1 7 \u5929'], ['30', '\u6700\u8fd1 30 \u5929']];
const states = [['all', '\u5168\u90e8\u72b6\u6001'], ['active', '\u751f\u6210\u4e2d'], ['completed', '\u5df2\u5b8c\u6210'], ['failed', '\u5931\u8d25\u6216\u53d6\u6d88']];
const sortOptions = [['latest', '\u6700\u65b0\u751f\u6210'], ['oldest', '\u6700\u65e9\u751f\u6210']];

function Filter({ items, value, onChange, name }: {
  items: string[][]; value: string; onChange: (value: string) => void; name: string;
}) {
  return <CustomSelect ariaLabel={name} contentClassName={shell.selectMenu} value={value}
    onValueChange={onChange} options={items.map(([value, label]) => ({ value, label }))} />;
}

function midnight(daysAgo: number) {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - daysAgo);
  return day.getTime();
}

function groupByDay(items: HistoryItem[]) {
  const groups = new Map<string, HistoryItem[]>();
  const today = midnight(0);
  const yesterday = midnight(1);
  for (const item of items) {
    const stamp = eventTime(item);
    const label = stamp >= today ? '\u4eca\u5929' : stamp >= yesterday ? '\u6628\u5929' :
      new Date(stamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
    const group = groups.get(label) || [];
    group.push(item);
    groups.set(label, group);
  }
  return Array.from(groups);
}

const empty: HistoryResult = { data: [], total: 0, hasMore: false, active: 0, failed: 0 };
type Removal = { label: string; items?: HistoryItem[]; action?: 'all' | 'all-errors' };

async function removeItems(removal: Removal) {
  async function send(url: string, body: object, method = 'POST') {
    const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error((await response.json()).error || '\u5220\u9664\u5931\u8d25');
  }
  const url = '/api/user/history/delete';
  if (removal.action) return send(url, { action: removal.action });
  const items = removal.items || [];
  const ids = items.filter(item => !isCard(item)).map(item => item.id);
  if (ids.length) await send(url, { action: 'batch', ids });
  for (const item of items.filter(isCard)) {
    await send('/api/user/character-cards', { cardId: item.id }, 'DELETE');
  }
}

export default function HistoryPage() {
  const router = useRouter();
  const [kind, setKind] = useState('all');
  const [range, setRange] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('latest');
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [list, setList] = useState(false);
  const [result, setResult] = useState(empty);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState('');
  const [manage, setManage] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [removal, setRemoval] = useState<Removal>();
  const [deleting, setDeleting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const currentFilter = new URLSearchParams({ view: 'library', kind, status, sort, q: query }).toString();
  const lastFilter = useRef('');
  const autoSelect = useRef(true);
  const loadedPages = useRef(0);
  const items = result.data;
  const focus = items.find(item => item.id === selected);
  const selectable = items.filter(item => !isActive(item));
  const chosen = selectable.filter(item => checked.includes(item.id));
  const grouped = groupByDay(items);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    const key = currentFilter + range;
    if (lastFilter.current !== key) {
      lastFilter.current = key;
      loadedPages.current = 0;
      setResult(empty);
      setChecked([]);
      setSelected('');
      setPage(1);
      if (scroll.current) scroll.current.scrollTop = 0;
      if (page !== 1) return;
    }
    const controller = new AbortController();
    const append = page > loadedPages.current && page > 1;
    const params = new URLSearchParams(currentFilter);
    if (range !== 'all') {
      const days = Number(range);
      params.set('since', String(midnight(days > 1 ? days - 1 : days)));
      params.set('before', String(midnight(days === 1 ? 0 : -1)));
    }
    async function load() {
      setError(false);
      setLoading(true);
      try {
        const rows = new Map<string, HistoryItem>();
        let next: HistoryResult = empty;
        for (let index = append ? page : 1; index <= page; index++) {
          params.set('page', String(index));
          const res = await fetch('/api/user/history?' + params, { cache: 'no-store', signal: controller.signal });
          if (!res.ok) throw new Error('History unavailable');
          next = await res.json();
          if (controller.signal.aborted) return;
          for (const item of next.data) rows.set(item.id, item);
          if (!next.hasMore) break;
        }
        loadedPages.current = page;
        setResult(prev => ({ ...next, data: append
          ? [...prev.data.filter(item => !rows.has(item.id)), ...Array.from(rows.values())] : Array.from(rows.values()) }));
        if (!append) {
          const first = autoSelect.current && window.matchMedia('(min-width: 1100px)').matches ? (rows.keys().next().value || '') : '';
          setSelected(prev => rows.has(prev) ? prev : first);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [currentFilter, range, page, revision]);

  useEffect(() => {
    if (manage || loading || error) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') setRevision(value => value + 1);
    };
    const timer = result.active ? window.setInterval(refresh, 15000) : undefined;
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [manage, loading, error, result.active]);

  useEffect(() => {
    if (removal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [removal]);

  function close() {
    autoSelect.current = false;
    setSelected('');
  }
  function inspect(item: HistoryItem) {
    if (!manage) {
      autoSelect.current = true;
      setSelected(item.id);
    } else if (!isActive(item)) {
      if (!checked.includes(item.id) && checked.length >= 100) {
        toast({ title: '\u4e00\u6b21\u6700\u591a\u9009\u62e9 100 \u4ef6\u4f5c\u54c1' });
        return;
      }
      setChecked(prev => prev.includes(item.id) ? prev.filter(id => id !== item.id) : [...prev, item.id]);
    }
  }
  function remix(item: HistoryItem) {
    try {
      storeRemix(item);
      router.push(isVideo(item) ? '/video?remix=1' : '/image?remix=1');
    } catch {
      toast({ title: '\u65e0\u6cd5\u8f7d\u5165\u521b\u4f5c\u53c2\u6570\uff0c\u8bf7\u590d\u5236\u63d0\u793a\u8bcd\u540e\u91cd\u8bd5', variant: 'destructive' });
    }
  }
  async function confirmRemoval() {
    if (!removal || deleting) return;
    setDeleting(true);
    try {
      await removeItems(removal);
      toast({ title: '\u5220\u9664\u6210\u529f' });
      setManage(false);
    } catch (err) {
      toast({ title: '\u5220\u9664\u672a\u5b8c\u6210', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setChecked([]);
      setRemoval(undefined);
      setDeleting(false);
      loadedPages.current = 0;
      setPage(1);
      setRevision(v => v + 1);
    }
  }

  return <div className={styles.library}>
    <div className={styles.browser} ref={scroll}>
      <header className={styles.header}>
        <div className={styles.row}>
          <div className={styles.heading}><h1>{'\u6211\u7684\u4f5c\u54c1'}</h1><span>{result.total + ' \u4e2a\u4f5c\u54c1'}</span></div>
          <div className={styles.controls}>
            <label className={styles.search}><Search size={19} />
              <input type="search" placeholder={'\u641c\u7d22\u63d0\u793a\u8bcd\u6216\u6a21\u578b...'} aria-label={'\u641c\u7d22\u63d0\u793a\u8bcd\u6216\u6a21\u578b'} maxLength={180} value={input}
                onChange={e => setInput(e.target.value)} />
            </label>
            <div className={styles.date}><CalendarDays size={17} /><Filter name={'\u65e5\u671f'} items={dates} value={range} onChange={setRange} /></div>
            <button className={styles.button} aria-pressed={manage} onClick={() => {
              setManage(!manage); setChecked([]); close();
            }}>{manage ? '\u9000\u51fa\u7ba1\u7406' : '\u6279\u91cf\u7ba1\u7406'}</button>
          </div>
        </div>
        <div className={styles.row}>
          <div className={styles.tabs}>
            {tabs.map(([value, label]) => <button key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>)}
          </div>
          <div className={styles.controls}>
            <Filter name={'\u751f\u6210\u72b6\u6001'} items={states} value={status} onChange={setStatus} />
            <Filter name={'\u65f6\u95f4\u6392\u5e8f'} items={sortOptions} value={sort} onChange={setSort} />
            <div className={styles.views}>
              <button aria-label={'\u7f51\u683c\u89c6\u56fe'} aria-pressed={!list} onClick={() => setList(false)}><Grid2X2 size={19} /></button>
              <button aria-label={'\u5217\u8868\u89c6\u56fe'} aria-pressed={list} onClick={() => setList(true)}><List size={20} /></button>
            </div>
          </div>
        </div>
        {manage && <div className={styles.manage}>
          <button disabled={!selectable.length} onClick={() => setChecked(chosen.length ? [] : selectable.slice(0, 100).map(item => item.id))}>
            {chosen.length ? '\u53d6\u6d88\u5168\u9009' : selectable.length > 100 ? '\u9009\u62e9\u524d 100 \u9879' : '\u5168\u9009\u5df2\u52a0\u8f7d'}</button>
          <button disabled={!chosen.length} onClick={() => setRemoval({ items: chosen, label: '\u9009\u4e2d\u7684 ' + chosen.length + ' \u4ef6\u4f5c\u54c1' })}>
            <Trash2 size={15} />{'\u5220\u9664\u9009\u4e2d (' + chosen.length + ')'}</button>
          {kind === 'all' && !query && range === 'all' && <>
            {!!result.failed && <button onClick={() => setRemoval({ action: 'all-errors', label: '\u5168\u90e8\u5931\u8d25\u548c\u5df2\u53d6\u6d88\u7684\u56fe\u7247\u3001\u89c6\u9891\u8bb0\u5f55' })}>{'\u6e05\u9664\u5931\u8d25\u8bb0\u5f55'}</button>}
            {status === 'all' && <button onClick={() => setRemoval({ action: 'all', label: '\u5168\u90e8\u5df2\u7ed3\u675f\u7684\u56fe\u7247\u548c\u89c6\u9891\u8bb0\u5f55\uff08\u542b\u5931\u8d25\u8bb0\u5f55\uff09' })}>{'\u6e05\u7a7a\u5a92\u4f53'}</button>}
          </>}
        </div>}
      </header>
      <div className={styles.body} aria-busy={loading}>
        {grouped.map(([name, entries], index) => <section key={name} className={styles.day}>
          <h2>{name}<small>{entries.length + (index === grouped.length - 1 && result.hasMore ? '+ \u4e2a\u4f5c\u54c1' : ' \u4e2a\u4f5c\u54c1')}</small></h2>
          <div className={list ? styles.list : styles.grid}>
            {entries.map(item => <Artwork key={item.id} item={item} manage={manage} list={list}
              selected={manage ? checked.includes(item.id) : selected === item.id}
              open={() => inspect(item)} remix={() => remix(item)} />)}
          </div>
        </section>)}
        {error ? <div className={styles.center}><span>{'\u6682\u65f6\u65e0\u6cd5\u52a0\u8f7d\u4f5c\u54c1'}</span><button className={styles.button} onClick={() => setRevision(v => v + 1)}>{'\u91cd\u65b0\u52a0\u8f7d'}</button></div>
          : !items.length && !loading ? <div className={styles.center}><Images size={46} />
            <strong>{query || kind !== 'all' || status !== 'all' || range !== 'all' ? '\u6ca1\u6709\u7b26\u5408\u6761\u4ef6\u7684\u4f5c\u54c1' : '\u8fd8\u6ca1\u6709\u4f5c\u54c1'}</strong>
            <button className={styles.button} onClick={() => {
              if (!query && kind === 'all' && status === 'all' && range === 'all') router.push('/image');
              else { setInput(''); setQuery(''); setKind('all'); setStatus('all'); setRange('all'); }
            }}>{query || kind !== 'all' || status !== 'all' || range !== 'all' ? '\u91cd\u7f6e\u7b5b\u9009' : '\u5f00\u59cb\u521b\u4f5c'}</button></div>
          : loading && !items.length ? <div className={styles.center}><Loader2 className="animate-spin" />{'\u6b63\u5728\u52a0\u8f7d\u4f5c\u54c1'}</div>
          : result.hasMore && <button className={styles.more} disabled={loading} onClick={() => setPage(v => v + 1)}>{loading ? '\u52a0\u8f7d\u4e2d\u2026' : '\u52a0\u8f7d\u66f4\u591a'}</button>}
      </div>
    </div>
    {!manage && focus && <Details key={focus.id} item={focus} close={close} remix={() => remix(focus)}
      remove={() => setRemoval({ items: [focus], label: '\u8fd9\u4ef6\u4f5c\u54c1' })} />}
    <dialog ref={dialog} className={styles.confirm} onCancel={e => { e.preventDefault(); if (!deleting) setRemoval(undefined); }}>
      <h2>{'\u786e\u8ba4\u5220\u9664'}</h2><p>{'\u786e\u5b9a\u5220\u9664' + removal?.label + '\uff1f\u6b64\u64cd\u4f5c\u65e0\u6cd5\u64a4\u9500\u3002'}</p>
      <div><button className={styles.button} disabled={deleting} onClick={() => setRemoval(undefined)}><X size={16} />{'\u53d6\u6d88'}</button>
        <button disabled={deleting} onClick={confirmRemoval}><Check size={16} />{deleting ? '\u6b63\u5728\u5220\u9664\u2026' : '\u786e\u8ba4\u5220\u9664'}</button></div>
    </dialog>
  </div>;
}
