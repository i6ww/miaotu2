import { useState } from 'react';
import { Layers, UserPlus, Users, Wallet } from 'lucide-react';
import type { StatsReport } from '@/lib/admin-overview';
import { Curve, count, percent } from '../overview-charts';
import s from './stats.module.css';

const metrics = [
  { key: 'cents', name: '\u5b9e\u6536\u91d1\u989d', Icon: Wallet },
  { key: 'payers', name: '\u4ed8\u8d39\u7528\u6237', Icon: Users },
  { key: 'users', name: '\u65b0\u589e\u7528\u6237', Icon: UserPlus },
  { key: 'tasks', name: '\u751f\u6210\u4efb\u52a1', Icon: Layers },
] as const;
const colors = ['#2ac4ff', '#499eff', '#ae92ff', '#2cdabc'];
export type Metric = typeof metrics[number]['key'];
type Rows = StatsReport['daily'];
export const money = (value: number) => '\u00a5' + (value / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const valueOf = (key: Metric, n: number) => key === 'cents' ? money(n) : count(n);

export function channelName(provider: string, type: string) {
  if (provider === 'alipay') return '\u652f\u4ed8\u5b9d\u5b98\u65b9';
  if (provider === 'manual') return '\u7ba1\u7406\u5458\u52a0\u5206';
  if (provider === 'redemption') return '\u5151\u6362\u7801';
  const names: Record<string, string> = { alipay: '\u652f\u4ed8\u5b9d', wxpay: '\u5fae\u4fe1', wechat: '\u5fae\u4fe1', qqpay: 'QQ \u94b1\u5305' };
  return '\u6613\u652f\u4ed8 \u00b7 ' + (names[type] || type);
}

function Delta({ current, previous }: { current: number; previous: number }) {
  const change = current - previous;
  return <span className={s.comparison}>
    <b data-direction={Math.sign(change)}>
      {change === 0 ? '\u6301\u5e73' : previous === 0 ? '\u65b0\u589e' : (change > 0 ? '\u2191 ' : '\u2193 ') + percent(Math.abs(change) / previous)}
    </b>{'\u8f83\u4e0a\u671f'}
  </span>;
}

function Sources({ channels, total }: { channels: StatsReport['channels']; total: number }) {
  const paid = channels.filter(c => c.cents > 0);
  return <section className={s.sources}>
    <h2>{'\u5b9e\u6536\u6e20\u9053\u5360\u6bd4'}</h2>
    {!paid.length && <p>{'\u6240\u9009\u671f\u95f4\u6682\u65e0\u5b9e\u6536'}</p>}
    {paid.map(({ provider, paymentType, cents }, i) => (
      <div key={provider + ':' + paymentType} title={money(cents)}>
        <div className={s.row}><span>{channelName(provider, paymentType)}</span><b>{percent(cents / total)}</b></div>
        <div className={s.track}><i style={{ width: cents / total * 100 + '%', background: colors[i % colors.length] }} /></div>
      </div>
    ))}
  </section>;
}

function Plot({ current, previous, metric, compact }: {
  current: Rows; previous: Rows; metric: Metric; compact: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const length = current.length;
  const peak = Math.max(...current.map(d => d[metric]), ...(compact ? [] : previous.map(d => d[metric])));
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(peak / 4)));
  const max = Math.max(4, Math.ceil(peak / (4 * unit)) * 4 * unit);
  const ticks = Math.min(compact ? 2 : 7, length);
  const position = (i: number) => length === 1 ? 50 : 100 * i / (length - 1);
  const values = (rows: Rows) => length === 1 ? [rows[0][metric], rows[0][metric]] : rows.map(r => r[metric]);
  const selected = hover !== null && current[hover] ? hover : null;
  return <div className={s.plot} data-compact={compact} onPointerLeave={() => setHover(null)}
    onPointerMove={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      setHover(Math.min(length - 1, Math.max(0, Math.round((event.clientX - rect.left) / rect.width * (length - 1)))));
    }}>
    {[0, 1, 2, 3, 4].map(i => <div key={i} className={s.gridLine} style={{ bottom: i * 25 + '%' }}>
      {!compact && <span>{count(max * i / (metric === 'cents' ? 400 : 4))}</span>}
    </div>)}
    {Array.from({ length: ticks }, (_, n) => {
      const i = ticks === 1 ? 0 : Math.round((length - 1) * n / (ticks - 1));
      return <span className={s.tick} key={i} style={{ left: position(i) + '%' }}>{current[i].date.slice(5)}</span>;
    })}
    {!compact && <Curve values={values(previous)} max={max} color="#91aace" dashed />}
    <Curve values={values(current)} max={max} color="#22beff" />
    <input type="range" min="0" max={length - 1} aria-label={'\u67e5\u770b\u6bcf\u65e5\u6570\u503c'} value={selected ?? length - 1}
      aria-valuetext={current[selected ?? length - 1].date + ' ' + valueOf(metric, current[selected ?? length - 1][metric])}
      onChange={e => setHover(Number(e.target.value))} onFocus={() => setHover(length - 1)} onBlur={() => setHover(null)} />
    {selected !== null && <>
      <i className={s.cursor} style={{ left: position(selected) + '%' }} />
      <div className={s.tip} style={{ left: 'clamp(0px, calc(' + position(selected) + '% - 86px), 100% - 180px)' }}>
        {[current, previous].map(rows => <div className={s.row} key={rows[selected].date}>
          {rows[selected].date}<b>{valueOf(metric, rows[selected][metric])}</b>
        </div>)}
      </div>
    </>}
  </div>;
}

export function Report({ report, orders, metric, setMetric }: {
  report: StatsReport; orders: boolean; metric: Metric; setMetric: (key: Metric) => void;
}) {
  const middle = report.daily.length / 2;
  const current = report.daily.slice(middle);
  const previous = report.daily.slice(0, middle);
  const sum = (rows: Rows, key: Metric) => rows.reduce((n, d) => n + d[key], 0);
  const cash = sum(current, 'cents');
  const sources = <Sources channels={report.channels} total={cash} />;
  if (orders) return <div className={s.cash}>
    <div>
      <p>{'\u5b9e\u6536\u91d1\u989d\uff08\u5143\uff09'}</p>
      <strong>{money(cash)}</strong>
      <Delta current={cash} previous={sum(previous, 'cents')} />
      <p>{'\u5df2\u652f\u4ed8 ' + count(report.channels.reduce((n, c) => n + c.total, 0)) + ' \u7b14'}</p>
    </div>
    <Plot current={current} previous={previous} metric="cents" compact />
    {sources}
  </div>;

  return <>
    <div className={s.cards}>
      {metrics.map(({ key, name, Icon }, i) => {
        const value = key === 'payers' ? report.payers : sum(current, key);
        const baseline = key === 'payers' ? report.previousPayers : sum(previous, key);
        return <button key={key} aria-pressed={key === metric} onClick={() => setMetric(key)}>
          <span><Icon size={19} color={colors[i]} />{name}</span>
          <strong>{valueOf(key, value)}</strong>
          <Delta current={value} previous={baseline} />
        </button>;
      })}
    </div>
    <div className={s.charts}>
      <section className={s.panel}>
        <div className={s.row}>
          <h2>{metrics.find(m => m.key === metric)?.name + '\u8d8b\u52bf' + (metric === 'cents' ? '\uff08\u5143\uff09' : '')}</h2>
          <div className={s.legend}><i />{'\u672c\u671f'}<i />{'\u4e0a\u671f'}</div>
        </div>
        <Plot current={current} previous={previous} metric={metric} compact={false} />
      </section>
      {sources}
    </div>
    <section className={s.panel}>
      <div className={s.row}><h2>{'\u6bcf\u65e5\u660e\u7ec6'}</h2><a href="#orders">{'\u67e5\u770b\u5145\u503c\u8ba2\u5355 \u2192'}</a></div>
      <div className={s.tableWrap}>
        <table>
          <thead><tr>{['\u65e5\u671f', '\u5b9e\u6536\u91d1\u989d', '\u4ed8\u8d39\u7528\u6237', '\u65b0\u589e\u7528\u6237', '\u56fe\u7247\u4efb\u52a1', '\u89c6\u9891\u4efb\u52a1', '\u4efb\u52a1\u79ef\u5206'].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{[...current].reverse().map(d => <tr key={d.date}>
            <td>{d.date}</td><td className={s.amount}>{money(d.cents)}</td><td>{count(d.payers)}</td>
            <td>{count(d.users)}</td><td>{count(d.images)}</td><td>{count(d.videos)}</td><td>{d.points === null ? '\u2014' : count(d.points)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  </>;
}
