/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, Download, Ellipsis, ImageOff, Link2, Loader2, Maximize2, Play, Sparkles, Trash2, User, X } from 'lucide-react';
import { downloadAsset } from '@/lib/download';
import { toast } from '@/components/ui/toaster';
import type { HistoryItem } from '@/lib/history-query';
import styles from './history.module.css';

export const isCard = (item: HistoryItem) => item.type === 'character-card';
export const isVideo = (item: HistoryItem) => item.type.includes('video');
export const isActive = (item: HistoryItem) => ['pending', 'processing'].includes(item.status);
export const eventTime = (item: HistoryItem) => item.status === 'completed' && item.updatedAt || item.createdAt;
const modelName = (item: HistoryItem) => item.modelName || item.params.model || (isCard(item) ? '\u89d2\u8272\u5361' : isVideo(item) ? '\u89c6\u9891' : '\u56fe\u7247');
const title = (item: HistoryItem) => (item.prompt || '').trim().split(/[\uff0c\u3002\uff01\uff1f,!?\n]/)[0].slice(0, 36) || modelName(item);
const playable = (item: HistoryItem) => item.status === 'completed' && !!item.resultUrl;
const date = (item: HistoryItem) => new Date(eventTime(item)).toLocaleString('zh-CN', { hour12: false });

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast({ title: '\u5df2\u590d\u5236' });
  } catch {
    toast({ title: '\u590d\u5236\u5931\u8d25\uff0c\u8bf7\u624b\u52a8\u590d\u5236', variant: 'destructive' });
  }
}

async function download(item: HistoryItem, url = item.resultUrl) {
  try {
    await downloadAsset(url, 'miaotu-' + item.id + (isVideo(item) ? '.mp4' : '.png'));
  } catch {
    toast({ title: '\u4e0b\u8f7d\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5', variant: 'destructive' });
  }
}

function Status({ item }: { item: HistoryItem }) {
  const progress = Number(item.params.progress);
  return <span className={styles.state} data-active={isActive(item)}>
    {isActive(item) ? <><Loader2 className="animate-spin" />{item.status === 'pending' ? '\u7b49\u5f85\u4e2d' :
      '\u751f\u6210\u4e2d' + (progress > 0 ? ' ' + Math.round(progress) + '%' : '')}</> :
      item.status === 'completed' ? <><User />{'\u6682\u65e0\u9884\u89c8'}</> :
      <><AlertCircle />{item.status === 'cancelled' ? '\u5df2\u53d6\u6d88' : '\u751f\u6210\u5931\u8d25'}</>}
  </span>;
}

function Clip({ item }: { item: HistoryItem }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [length, setLength] = useState(parseFloat(item.params.duration || ''));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
      else element.pause();
    }, { rootMargin: '150px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const seconds = Math.round(length);
  return <>
    <video ref={ref} muted playsInline loop preload="metadata" src={visible ? item.resultUrl : undefined}
      onLoadedMetadata={e => setLength(e.currentTarget.duration)}
      onError={() => setFailed(true)}
      onMouseEnter={e => {
        if (window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches)
          void e.currentTarget.play().catch(() => {});
      }}
      onMouseLeave={e => e.currentTarget.pause()} onClick={e => e.currentTarget.pause()} />
    <span className={styles.stamp}>{failed ? <ImageOff size={15} /> : <Play size={14} fill="currentColor" />}
      {Number.isFinite(seconds) && seconds > 0 && [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')}</span>
  </>;
}

type Actions = { item: HistoryItem; remix: () => void };

export function Artwork({ item, open, selected, list, manage, remix }: Actions & {
  open: () => void; selected: boolean; list: boolean; manage: boolean;
}) {
  const [broken, setBroken] = useState(false);
  return <article className={styles.art} data-selected={selected}>
    <button className={styles.cover} onClick={open} aria-label={title(item)} aria-pressed={selected} disabled={manage && isActive(item)}>
      <span className={styles.frame}>
        {!playable(item) ? <Status item={item} /> : isVideo(item) ? <Clip item={item} /> :
          broken ? <ImageOff /> : <img src={item.resultUrl} alt="" loading="lazy" onError={() => setBroken(true)} />}
        {isCard(item) && <span className={styles.badge}><User size={14} />{item.prompt || '\u89d2\u8272\u5361'}</span>}
      </span>
      {list && <span className={styles.summary}><strong>{item.prompt || title(item)}</strong><span>{modelName(item) + ' \u00b7 ' + date(item)}</span></span>}
      {(selected || (manage && !isActive(item))) && <span className={styles.tick}>{selected && <Check size={18} strokeWidth={3} />}</span>}
    </button>
    {!manage && playable(item) && <div className={styles.actions}>
      <button onClick={() => void download(item)}><Download />{'\u4e0b\u8f7d'}</button>
      {item.prompt && <button onClick={() => void copy(item.prompt)}><Copy />{isCard(item) ? '\u590d\u5236\u540d\u79f0' : '\u590d\u5236\u63d0\u793a\u8bcd'}</button>}
      {!isCard(item) && <button onClick={remix}><Sparkles />{'\u518d\u6b21\u521b\u4f5c'}</button>}
    </div>}
  </article>;
}

function Preview({ item, full, dimensions }: {
  item: HistoryItem; full?: boolean; dimensions?: (size: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  if (!playable(item)) return <Status item={item} />;
  if (failed) return <span className={styles.state}><ImageOff />{'\u9884\u89c8\u52a0\u8f7d\u5931\u8d25'}</span>;
  return isVideo(item)
    ? <video onError={() => setFailed(true)} controls playsInline preload="metadata" src={item.resultUrl}
        onLoadedMetadata={({ currentTarget: v }) => dimensions?.(v.videoWidth + ' \u00d7 ' + v.videoHeight)} />
    : <img src={item.resultUrl} alt={title(item)} onError={() => setFailed(true)}
        onLoad={({ currentTarget: img }) => dimensions?.(img.naturalWidth + ' \u00d7 ' + img.naturalHeight)}
        className={full ? styles.large : undefined} />;
}

export function Details({ item, close, remove, remix }: Actions & { close: () => void; remove: () => void }) {
  const [size, setSize] = useState('');
  const [more, setMore] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [busy, setBusy] = useState(false);
  const viewer = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const { params } = item;
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open], [role="listbox"]')) return;
      if (more) setMore(false);
      else close();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [close, more]);
  async function cleanVideo() {
    setBusy(true);
    try {
      const res = await fetch('/api/sora/unwatermark', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permalink: params.permalink }) });
      const payload = await res.json();
      if (!res.ok || !payload.data?.download_link) throw new Error(payload.error || '\u53bb\u6c34\u5370\u5931\u8d25');
      await download(item, payload.data.download_link);
    } catch (error) {
      toast({ title: (error as Error).message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  }
  const quality = params.imageSize || params.size || (isVideo(item) ? params.quality : '');
  const ratio = params.aspectRatio === 'landscape' ? '16:9' : params.aspectRatio === 'portrait' ? '9:16' : params.aspectRatio;
  const link = item.resultUrl && !item.resultUrl.startsWith('data:');
  return <aside ref={panel} className={styles.details} aria-label={'\u4f5c\u54c1\u8be6\u60c5'}>
    <div className={styles.detailHead}><h2>{'\u4f5c\u54c1\u8be6\u60c5'}</h2><button onClick={close} aria-label={'\u5173\u95ed\u8be6\u60c5'}><X size={23} /></button></div>
    <div className={styles.detailBody}>
      <div className={styles.preview}>
        <Preview item={item} dimensions={setSize} />
        {playable(item) && <button aria-label={'\u5168\u5c4f\u67e5\u770b'} onClick={() => {
          panel.current?.querySelector('video')?.pause();
          setFullscreen(true);
          viewer.current?.showModal();
        }}><Maximize2 size={17} /></button>}
      </div>
      <div className={styles.title}><h3 title={item.prompt}>{title(item)}</h3>
        {item.prompt && <button onClick={() => void copy(item.prompt)}><Copy size={15} />{'\u590d\u5236'}</button>}
      </div>
      {item.errorMessage && <p className={styles.failure}>{item.errorMessage}</p>}
      {!isCard(item) && <p className={styles.prompt} tabIndex={0}>{item.prompt || '\u65e0\u63d0\u793a\u8bcd'}</p>}
      <dl className={styles.params}>
        {!isCard(item) && <>
          <div><dt>{'\u6a21\u578b\u540d\u79f0'}</dt><dd>{modelName(item)}</dd></div>
          <div><dt>{'\u5206\u8fa8\u7387'}</dt><dd>{[quality, size].filter(Boolean).join(' \u00b7 ') || '\u2014'}</dd></div>
          <div><dt>{'\u753b\u9762\u6bd4\u4f8b'}</dt><dd>{ratio || '\u2014'}</dd></div>
        </>}
        <div><dt>{item.status === 'completed' ? '\u751f\u6210\u65f6\u95f4' : '\u63d0\u4ea4\u65f6\u95f4'}</dt><dd>{date(item)}</dd></div>
        {!isCard(item) && <div><dt>{item.balanceRefunded ? '\u5df2\u9000\u79ef\u5206' : '\u6d88\u8017\u79ef\u5206'}</dt><dd>{item.cost + ' \u79ef\u5206'}</dd></div>}
        {params.duration && <div><dt>{'\u89c6\u9891\u65f6\u957f'}</dt><dd>{params.duration}</dd></div>}
      </dl>
    </div>
    <footer className={styles.footer}>
      {!isCard(item) && <button className={styles.primary} onClick={remix}><Sparkles size={19} />{'\u518d\u6b21\u521b\u4f5c'}</button>}
      <div className={styles.buttons}>
        {playable(item) && <button onClick={() => void download(item)}><Download />{'\u4e0b\u8f7d\u4f5c\u54c1'}</button>}
        {link && <button onClick={() => void copy(new URL(item.resultUrl, location.origin).href)}><Link2 />{'\u590d\u5236\u94fe\u63a5'}</button>}
        {!isActive(item) && <button aria-expanded={more} onClick={() => setMore(!more)}><Ellipsis />{'\u66f4\u591a\u64cd\u4f5c'}</button>}
      </div>
      {more && <div className={styles.menu}>
        {params.permalink && <>
          <a href={params.permalink} target="_blank" rel="noopener noreferrer">{'\u6253\u5f00\u5206\u4eab\u9875'}</a>
          <button onClick={cleanVideo} disabled={busy}>{busy ? '\u5904\u7406\u4e2d\u2026' : '\u4e0b\u8f7d\u65e0\u6c34\u5370\u89c6\u9891'}</button>
        </>}
        <button onClick={() => { setMore(false); remove(); }}><Trash2 size={16} />{'\u5220\u9664\u4f5c\u54c1'}</button>
      </div>}
    </footer>
    <dialog ref={viewer} className={styles.full} onClose={() => setFullscreen(false)}>
      <button onClick={() => viewer.current?.close()} aria-label={'\u5173\u95ed\u5168\u5c4f'}><X /></button>
      {fullscreen && <Preview item={item} full />}
    </dialog>
  </aside>;
}
