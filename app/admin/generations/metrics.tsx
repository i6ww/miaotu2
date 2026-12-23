import { ChartPie, Check, FileText, LoaderCircle, X } from 'lucide-react';
import type { generationMetrics } from '@/lib/admin-overview';
import s from './records.module.css';

export type Metrics = Awaited<ReturnType<typeof generationMetrics>>;

const cards = [
  ['total', '\u4eca\u65e5\u4efb\u52a1', FileText, '#18abff'],
  ['active', '\u751f\u6210\u4e2d', LoaderCircle, '#009fff'],
  ['completed', '\u5df2\u5b8c\u6210', Check, '#10e2a4'],
  ['failed', '\u751f\u6210\u5931\u8d25', X, '#ff5757'],
  ['rate', '\u6210\u529f\u7387', ChartPie, '#00cfdc'],
] as const;

function Spark({ values }: { values: (number | null)[] }) {
  const samples = values.filter((n): n is number => n !== null);
  if (samples.length < 2) return null;
  const low = Math.min(...samples);
  const span = Math.max(...samples) - low;
  const y = (value: number) => span ? 29 - 26 * (value - low) / span : 16;
  const path = values.map((value, i) => {
    if (value === null) return '';
    const x = i * 15 + 1;
    const prev = values[i - 1];
    if (prev == null) return `M${x} ${y(value)}`;
    return `C${x - 7} ${y(prev)} ${x - 7} ${y(value)} ${x} ${y(value)}`;
  }).join(' ');
  return <svg viewBox="0 0 92 32" aria-hidden><path d={path} stroke="currentColor" strokeWidth="2.5" fill="none" /></svg>;
}

export function MetricsRow({ metrics }: { metrics?: Metrics }) {
  return <div className={s.cards}>{cards.map(([key, label, Icon, color]) => {
    const rate = key === 'rate';
    const live = key === 'active';
    const values = metrics?.days.map(day => {
      if (live) return metrics.imageCount + metrics.videoCount;
      if (!rate) return day[key];
      const done = day.completed + day.failed;
      return done ? day.completed * 100 / done : null;
    }) ?? [];
    const value = values[6];
    const yesterday = values[5];
    const change = value == null || yesterday == null || (!rate && !yesterday)
      ? null : (value - yesterday) * (rate ? 1 : 100 / yesterday);
    return <section key={key} style={{ color }} title={live ? '\u5168\u7ad9\u7b49\u5f85\u4e2d\u4e0e\u751f\u6210\u4e2d\uff0c\u542b\u8de8\u65e5\u4efb\u52a1'
      : rate ? '\u4eca\u65e5\u5df2\u5b8c\u6210 \u00f7\uff08\u5df2\u5b8c\u6210 + \u751f\u6210\u5931\u8d25\uff09' : '\u6309\u5317\u4eac\u65f6\u95f4\u7edf\u8ba1\uff0c\u6298\u7ebf\u4e3a\u8fd1\u4e03\u5929\u6570\u636e'}>
      <i><Icon /></i>
      <div><span>{label}</span><strong>{value == null ? '--' : rate ? value.toFixed(2) + '%' : value.toLocaleString('en-US')}</strong></div>
      <footer>
        {live && metrics ? <span>{'\u56fe\u7247 ' + metrics.imageCount + ' \u00b7 \u89c6\u9891 ' + metrics.videoCount}</span>
          : change == null ? <span>{'\u8f83\u6628\u65e5 --'}</span> :
          <span data-trend={Math.sign(change)}>{(change > 0 ? '\u2191 +' : change < 0 ? '\u2193 ' : '') + change.toFixed(1) + (rate ? ' pp' : '%')}
            <small>{'\u8f83\u6628\u65e5'}</small></span>}
        {!live && metrics && <Spark values={values} />}
      </footer>
    </section>;
  })}</div>;
}
