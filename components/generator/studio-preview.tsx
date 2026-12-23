'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, ImagePlus,
  Loader2, Maximize, Minus, Plus, RotateCcw, Trash2, Video, X,
} from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import { formatBalance, formatDate } from '@/lib/utils';
import type { Generation } from '@/types';
import type { ResultGalleryProps } from './result-gallery';
import styles from './studio-preview.module.css';

type PreviewProps = Pick<ResultGalleryProps,
  'onRemoveGeneration' | 'onRemix' | 'onReuseGeneration' | 'busyGenerationId'
> & {
  items: Generation[];
  selected: Generation;
  onSelect: (item: Generation | null) => void;
  onCopy: (prompt: string) => Promise<boolean>;
  onDownload: (item: Generation) => Promise<void>;
};

async function copyValue(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast({ title: '\u5df2\u590d\u5236' });
  } catch {
    toast({ title: '\u8bf7\u624b\u52a8\u590d\u5236', variant: 'destructive' });
  }
}

function Canvas({ item }: { item: Pick<Generation, 'resultUrl' | 'prompt' | 'type'> }) {
  const [zoom, setZoom] = useState(1);
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const viewport = useRef<HTMLDivElement>(null);

  if (item.type.includes('video')) {
    return (
      <div className={styles.canvas}>
        <video
          className={styles.player}
          src={item.resultUrl}
          aria-label={item.prompt || '\u751f\u6210\u89c6\u9891'}
          controls
          autoPlay
          playsInline
          preload="auto"
        />
      </div>
    );
  }

  function resize(next: number) {
    const frame = viewport.current;
    if (!frame) return;
    const x = (frame.scrollLeft + frame.clientWidth / 2) / zoom;
    const y = (frame.scrollTop + frame.clientHeight / 2) / zoom;
    setZoom(next);
    requestAnimationFrame(() => {
      frame.scrollLeft = x * next - frame.clientWidth / 2;
      frame.scrollTop = y * next - frame.clientHeight / 2;
    });
  }

  return (
    <div className={styles.canvas}>
      <div ref={viewport} className={styles.viewport} tabIndex={0} aria-label={'\u56fe\u7247\u9884\u89c8\u533a'}>
        {state === 'failed' ? (
          <button className={styles.retry} onClick={() => setState('loading')}>
            <RotateCcw size={17} />{'\u91cd\u65b0\u52a0\u8f7d\u56fe\u7247'}
          </button>
        ) : (
          <img
            src={item.resultUrl}
            alt={item.prompt || '\u751f\u6210\u56fe\u7247'}
            className={styles.image}
            style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
            onLoad={() => setState('loaded')}
            onError={() => setState('failed')}
            onDoubleClick={() => resize(zoom === 1 ? 2 : 1)}
          />
        )}
      </div>
      {state === 'loading' && <Loader2 size={26} className="animate-spin text-sky-400" />}
      {state === 'loaded' && (
        <div className={styles.zoom}>
          <button aria-label={'\u7f29\u5c0f'} disabled={zoom <= 1} onClick={() => resize(zoom - .25)}><Minus /></button>
          <button title={'\u9002\u5e94\u7a97\u53e3'} onClick={() => resize(1)}>{Math.round(zoom * 100)}%</button>
          <button aria-label={'\u653e\u5927'} disabled={zoom >= 3} onClick={() => resize(zoom + .25)}><Plus /></button>
          <button aria-label={'\u9002\u5e94\u7a97\u53e3'} onClick={() => resize(1)}><Maximize /></button>
        </div>
      )}
    </div>
  );
}

export type PreviewMedia = { src: string; title: string } & (
  | { kind: 'image' }
  | { kind: 'video'; player: HTMLVideoElement }
);

export function MediaPreview({ media, onClose }: { media: PreviewMedia; onClose: () => void }) {
  const { src, title } = media;
  const previousFocus = useRef(document.activeElement);
  const video = useRef<HTMLVideoElement>(null);
  function close() {
    const player = video.current;
    if (media.kind === 'video' && player) {
      player.pause();
      if (media.player.isConnected && player.readyState >= 1) {
        media.player.currentTime = player.currentTime;
        media.player.muted = player.muted;
        media.player.volume = player.volume;
        media.player.playbackRate = player.playbackRate;
      }
    }
    onClose();
  }
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.backdrop} />
        <Dialog.Content
          className={styles.viewer + ' ' + styles.mediaOnly}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (previousFocus.current instanceof HTMLElement) previousFocus.current.focus({ preventScroll: true });
          }}
        >
          <header className={styles.header}>
            <Dialog.Title>{title}</Dialog.Title>
            <a href={src} download target="_blank" rel="noreferrer"
              title={media.kind === 'video' ? '\u4e0b\u8f7d\u89c6\u9891' : '\u4e0b\u8f7d\u539f\u56fe'}>
              <Download />
            </a>
            <Dialog.Close aria-label={'\u5173\u95ed\u9884\u89c8'}><X /></Dialog.Close>
          </header>
          {media.kind === 'video' ? (
            <video
              ref={video}
              className={styles.player}
              src={src}
              aria-label={title}
              controls
              playsInline
              preload="auto"
              onLoadedMetadata={({ currentTarget }) => {
                const inline = media.player;
                currentTarget.currentTime = inline.ended ? 0 : inline.currentTime;
                currentTarget.volume = inline.volume;
                currentTarget.muted = inline.muted;
                currentTarget.playbackRate = inline.playbackRate;
                void currentTarget.play().catch(() => {});
              }}
            />
          ) : (
            <Canvas key={src} item={{ resultUrl: src, prompt: title, type: 'gemini-image' }} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function StudioPreview({
  items, selected, onSelect, onCopy, onDownload, onRemix, onReuseGeneration,
  onRemoveGeneration, busyGenerationId,
}: PreviewProps) {
  const [copied, setCopied] = useState<string>();
  const [downloading, setDownloading] = useState<string>();
  const previousFocus = useRef(document.activeElement);
  const remixing = useRef(false);
  const index = items.findIndex((item) => item.id === selected.id);
  const item = items[index] ?? selected;
  const { params } = item;
  const info = [
    ['\u6a21\u578b', params.model],
    ['\u6bd4\u4f8b', params.aspectRatio],
    ['\u5206\u8fa8\u7387', params.imageSize || params.size],
    ['\u753b\u8d28', params.quality],
    ['\u65f6\u957f', params.duration ? `${params.duration}s` : undefined],
    ['\u6d88\u8017\u79ef\u5206', formatBalance(item.cost)],
  ].filter(([, value]) => value);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(undefined), 1600);
    return () => clearTimeout(timeout);
  }, [copied]);

  function move(delta: number) {
    if (index >= 0 && items[index + delta]) onSelect(items[index + delta]);
  }

  function reuse(target: 'image' | 'video') {
    onSelect(null);
    onReuseGeneration?.(item, target);
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onSelect(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.backdrop} />
        <Dialog.Content
          className={styles.viewer}
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (remixing.current) return;
            const previous = previousFocus.current;
            if (previous instanceof HTMLElement && previous.isConnected && !document.querySelector('textarea:focus')) {
              previous.focus({ preventScroll: true });
            }
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              move(event.key === 'ArrowLeft' ? -1 : 1);
            }
          }}
        >
          <header className={styles.header}>
            <Dialog.Title>{'\u4f5c\u54c1\u8be6\u60c5'}</Dialog.Title>
            {index >= 0 && items.length > 1 && (
              <div className={styles.nav}>
                <button title={'\u4e0a\u4e00\u5f20'} disabled={index === 0} onClick={() => move(-1)}><ChevronLeft /></button>
                <span aria-live="polite">{index + 1} / {items.length}</span>
                <button title={'\u4e0b\u4e00\u5f20'} disabled={index === items.length - 1} onClick={() => move(1)}><ChevronRight /></button>
              </div>
            )}
            <Dialog.Close aria-label={'\u5173\u95ed\u9884\u89c8'}><X /></Dialog.Close>
          </header>
          <Canvas key={item.id} item={item} />
          <aside className={styles.panel}>
            <div className={styles.promptPanel} key={item.id}>
              <div className={styles.heading}>
                <h3>{'\u63d0\u793a\u8bcd'}</h3>
                {item.prompt && (
                  <button onClick={async () => { if (await onCopy(item.prompt)) setCopied(item.id); }}>
                    {copied === item.id ? <><Check />{'\u5df2\u590d\u5236'}</> : <><Copy />{'\u590d\u5236'}</>}
                  </button>
                )}
              </div>
              <p className={styles.prompt}>{item.prompt || '\u65e0\u63d0\u793a\u8bcd'}</p>
            </div>
            <div className={styles.metadata} key={item.id + '-metadata'}>
              <h3>{'\u751f\u6210\u4fe1\u606f'}</h3>
              <dl>
                {info.map(([label, value]) => (
                  <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                ))}
                <div><dt>{'\u751f\u6210\u65f6\u95f4'}</dt><dd>{formatDate(item.createdAt)}</dd></div>
              </dl>
              <details className={styles.more}>
                <summary>{'\u66f4\u591a\u4fe1\u606f'}</summary>
                {[
                  ['\u6539\u5199\u63d0\u793a\u8bcd', params.revised_prompt],
                  ['\u8be6\u60c5\u94fe\u63a5', params.permalink],
                  ['\u8d44\u6e90\u5730\u5740', item.resultUrl],
                ].map(([label, value]) => value && (
                  <div key={label}>
                    <div className={styles.heading}>
                      <span>{label}</span>
                      <button onClick={() => copyValue(value)}><Copy />{'\u590d\u5236'}</button>
                    </div>
                    {value === params.permalink && /^https?:\/\//i.test(value)
                      ? <a href={value} target="_blank" rel="noopener noreferrer">{value}</a>
                      : <p>{value}</p>}
                  </div>
                ))}
              </details>
            </div>
            <div className={styles.controls}>
              <div className={styles.row}>
                <a href={item.resultUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />{item.type.includes('video') ? '\u67e5\u770b\u539f\u89c6\u9891' : '\u67e5\u770b\u539f\u56fe'}
                </a>
                {onRemoveGeneration && (
                  <button className={styles.remove} disabled={!!busyGenerationId} onClick={() => onRemoveGeneration(item)}>
                    <Trash2 />{'\u5220\u9664'}
                  </button>
                )}
              </div>
              {onReuseGeneration && (
                <div className={styles.row}>
                  <button onClick={() => reuse('image')}><ImagePlus />{'\u4f5c\u4e3a\u53c2\u8003\u56fe'}</button>
                  <button onClick={() => reuse('video')}><Video />{'\u751f\u6210\u89c6\u9891'}</button>
                </div>
              )}
              <div className={styles.row}>
                <button
                  disabled={!!downloading}
                  onClick={async () => {
                    setDownloading(item.id);
                    try { await onDownload(item); } finally { setDownloading(undefined); }
                  }}
                >
                  {downloading === item.id ? <Loader2 className="animate-spin" /> : <Download />}
                  {item.type.includes('video') ? '\u4e0b\u8f7d\u89c6\u9891' : '\u4e0b\u8f7d\u56fe\u7247'}
                </button>
                {onRemix && <button
                  className={styles.primary}
                  title={'\u5c06\u63d0\u793a\u8bcd\u548c\u53c2\u6570\u586b\u56de\u521b\u4f5c\u6846'}
                  onClick={() => {
                    onSelect(null);
                    remixing.current = true;
                    requestAnimationFrame(() => onRemix?.(item));
                  }}
                >
                  <RotateCcw />{'\u518d\u6b21\u751f\u6210'}
                </button>}
              </div>
            </div>
          </aside>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
