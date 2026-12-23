/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Copy, Download, ExternalLink, ImageOff, LoaderCircle, Play, X } from 'lucide-react';
import { downloadAsset } from '@/lib/download';
import { toast } from '@/components/ui/toaster';
import { beijingDate, duration, modelName, needsRefundAttention, parameters, STATUS_OPTIONS, type GenerationRecord } from './records';
import s from './records.module.css';

export async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast({ title: '\u5df2\u590d\u5236' });
  } catch {
    toast({ title: '\u590d\u5236\u5931\u8d25\uff0c\u8bf7\u624b\u52a8\u590d\u5236', variant: 'destructive' });
  }
}

export function Elapsed({ item }: { item: GenerationRecord }) {
  const live = item.status === 'pending' || item.status === 'processing';
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);
  return <>{duration(item, now)}</>;
}

export function Status({ item }: { item: GenerationRecord }) {
  const label = STATUS_OPTIONS.find(option => option.value === item.status)?.label || item.status;
  return <span className={s.badge} data-status={needsRefundAttention(item) ? 'review' : item.status}
    title={needsRefundAttention(item) ? '\u751f\u6210\u5931\u8d25\uff0c\u79ef\u5206\u5df2\u9884\u6263\u4e14\u672a\u9000\u8fd8' : label}>
    {needsRefundAttention(item) ? '\u672a\u9000\u6b3e' : label}
  </span>;
}

function Clip({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      video.src = src;
      observer.disconnect();
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);
  return <><video muted playsInline preload="metadata" ref={ref} /><i><Play size={13} fill="currentColor" /></i></>;
}

function Preview({ item, small }: { item: GenerationRecord; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (item.status === 'failed') return <AlertTriangle color="#ff8888" size={20} />;
  if (item.status === 'pending' || item.status === 'processing') return <LoaderCircle className="animate-spin" size={19} />;
  if (broken || !item.resultUrl) return <ImageOff size={18} />;
  if (item.type.endsWith('-video')) return small ? <Clip src={item.resultUrl} /> :
    <video controls playsInline src={item.resultUrl} onError={() => setBroken(true)} />;
  return <img alt="" loading="lazy" src={item.resultUrl} onError={() => setBroken(true)} />;
}

export function Thumbnail({ item, open }: { item: GenerationRecord; open: () => void }) {
  return <button className={s.thumb} aria-label={'\u67e5\u770b\u4f5c\u54c1 ' + item.id} onClick={open}>
    <Preview key={item.resultUrl} item={item} small />
  </button>;
}

export function Detail({ item, close }: { item: GenerationRecord; close: () => void }) {
  async function download() {
    try {
      await downloadAsset(item.resultUrl, 'miaotu-' + item.id + (item.type.endsWith('-video') ? '.mp4' : '.png'));
    } catch {
      toast({ title: '\u4e0b\u8f7d\u5931\u8d25\uff0c\u8bf7\u6253\u5f00\u539f\u6587\u4ef6\u91cd\u8bd5', variant: 'destructive' });
    }
  }
  return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className={s.shade} />
      <Dialog.Content className={s.panel} aria-describedby={undefined}>
        <header><Dialog.Title>{'\u4efb\u52a1\u8be6\u60c5'}</Dialog.Title><Status item={item} />
          <Dialog.Close aria-label={'\u5173\u95ed\u8be6\u60c5'}><X /></Dialog.Close>
        </header>
        <div className={s.body}>
          {item.resultUrl && item.status === 'completed' && <>
            <div className={s.preview}><Preview item={item} /></div>
            <div className={s.links}>
              <a href={item.resultUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />{'\u67e5\u770b\u539f\u6587\u4ef6'}</a>
              <button onClick={download}><Download size={16} />{'\u4e0b\u8f7d'}</button>
            </div>
          </>}
          {item.status === 'failed' && <section className={s.error}>
            <h3>{'\u751f\u6210\u5931\u8d25'}{item.errorMessage && <button title={'\u590d\u5236\u9519\u8bef'} onClick={() => copy(item.errorMessage!)}><Copy size={16} /></button>}</h3>
            <p>{item.errorMessage || '\u672a\u8bb0\u5f55\u9519\u8bef\u4fe1\u606f'}</p>
            {needsRefundAttention(item) && <b>{'\u79ef\u5206\u672a\u9000\u8fd8\uff0c\u8bf7\u4eba\u5de5\u6838\u5bf9'}</b>}
          </section>}
          <dl>
            <dt>{'\u4efb\u52a1 ID'}</dt><dd>{item.id} <button title={'\u590d\u5236\u4efb\u52a1 ID'} onClick={() => copy(item.id)}><Copy size={14} /></button></dd>
            <dt>{'\u7528\u6237'}</dt><dd>{item.userName} {item.userEmail}<br />{item.userId}</dd>
            <dt>{'\u6a21\u578b\u4e0e\u6e20\u9053'}</dt><dd>{modelName(item)}{' \u00b7 '}{item.channelName || item.channelId || '--'}</dd>
            <dt>{'\u751f\u6210\u53c2\u6570'}</dt><dd>{parameters(item) || '--'}</dd>
            <dt>{'\u63d0\u4ea4\u65f6\u95f4'}</dt><dd>{beijingDate(item.createdAt)}</dd>
            <dt>{'\u751f\u6210\u8017\u65f6'}</dt><dd><Elapsed item={item} /></dd>
            <dt>{'\u4efb\u52a1\u79ef\u5206'}</dt><dd>{item.cost}{item.balancePrecharged && ' \u00b7 \u5df2\u9884\u6263'}{item.balanceRefunded && ' \u00b7 \u5df2\u9000\u6b3e'}</dd>
          </dl>
          <section><h3>{'\u63d0\u793a\u8bcd'}{item.prompt && <button title={'\u590d\u5236\u63d0\u793a\u8bcd'} onClick={() => copy(item.prompt)}><Copy size={16} /></button>}</h3>
            <p>{item.prompt || '--'}</p>
          </section>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
