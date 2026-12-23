'use client';

import type { InviteReport } from '@/lib/invite-report';
import { formatDate } from '@/lib/utils';

export function InviteRecords({ report, page, change, toggle }: {
  report: InviteReport; page: number; change: (page: number) => void;
  toggle?: (id: string, enabled: boolean) => void;
}) {
  const { total, valid, today, earned, entries } = report;
  const metrics = [['\u7d2f\u8ba1\u9080\u8bf7', total], ['\u6709\u6548\u9080\u8bf7', valid], ['\u4eca\u65e5\u65b0\u589e', today],
    [toggle ? '\u7d2f\u8ba1\u53d1\u653e\u79ef\u5206' : '\u7d2f\u8ba1\u83b7\u5f97\u79ef\u5206', earned]] as const;
  return <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(([name, value]) => <section key={name} className="rounded-2xl border border-border bg-card p-4">
        <div className="text-sm text-muted-foreground">{name}</div>
        <strong className="mt-2 block text-2xl tabular-nums text-foreground">{value.toLocaleString()}</strong>
      </section>)}
    </div>
    <section className="rounded-2xl border border-border bg-card p-5 text-foreground">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{'\u9080\u8bf7\u8bb0\u5f55'}</h2>
        <span className="text-sm text-muted-foreground">{'\u6709\u6548\u8f6c\u5316\u7387 '}{total ? (100 * valid / total).toFixed(1) : 0}%</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-sm [&_td]:py-4 [&_td]:pr-5 [&_th]:pr-5 [&_th]:pb-3">
          <thead className="text-muted-foreground"><tr>
            {toggle && <th>{'\u9080\u8bf7\u4eba / \u9080\u8bf7\u7801'}</th>}
            <th>{'\u597d\u53cb'}</th><th>{'\u7ed1\u5b9a\u65f6\u95f4'}</th><th>{'\u72b6\u6001'}</th><th>{'\u9080\u8bf7\u4eba\u79ef\u5206'}</th>
            {toggle && <><th>{'\u65b0\u4eba\u79ef\u5206'}</th><th>{'\u9080\u8bf7\u8d44\u683c'}</th></>}
          </tr></thead>
          <tbody>{entries.map((item, i) => <tr key={i} className="border-t border-border">
            {toggle && <td>{item.owner || '\u2014'}<div className="text-muted-foreground">{item.code}</div></td>}
            <td>{item.friend || '\u2014'}</td><td>{formatDate(item.date)}</td>
            <td>{item.source === 'legacy' ? '\u5386\u53f2\u8bb0\u5f55' : item.qualified
              ? <span className="font-medium text-emerald-700 dark:text-emerald-400">{'\u5df2\u8fbe\u6807'}</span>
              : item.trigger === 'payment' ? '\u5f85\u9996\u6b21\u5145\u503c' : '\u5f85\u9996\u6b21\u521b\u4f5c'}</td>
            <td><details><summary className="cursor-pointer font-semibold text-sky-700 dark:text-sky-300">
              {item.points + item.firstPayment + item.rebate}</summary>
              <div className="mt-1 text-xs leading-6 text-muted-foreground">{'\u9080\u8bf7 '}{item.points}<br />
                {'\u9996\u5145 '}{item.firstPayment}<br />{'\u5145\u503c\u8fd4\u79ef\u5206 '}{item.rebate}</div></details></td>
            {toggle && <><td>{item.signup}</td><td><button className="rounded-lg border border-border px-3 py-2 hover:bg-muted"
              onClick={() => toggle(item.ownerId!, !item.enabled)}>{item.enabled ? '\u505c\u7528\u9080\u8bf7' : '\u6062\u590d\u9080\u8bf7'}</button></td></>}
          </tr>)}</tbody>
        </table>
      </div>
      {!entries.length && <p className="py-8 text-center text-sm text-muted-foreground">{'\u6682\u65e0\u9080\u8bf7\u8bb0\u5f55'}</p>}
      {total > 20 && <div className="mt-3 flex items-center justify-end gap-4 text-sm">
        <button disabled={page === 1} onClick={() => change(page - 1)} className="disabled:opacity-50">{'\u4e0a\u4e00\u9875'}</button>
        {page} / {Math.ceil(total / 20)}
        <button disabled={page * 20 >= total} onClick={() => change(page + 1)} className="disabled:opacity-50">{'\u4e0b\u4e00\u9875'}</button>
      </div>}
    </section>
  </>;
}
