'use client';

import { useId, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ChevronDown, Clock, ListFilter } from 'lucide-react';
import type { DayStat, LiveStat } from '@/lib/admin-overview';
import s from './overview.module.css';

export const count = (n: number) => n.toLocaleString('zh-CN');
export const percent = (n: number | null) => n === null ? '\u2014' : (n * 100).toFixed(1) + '%';
export const seconds = (ms: number | null) => ms === null ? '\u2014' : (ms / 1000).toFixed(1) + ' \u79d2';

function path(values: number[], max: number) {
  const step = 100 / (values.length - 1);
  const height = values.map(n => 100 - 100 * n / max);
  // Clamp slopes at local extrema to avoid overshooting real totals.
  const slopes = height.map((h, i) => {
    const before = h - (height[i - 1] ?? h);
    const after = (height[i + 1] ?? h) - h;
    if (!i) return after;
    if (i === height.length - 1) return before;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  let d = 'M0 ' + height[0];
  for (let i = 1; i < height.length; i++) {
    const x = i * step;
    d += ` C${x - step * 2 / 3} ${height[i - 1] + slopes[i - 1] / 3},${x - step / 3} ${height[i] - slopes[i] / 3},${x} ${height[i]}`;
  }
  return d;
}

export function Curve({ values, max, color, mini = false, dashed = false }: {
  values: number[]; max: number; color: string; mini?: boolean; dashed?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const d = path(values, Math.max(1, max));
  return (
    <svg className={mini ? s.spark : s.curve} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={color} stopOpacity=".43" />
          <stop offset="1" stopColor={color} stopOpacity=".04" />
        </linearGradient>
      </defs>
      {!dashed && <path d={d + ' L100 100 H0 Z'} fill={`url(#${id})`} />}
      <path d={d} fill="none" stroke={color} strokeWidth={mini || dashed ? 2 : 3} strokeDasharray={dashed ? '5 6' : undefined}
        strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const series = [
  { key: 'images', color: '#0796ff', label: '\u56fe\u7247\u751f\u6210' },
  { key: 'videos', color: '#06daef', label: '\u89c6\u9891\u751f\u6210' },
] as const;

export function Trend({ daily }: { daily: DayStat[] }) {
  const [length, setLength] = useState(daily.length >= 60 ? 30 : 7);
  const [index, setIndex] = useState<number | null>(null);
  const days = daily.slice(-length);
  const peak = Math.max(...days.flatMap(d => [d.images, d.videos]));
  const scale = 10 ** Math.max(0, Math.floor(Math.log10(peak / 4)));
  const max = Math.max(4, Math.ceil(peak / 4 / scale) * 4 * scale);
  const x = (i: number) => i / (days.length - 1) * 100;
  const selected = index === null ? null : days[index];
  const ticks = Array.from({ length: 7 }, (_, i) => Math.round((length - 1) * i / 6));
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h2>{'\u751f\u6210\u8d8b\u52bf'}</h2>
        <div className={s.legend}>{series.map(item => <span key={item.key}>
          <i style={{ background: item.color }} />{item.label}
        </span>)}</div>
        <label className={s.select}>
          <select aria-label={'\u8d8b\u52bf\u5468\u671f'} value={length} onChange={e => { setLength(+e.target.value); setIndex(null); }}>
            <option value="7">{'\u6700\u8fd17\u5929'}</option>
            <option value="30">{'\u6700\u8fd130\u5929'}</option>
          </select><ChevronDown size={15} />
        </label>
      </div>
      <div className={s.plot} onPointerLeave={() => setIndex(null)}
        onPointerMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          setIndex(Math.max(0, Math.min(length - 1, Math.round((e.clientX - rect.left) / rect.width * (length - 1)))));
        }}>
        {[0, 1, 2, 3, 4].map(i => <div key={i} className={s.y} style={{ bottom: i * 25 + '%' }}>
          <span>{count(max * i / 4)}</span>
        </div>)}
        {ticks.map(i => <div key={i} className={s.x} style={{ left: x(i) + '%' }}><span>{days[i].date.slice(5)}</span></div>)}
        {series.map(item => <Curve key={item.key} values={days.map(d => d[item.key])} max={max} color={item.color} />)}
        {days.map((d, i) => <button key={d.date} aria-label={d.date + ' \u56fe\u7247 ' + d.images + ' \u89c6\u9891 ' + d.videos}
          onFocus={() => setIndex(i)} onBlur={() => setIndex(null)} onClick={() => setIndex(i)}
          className={s.sample} data-focus={index === i}
          style={{ left: x(i) + '%', width: 100 / length + '%' }}>
          {series.map(item => <i key={item.key} style={{ background: item.color, bottom: d[item.key] * 100 / max + '%' }} />)}
        </button>)}
        {peak === 0 && !selected && <span className={s.noTrend}>{'\u6682\u65e0\u751f\u6210\u8bb0\u5f55'}</span>}
        {selected && index !== null && <div className={s.tip} style={{
          left: `clamp(0px, calc(${x(index)}% - 40px), 100% - 162px)`,
        }}>
          {selected.date}
          {series.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.label}
            <b>{count(selected[item.key])}</b></span>)}
        </div>}
      </div>
    </section>
  );
}

export function Monitor({ live, rate, average }: { live: LiveStat; rate: number | null; average: number | null }) {
  const part = live.count ? live.imageCount / live.count * 100 : 0;
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h2>{'\u5b9e\u65f6\u4efb\u52a1\u76d1\u63a7'}</h2>
        <Link href="/admin/generations">{'\u67e5\u770b\u5168\u90e8\u4efb\u52a1'}<ArrowRight size={16} /></Link>
      </div>
      <div className={s.monitor}>
        <div className={s.ring} style={{ '--part': part + '%' } as CSSProperties} data-empty={!live.count}>
          <strong>{count(live.count)}</strong>{'\u6b63\u5728\u751f\u6210'}
        </div>
        <div className={s.split}>
          <span><i />{'\u56fe\u7247\u4efb\u52a1'}<b>{count(live.imageCount)}</b></span>
          <span><i />{'\u89c6\u9891\u4efb\u52a1'}<b>{count(live.videoCount)}</b></span>
        </div>
      </div>
      <div className={s.details}>
        <div title={'\u5f53\u524d\u56fe\u7247\u961f\u5217\u4e2d\u7b49\u5f85\u9886\u53d6\u7684\u4efb\u52a1'}><ListFilter /><span>{'\u6392\u961f\u4efb\u52a1\u6570'}<b>{count(live.queued)}</b></span></div>
        <div title={'\u6240\u9009\u671f\u95f4\u5df2\u5b8c\u6210\u6570 / (\u5df2\u5b8c\u6210\u6570 + \u5931\u8d25\u6570)'}><Check /><span>{'\u751f\u6210\u6210\u529f\u7387'}<b>{percent(rate)}</b></span></div>
        <div title={'\u6240\u9009\u671f\u95f4\u5df2\u5b8c\u6210\u4efb\u52a1\u4ece\u63d0\u4ea4\u5230\u66f4\u65b0\u7684\u5e73\u5747\u65f6\u95f4'}><Clock /><span>{'\u5e73\u5747\u8017\u65f6'}<b>{seconds(average)}</b></span></div>
      </div>
    </section>
  );
}
