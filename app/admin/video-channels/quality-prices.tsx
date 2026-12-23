import type { VideoDuration, VideoModelFeatures, VideoQualityPrice } from '@/types';
import { durationSeconds, qualityCost } from '@/lib/video-quality-pricing';

type Spec = NonNullable<VideoModelFeatures['vividai']>;

export function QualityPrices({ spec, durations, onChange }: {
  spec?: Spec;
  durations: VideoDuration[];
  onChange: (value: Spec) => void;
}) {
  const rows = durations.filter(d => d.value.trim()).map(d => ({ ...d, value: d.value.trim() }));
  if (!spec?.qualities.length) {
    return <p className="text-sm text-foreground/60">{'\u5206\u8fa8\u7387\u5b9a\u4ef7\u9700\u8981\u6a21\u578b\u89c4\u683c\u3002\u8bf7\u5148\u5728 VividAI \u6e20\u9053\u540c\u6b65\u6a21\u578b\uff0c\u672a\u63d0\u4f9b\u5206\u8fa8\u7387\u7684\u6a21\u578b\u6cbf\u7528\u65f6\u957f\u4ef7\u3002'}</p>;
  }
  const current = spec;
  const timed = rows.some(row => durationSeconds(row.value) > 0);
  function change(quality: string, raw: string, duration?: string) {
    const pricing = { ...current.pricing };
    const rule: VideoQualityPrice = { ...pricing[quality] };
    if (duration !== undefined) {
      const overrides = { ...rule.overrides };
      if (raw === '') delete overrides[duration];
      else overrides[duration] = Number(raw);
      rule.overrides = overrides;
    } else if (raw === '') delete rule.perSecond;
    else rule.perSecond = Number(raw);
    pricing[quality] = rule;
    onChange({ ...current, pricing });
  }
  const input = 'w-24 rounded-lg border px-2 py-2 text-right outline-none focus:border-sky-400 placeholder:text-foreground/60';
  return (
    <section className="min-w-0 space-y-3 rounded-2xl border border-border/70 bg-card/40 p-4">
      <h3 className="font-semibold">{'\u5206\u8fa8\u7387\u5b9a\u4ef7'} <span className="text-sm font-normal text-foreground/60">{'\u00b7 \u79ef\u5206'}</span></h3>
      <p className="text-sm text-foreground/70">
        {timed && '\u586b\u5199\u6bcf\u79d2\u79ef\u5206\uff0c\u81ea\u52a8\u8ba1\u7b97\u5404\u65f6\u957f\u603b\u4ef7\u3002'}
        {'\u5355\u72ec\u586b\u5199\u7684\u603b\u4ef7\u4f18\u5148\uff0c\u6e05\u7a7a\u540e\u6062\u590d\u81ea\u52a8\u4ef7\u3002\u6ca1\u6709\u5355\u4ef7\u65f6\u6cbf\u7528\u539f\u65f6\u957f\u4ef7\u30020 \u8868\u793a\u514d\u8d39\u3002'}
      </p>
      <div className="max-h-96 overflow-auto rounded-xl border border-border/70">
        <table className="w-full text-sm tabular-nums">
          <thead className="sticky top-0 z-10 bg-card text-foreground/80">
            <tr>
              <th className="sticky left-0 bg-card p-3 text-left">{'\u5206\u8fa8\u7387'}</th>
              {timed && <th className="min-w-28 p-3">{'\u79ef\u5206 / \u79d2'}</th>}
              {rows.map((row, i) => <th key={i} className="whitespace-nowrap px-2 py-3">
                {row.value === 'default' ? '\u9ed8\u8ba4\u603b\u4ef7' : (row.label || row.value) + ' \u00b7 \u603b\u4ef7'}
              </th>)}
            </tr>
          </thead>
          <tbody>
            {spec.qualities.map(quality => {
              const rule = spec.pricing?.[quality];
              return <tr key={quality} className="border-t border-border/60">
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-3 text-left">{quality}</th>
                {timed && <td className="p-2 text-center">
                  <input className={input + ' border-border/70 bg-background/60'} type="number" min={0} step={1}
                    aria-label={quality + ' \u6bcf\u79d2\u79ef\u5206'} placeholder={'\u672a\u8bbe\u7f6e'} value={rule?.perSecond ?? ''}
                    onChange={e => change(quality, e.target.value)} />
                </td>}
                {rows.map((row, i) => {
                  const custom = rule?.overrides?.[row.value];
                  const computed = qualityCost(row, { perSecond: rule?.perSecond });
                  return <td key={i} className="p-2 text-center">
                    <input type="number" min={0} step={1} aria-label={quality + ' ' + row.value + ' \u603b\u79ef\u5206'}
                      className={input + (custom === undefined ? ' border-border/70 bg-background/40' : ' border-sky-500/60 bg-sky-500/10 text-sky-400')}
                      placeholder={String(computed)} value={custom ?? ''}
                      title={custom === undefined ? '\u81ea\u52a8\u603b\u4ef7 ' + computed : '\u81ea\u5b9a\u4e49\u603b\u4ef7\uff0c\u6e05\u7a7a\u6062\u590d ' + computed}
                      onChange={e => change(quality, e.target.value, row.value)} />
                  </td>;
                })}
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
