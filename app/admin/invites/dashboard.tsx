'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { InviteRecords } from '@/components/invite-records';
import type { InviteOverview, InviteReport } from '@/lib/invite-report';

type Data = { report: InviteReport; overview: InviteOverview; owner?: { email: string; id: string; enabled: number } };
const control = 'min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground';
const endpoint = '/api/admin/invite-relations';

export function InviteDashboard() {
  const [data, setData] = useState<Data>();
  const [page, change] = useState(1);
  const [filters, setFilters] = useState('');
  const [version, refresh] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setError(false);
    fetch(endpoint + '?page=' + page + '&' + filters, { signal: abort.signal, cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(); return res.json(); })
      .then(value => { if (!abort.signal.aborted) setData(value); })
      .catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => abort.abort();
  }, [page, filters, version]);

  async function toggle(id: string, enabled: boolean) {
    if (!window.confirm(enabled ? '\u6062\u590d\u8be5\u7528\u6237\u7684\u9080\u8bf7\u8d44\u683c\uff1f' : '\u6682\u505c\u8be5\u7528\u6237\u7684\u9080\u8bf7\u8d44\u683c\u53ca\u540e\u7eed\u9080\u8bf7\u5956\u52b1\uff1f')) return;
    try {
      const response = await fetch(endpoint, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, enabled }) });
      if (!response.ok) throw new Error();
      refresh(v => v + 1);
    } catch { setError(true); }
  }

  return <div className="space-y-5">
    <div className="flex items-center justify-between">
      <h1 className="text-2xl font-semibold">{'\u9080\u8bf7\u7ba1\u7406'}</h1>
      <Link href="/admin/site#invite-settings" className={control}>{'\u9080\u8bf7\u89c4\u5219\u8bbe\u7f6e'}</Link>
    </div>
    <form className="flex flex-wrap items-center gap-3" onSubmit={event => {
      event.preventDefault();
      const params = new URLSearchParams();
      new FormData(event.currentTarget).forEach((value, key) => params.set(key, String(value)));
      setFilters(params.toString());
      change(1);
      refresh(v => v + 1);
    }}>
      <input className={control + ' flex-1'} name="q" placeholder={'\u641c\u7d22\u7528\u6237\u3001\u90ae\u7bb1\u6216\u9080\u8bf7\u7801'} />
      <select className={control} name="status" aria-label={'\u9080\u8bf7\u72b6\u6001'}>
        <option value="">{'\u5168\u90e8\u72b6\u6001'}</option><option value="qualified">{'\u5df2\u8fbe\u6807'}</option>
        <option value="pending">{'\u5f85\u8fbe\u6807'}</option><option value="paid">{'\u5df2\u5956\u52b1\u9080\u8bf7\u4eba'}</option><option value="legacy">{'\u5386\u53f2\u5173\u7cfb'}</option>
      </select>
      <input type="date" name="start" aria-label={'\u8d77\u59cb\u65e5\u671f'} className={control} />
      <input type="date" name="end" aria-label={'\u7ed3\u675f\u65e5\u671f'} className={control} />
      <button className="rounded-lg bg-sky-700 px-5 py-2 text-white hover:bg-sky-800">{'\u67e5\u8be2'}</button>
    </form>
    {error && <p role="alert">{'\u64cd\u4f5c\u5931\u8d25\uff0c\u8bf7\u91cd\u65b0\u67e5\u8be2'}</p>}
    {data?.owner && <p>{data.owner.email}{'\u3000'}
      <button className={control} onClick={() => toggle(data.owner!.id, data.owner!.enabled === 0)}>
        {data.owner.enabled === 0 ? '\u6062\u590d\u9080\u8bf7' : '\u505c\u7528\u9080\u8bf7'}</button></p>}
    {data && <>
      <InviteRecords report={data.report} page={page} change={change} toggle={toggle} />
      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer">{'\u5168\u7ad9\u9080\u8bf7\u699c TOP 10 \u00b7 \u9080\u8bf7\u7528\u6237\u7d2f\u8ba1\u5728\u7ebf\u5145\u503c \u00a5'}{(data.overview.cents / 100).toFixed(2)}</summary>
        {data.overview.top.map((item, i) => <p key={i} className="mt-2">{i + 1}. {item.email}{' \u00b7 '}{item.total}{' \u4eba'}</p>)}
      </details>
      {data.overview.conflicts.length > 0 && <details className="rounded-xl border border-amber-500/50 p-4">
        <summary className="cursor-pointer">{'\u5f85\u6838\u5bf9\u7684\u5386\u53f2\u5f52\u5c5e\uff08\u6700\u591a\u663e\u793a 50 \u6761\uff09'}</summary>
        {data.overview.conflicts.map(item => <p key={item.email}>{item.email}{' \u00b7 '}{item.owners}{' \u4f4d\u9080\u8bf7\u4eba'}</p>)}
      </details>}
    </>}
  </div>;
}
