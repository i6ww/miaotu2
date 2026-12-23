/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, AudioLines, ChevronDown, Image as ImageIcon, LayoutGrid, Music, Plus, Scan, Video, X } from 'lucide-react';
import { referenceSizeMiB, videoReferenceLimit, videoReferenceSeconds, videoReferenceTypes, type VideoCapabilities, type VideoReferenceKind } from '@/lib/vivid-video-capabilities';
import { labelReferences } from '@/lib/vivid-video-mentions';
import type { Asset, Transfer } from '@/lib/vivid-reference-uploads';
import css from './vivid-assets.module.css';

const media = {
  image: { label: '\u56fe\u7247', icon: ImageIcon },
  video: { label: '\u89c6\u9891', icon: Video },
  audio: { label: '\u97f3\u9891', icon: AudioLines },
};
const kinds = Object.keys(media) as VideoReferenceKind[];

interface Props {
  assets: Asset[];
  spec: VideoCapabilities;
  transfers: Record<string, Transfer>;
  expanded: boolean;
  toggle: (value: boolean) => void;
  add: (files: FileList, kind?: VideoReferenceKind) => void;
  change: (next: Asset[]) => void;
  insert: (token: string) => void;
  metadata: (url: string, seconds: number) => void;
  retry: (asset: Asset) => void;
  locked: boolean;
  issue: string;
}

export function VividAssets({ assets, spec, transfers, expanded, toggle, add, change, insert, metadata, retry, locked, issue }: Props) {
  const [filter, setFilter] = useState<VideoReferenceKind | 'all'>('all');
  const [preview, setPreview] = useState<Asset>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [dragging, setDragging] = useState(false);
  const failed = Object.values(transfers).some(transfer => transfer.error);
  useEffect(() => {
    if (failed || issue) setFilter('all');
  }, [failed, issue]);
  const refs = labelReferences(assets);
  const available = kinds.filter(k => videoReferenceLimit(spec, k) || assets.some(asset => asset.kind === k));
  if (!available.length) return null;
  const active = expanded && filter !== 'all' && available.includes(filter) ? filter : 'all';
  const visible = refs.filter(({ asset }) => active === 'all' || active === asset.kind);
  const pickers = available.map(kind => {
    const group = assets.filter(asset => asset.kind === kind);
    const max = videoReferenceLimit(spec, kind);
    const limit = videoReferenceSeconds(spec, kind);
    const seconds = group.reduce((sum, asset) => sum + (asset.seconds || 0), 0);
    const overTime = Boolean(limit && seconds > limit);
    return { kind, ...media[kind], count: group.length, max, limit, seconds, overTime };
  });
  function move(index: number, delta: number) {
    const next = assets.slice();
    const from = assets.indexOf(visible[index].asset);
    const to = assets.indexOf(visible[index + delta].asset);
    [next[from], next[to]] = [next[to], next[from]];
    change(next);
  }
  return <section className={css.panel} data-expanded={expanded} data-dragging={dragging}
    aria-label={'\u53c2\u8003\u7d20\u6750'} onDragOver={e => { e.preventDefault(); setDragging(true); }}
    onDragLeave={e => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false); }}
    onDrop={e => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
    onKeyDown={e => { if (e.key === 'Escape' && !preview) toggle(false); }}>
    <div className={css.row}>
      <div className={css.pickers}>
        {pickers.map(({ kind, label, icon: Icon, count, max, limit, overTime }) => {
          const full = count >= max;
          const hint = '\u9009\u62e9\u6216\u62d6\u5165\u7d20\u6750\uff0c\u5355\u4e2a\u6587\u4ef6\u6700\u5927 ' + referenceSizeMiB[kind] + ' MiB';
          return <label key={kind} className={css.picker} data-disabled={full || locked}
            data-filled={count > 0} data-invalid={count > max || overTime}
            title={full ? '\u5df2\u8fbe\u6570\u91cf\u4e0a\u9650' : hint + (limit ? '\uff0c\u7d2f\u8ba1\u6700\u591a ' + limit + ' \u79d2' : '')}>
            <Icon size={19} strokeWidth={1.9} aria-hidden />
            <span>{label}</span>
            <span className={css.count}><b>{count}</b>/{max}</span>
            {!full && !locked && <Plus className={css.plus} size={15} aria-hidden />}
            <input type="file" multiple disabled={full || locked} aria-label={'\u4e0a\u4f20' + label + ' ' + count + '/' + max}
              accept={[...videoReferenceTypes[kind], ...(kind === 'audio' ? ['.m4a', '.wav'] : [])].join(',')}
              onChange={e => { if (e.target.files) add(e.target.files, kind); e.target.value = ''; }} />
          </label>;
        })}
      </div>
      <button type="button" className={css.toggle} aria-expanded={expanded}
        onClick={() => { setFilter('all'); toggle(!expanded); }}>
        {expanded ? <ChevronDown size={18} /> : <LayoutGrid size={17} />}
        <span>{expanded ? '\u6536\u8d77' : '\u7ba1\u7406\u7d20\u6750'} {assets.length || ''}</span>
      </button>
    </div>
    <div className={css.durations} aria-live="polite">
      {pickers.filter(p => p.kind !== 'image' && p.count > 0).map(({ kind, label, seconds, limit, overTime }) =>
        <span key={kind} data-invalid={overTime}>
          {label + '\u7d2f\u8ba1 ' + Number(seconds.toFixed(3)) + (limit ? ' / ' + limit : '') + ' \u79d2'}
        </span>
      )}
    </div>
    {expanded && <div className={css.filter}>
      {(['all', ...available] as const).map(k => <button type="button" key={k} aria-pressed={active === k}
        onClick={() => setFilter(k)}>{k === 'all' ? '\u5168\u90e8' : media[k].label}</button>)}
      <span>{'\u70b9\u51fb\u7f29\u7565\u56fe\u63d2\u5165\u5f15\u7528'}</span>
    </div>}
    {expanded && !visible.length && <p className={css.empty}>{'\u62d6\u5165\u7d20\u6750\uff0c\u6216\u4f7f\u7528\u4e0a\u65b9\u6309\u94ae\u6279\u91cf\u6dfb\u52a0'}</p>}
    {assets.map(asset => {
      if (asset.kind === 'image' || asset.seconds !== undefined) return null;
      const Tag = asset.kind;
      return <Tag key={asset.url} hidden preload="metadata" src={asset.url}
        onLoadedMetadata={e => metadata(asset.url, e.currentTarget.duration)} onError={() => metadata(asset.url, 0)} />;
    })}
    {!!visible.length && <div className={css.items}>
      {visible.map(({ asset, token }, index) => {
        const transfer = transfers[asset.url];
        return <article key={asset.url} className={css.item} data-error={!!transfer?.error || asset.seconds === 0}>
          <button className={css.thumb} type="button" title={'\u5f15\u7528 ' + token + ' \u00b7 ' + asset.file.name}
            onClick={() => insert(token)}>
            {asset.kind === 'image' ? <img src={asset.url} alt="" /> :
              asset.kind === 'video' ? <video src={asset.url} muted playsInline preload="metadata" /> : <Music size={21} />}
            <span>{token.slice(1)}</span>
          </button>
          {transfer?.progress !== undefined && <div className={css.progress}>{transfer.progress}%</div>}
          <button className={css.remove} type="button" title={'\u79fb\u9664 ' + token}
            onClick={() => change(assets.filter(item => item !== asset))}><X size={14} /></button>
          {expanded && <>
            <p title={asset.file.name}>{asset.file.name}</p>
            <div className={css.tools}>
              <button type="button" title={'\u9884\u89c8 ' + token} onClick={() => { setPreview(asset); dialog.current?.showModal(); }}><Scan size={16} /></button>
              <button type="button" title={'\u524d\u79fb ' + token} disabled={!index} onClick={() => move(index, -1)}><ArrowLeft size={15} /></button>
              <button type="button" title={'\u540e\u79fb ' + token} disabled={index === visible.length - 1} onClick={() => move(index, 1)}><ArrowRight size={15} /></button>
              {asset.seconds !== undefined && <small>{Number(asset.seconds.toFixed(2))}s</small>}
            </div>
            {transfer?.error && <div className={css.failure}>
              <span title={transfer.error}>{transfer.error}</span>
              <button type="button" disabled={!!issue || locked} onClick={() => retry(asset)}>{'\u91cd\u8bd5'}</button>
            </div>}
          </>}
        </article>;
      })}
    </div>}
    <dialog ref={dialog} className={css.preview} onClose={() => setPreview(undefined)}>
      {preview && <>
        <div className={css.row}><span>{preview.file.name}</span>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={'\u5173\u95ed\u9884\u89c8'}><X /></button>
        </div>
        {preview.kind === 'image' ? <img src={preview.url} alt={preview.file.name} /> :
          preview.kind === 'video' ? <video src={preview.url} controls playsInline /> : <audio src={preview.url} controls />}
      </>}
    </dialog>
  </section>;
}
