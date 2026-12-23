'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle, Download, Film, Grid2X2, Grid3X3, LayoutGrid,
  List, Loader2, Maximize2, Play, RefreshCw, Trash2, X,
} from 'lucide-react';
import { downloadAsset } from '@/lib/download';
import { sortGenerationsByCreatedAt } from '@/lib/generation-client';
import { formatDate } from '@/lib/utils';
import { toast } from '@/components/ui/toaster';
import type { Generation } from '@/types';
import type { ResultGalleryProps, Task } from './result-gallery';
import gallery from './studio-gallery.module.css';
import styles from './video-wall.module.css';

export interface VideoControls {
  refresh: () => Promise<void>;
  notices: ReactNode;
}

type WallProps = ResultGalleryProps & VideoControls & {
  active: Task[];
  failed: Task[];
  onSelect: (item: Generation) => void;
  onInspect: (item: Task) => void;
};

const tabs = ['\u5168\u90e8', '\u751f\u6210\u4e2d', '\u5df2\u5b8c\u6210'];
const scales = [
  { label: '\u5c0f', icon: Grid3X3 },
  { label: '\u4e2d', icon: Grid2X2 },
  { label: '\u5927', icon: Maximize2 },
];

function timeLabel(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  return [Math.floor(total / 60), total % 60].map(n => String(n).padStart(2, '0')).join(':');
}

async function download(item: Generation) {
  try {
    await downloadAsset(item.resultUrl, 'miaotu-' + item.id + '.mp4');
  } catch {
    toast({ title: '\u4e0b\u8f7d\u5931\u8d25\uff0c\u8bf7\u6253\u5f00\u539f\u89c6\u9891\u53e6\u5b58', variant: 'destructive' });
  }
}

function Clip({ item, open, remove, busy }: {
  item: Generation;
  open: () => void;
  remove: () => void;
  busy: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(timeLabel(parseFloat(item.params.duration || '')));
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
      else player.pause();
    }, { rootMargin: '150px' });
    observer.observe(player);
    return () => observer.disconnect();
  }, []);

  return (
    <article className={styles.card}>
      <button
        className={styles.cover}
        aria-label={'\u64ad\u653e\u89c6\u9891 ' + item.prompt}
        onClick={() => {
          video.current?.pause();
          open();
        }}
        onMouseEnter={() => {
          if (window.matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
            void video.current?.play().catch(() => {});
          }
        }}
        onMouseLeave={() => video.current?.pause()}
      >
        <video ref={video} src={visible ? item.resultUrl : undefined} preload="metadata" playsInline muted loop
          onLoadedMetadata={e => setTime(timeLabel(e.currentTarget.duration))}
          onError={() => setFailed(true)} />
        <span className={styles.play}>{failed ? <AlertCircle /> : <Play fill="currentColor" />}</span>
        {time && <span className={styles.time}>{time}</span>}
      </button>
      <div className={styles.caption}>
        <button onClick={open} title={item.prompt}>
          <strong>{item.prompt || '\u89c6\u9891\u4f5c\u54c1'}</strong>
          <span>{item.params.model || item.params.modelId || '\u89c6\u9891'}<time>{formatDate(item.createdAt)}</time></span>
        </button>
        <button title={'\u4e0b\u8f7d\u89c6\u9891'} onClick={() => void download(item)}><Download size={20} /></button>
      </div>
      <button className={styles.remove} title={'\u5220\u9664\u89c6\u9891'} disabled={busy} onClick={remove}><Trash2 size={17} /></button>
    </article>
  );
}

export function VideoWall({
  active, failed, generations, onRemoveTask, onRemoveGeneration, onClearFailedTasks,
  clearingFailedTasks, busyGenerationId, refresh, notices, feedState, onSelect, onInspect,
}: WallProps) {
  const [tab, setTab] = useState(0);
  const [scale, setScale] = useState(1);
  const [list, setList] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const jobs = tab === 2 ? [] : tab === 1 ? active : [...active, ...failed];
  const clips = tab === 1 ? [] : sortGenerationsByCreatedAt(generations);

  return (
    <>
      <header className={gallery.toolbar + ' ' + styles.bar}>
        <h1>{'\u89c6\u9891\u521b\u4f5c'}</h1>
        <div className={gallery.tabs}>
          {tabs.map((label, index) => (
            <button key={label} aria-pressed={tab === index} onClick={() => setTab(index)}>{label}</button>
          ))}
          {!!failed.length && <button className={gallery.clearFailed} disabled={clearingFailedTasks}
            onClick={onClearFailedTasks}>{'\u6e05\u9664\u5931\u8d25'}</button>}
        </div>
        <div className={styles.actions}>
          <button title={'\u5237\u65b0'} disabled={refreshing} onClick={async () => {
            setRefreshing(true);
            try { await refresh(); } finally { setRefreshing(false); }
          }}><RefreshCw className={refreshing ? 'animate-spin' : ''} /><span>{'\u5237\u65b0'}</span></button>
          <div className={styles.scales}>
            {scales.map(({ label, icon: Icon }, i) => (
              <button key={label} aria-pressed={!list && scale === i} onClick={() => { setList(false); setScale(i); }}>
                <Icon />{label}
              </button>
            ))}
          </div>
          <button title={'\u7f51\u683c\u89c6\u56fe'} aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid /></button>
          <button title={'\u5217\u8868\u89c6\u56fe'} aria-pressed={list} onClick={() => setList(true)}><List /></button>
        </div>
      </header>
      <div className={styles.scroll} key={tab}>
        {notices}
        {feedState === 'error' && <p role="alert">{'\u4f5c\u54c1\u5217\u8868\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u5237\u65b0\u91cd\u8bd5'}</p>}
        {!jobs.length && !clips.length && feedState !== 'error' && (
          <div className={styles.empty}>
            {feedState === 'loading' ? <Loader2 className="animate-spin" /> : <>
              <Film size={44} strokeWidth={1.3} />
              <strong>{['\u8fd8\u6ca1\u6709\u89c6\u9891\u4f5c\u54c1', '\u6682\u65e0\u751f\u6210\u4e2d\u7684\u4efb\u52a1', '\u6682\u65e0\u5df2\u5b8c\u6210\u7684\u89c6\u9891'][tab]}</strong>
              {tab === 0 && <p>{'\u5728\u4e0b\u65b9\u6dfb\u52a0\u7d20\u6750\u6216\u63cf\u8ff0\u753b\u9762\uff0c\u5f00\u59cb\u521b\u4f5c'}</p>}
            </>}
          </div>
        )}
        <div className={styles.grid} data-size={scale} data-list={list}>
          {jobs.map(job => {
            const error = job.status === 'failed' || job.status === 'cancelled';
            return (
              <article key={job.id} className={styles.job}>
                {error ? <button onClick={() => onInspect(job)}>
                  <AlertCircle color="#ff966a" />
                  {job.status === 'failed' ? '\u751f\u6210\u5931\u8d25 \u00b7 \u67e5\u770b\u8be6\u60c5' : '\u4efb\u52a1\u5df2\u53d6\u6d88'}
                </button> : <>
                  <Loader2 className="animate-spin" />
                  {job.status === 'pending' ? '\u6392\u961f\u4e2d' : '\u751f\u6210\u4e2d'} {job.progress ? Math.round(job.progress) + '%' : ''}
                  <progress value={job.progress || undefined} max={100} />
                </>}
                <span>{job.prompt}</span>
                <button className={styles.remove} title={'\u79fb\u9664\u4efb\u52a1'} onClick={() => onRemoveTask?.(job.id)}><X size={17} /></button>
              </article>
            );
          })}
          {clips.map(item => <Clip key={item.id} item={item} open={() => onSelect(item)}
            busy={busyGenerationId === item.id} remove={() => onRemoveGeneration?.(item)} />)}
        </div>
        <Link href="/history">{'\u67e5\u770b\u5168\u90e8\u5386\u53f2\u8bb0\u5f55'}</Link>
      </div>
    </>
  );
}
