'use client';

/* eslint-disable @next/next/no-img-element */
import { useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  AlertCircle, Copy, Download, Grid2X2, Grid3X3, ImagePlus, Images, ListFilter,
  Loader2, Maximize2, RotateCcw, Search, Trash2, X,
} from 'lucide-react';
import { downloadAsset } from '@/lib/download';
import { getGenerationErrorCopy } from '@/lib/polling-utils';
import { sortGenerationsByCreatedAt } from '@/lib/generation-client';
import { toast } from '@/components/ui/toaster';
import type { Generation } from '@/types';
import type { ResultGalleryProps, Task } from './result-gallery';
import { CustomSelect } from '@/components/ui/select-custom';
import shell from '@/components/layout/studio-shell.module.css';
import { StudioPreview } from './studio-preview';
import styles from './studio-gallery.module.css';

type GalleryProps = ResultGalleryProps & {
  active: Task[];
  failed: Task[];
  selected: Generation | null;
  onSelect: (generation: Generation | null) => void;
  onInspect: (task: Task) => void;
};

function Artwork({ generation, onSelect }: Pick<GalleryProps, 'onSelect'> & { generation: Generation }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <button
        className={styles.unavailable}
        onClick={() => setFailed(false)}
      >
        <Images size={26} strokeWidth={1.5} />
        <span>{'\u56fe\u7247\u52a0\u8f7d\u5931\u8d25'}</span>
        <span><RotateCcw size={14} />{'\u91cd\u65b0\u52a0\u8f7d'}</span>
      </button>
    );
  }

  return (
    <button className={styles.picture} onClick={() => onSelect(generation)} aria-label={'\u9884\u89c8\u4f5c\u54c1'}>
      <img
        src={generation.resultUrl}
        alt={generation.prompt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </button>
  );
}

async function copyPrompt(prompt: string) {
  try {
    await navigator.clipboard.writeText(prompt);
    toast({ title: '\u5df2\u590d\u5236\u63d0\u793a\u8bcd' });
    return true;
  } catch {
    toast({ title: '\u590d\u5236\u5931\u8d25\uff0c\u8bf7\u5728\u4f5c\u54c1\u8be6\u60c5\u4e2d\u624b\u52a8\u590d\u5236', variant: 'destructive' });
    return false;
  }
}

function Progress({ progress }: { progress?: number }) {
  if (!progress || progress < 0 || progress > 100) return <Loader2 size={32} className="animate-spin text-sky-400" />;
  return (
    <span className={styles.progress}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="19" stroke="#263545" />
        <circle cx="22" cy="22" r="19" pathLength="100" stroke="currentColor" strokeDasharray={progress + ' 100'} />
      </svg>
      {Math.round(progress)}%
    </span>
  );
}

async function download(generation: Generation) {
  try {
    await downloadAsset(generation.resultUrl, 'miaotu-' + generation.id + '.png');
  } catch {
    toast({ title: '\u4e0b\u8f7d\u5931\u8d25\uff0c\u8bf7\u6253\u5f00\u539f\u56fe\u4fdd\u5b58', variant: 'destructive' });
  }
}

function TaskCard({
  task, onInspect, onRemoveTask,
}: Pick<GalleryProps, 'onInspect' | 'onRemoveTask'> & { task: Task }) {
  const failedTask = task.status === 'failed' || task.status === 'cancelled';
  return (
    <article className={styles.task}>
      {failedTask ? (
        <button onClick={() => onInspect(task)}>
          <AlertCircle className="text-orange-300" />
          <strong>{task.status === 'cancelled' ? '\u5df2\u53d6\u6d88' : '\u751f\u6210\u5931\u8d25'}</strong>
          <span>{getGenerationErrorCopy(task.errorMessage).reason}</span>
        </button>
      ) : (
        <>
          <Progress progress={task.progress} />
          <strong>{task.status === 'pending' ? '\u6392\u961f\u4e2d' : '\u751f\u6210\u4e2d'}</strong>
          <span>{task.prompt}</span>
        </>
      )}
      <button className={styles.remove} title={failedTask ? '\u79fb\u9664\u8bb0\u5f55' : '\u53d6\u6d88\u4efb\u52a1'} onClick={() => onRemoveTask?.(task.id)}><X size={16} /></button>
    </article>
  );
}

export function StudioGallery({
  generations, active, failed, selected, onSelect, onInspect, onRemoveTask, onRemoveGeneration,
  onClearFailedTasks, clearingFailedTasks, onReuseGeneration, onRemix, feedState, busyGenerationId,
}: GalleryProps) {
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [width, setWidth] = useState(240);
  const search = query.trim().toLowerCase();
  const matches = (item: Task | Generation) => item.prompt.toLowerCase().includes(search);
  const pending = active.filter(matches);
  const errors = failed.filter(matches);
  const matching = generations.filter(matches);
  const completed = matching.filter((item) => {
    if (filter === 'all' || filter === 'failed') return true;
    const [w, h] = (item.params.aspectRatio || '').split(':').map(Number);
    if (!w || !h) return false;
    return filter === 'wide' ? w > h : filter === 'tall' ? w < h : filter === 'square' && w === h;
  });
  const total = pending.length + matching.length + errors.length;
  const tabs = [
    { id: 'all', label: '\u5168\u90e8\u4f5c\u54c1', count: total },
    { id: 'active', label: '\u751f\u6210\u4e2d', count: pending.length },
    { id: 'done', label: '\u5df2\u5b8c\u6210', count: matching.length },
  ];
  const filtered = filter === 'failed' ? errors : filter === 'all' ? [...pending, ...errors, ...completed] : completed;
  const visibleItems = sortGenerationsByCreatedAt<Task | Generation>(
    tab === 'done' ? completed : tab === 'active' ? pending : filtered
  );
  const visibleImages = visibleItems.filter((item): item is Generation => 'resultUrl' in item);

  return (
    <>
      <div className={styles.toolbar}>
        <h1>{'\u56fe\u7247\u521b\u4f5c'}</h1>
        <div className={styles.tabs} title={'\u7edf\u8ba1\u5f53\u524d\u5df2\u52a0\u8f7d\u7684\u56fe\u7247\u8bb0\u5f55'}>
          {tabs.map(({ id, label, count }) => (
            <button key={id} aria-pressed={tab === id} onClick={() => {
                setTab(id);
                if (id === 'active' || filter === 'failed') setFilter('all');
              }}>
              {label}<span>{count}</span>
            </button>
          ))}
          {failed.length > 0 && (
            <button
              className={styles.clearFailed}
              type="button"
              disabled={clearingFailedTasks}
              onClick={onClearFailedTasks}
              title={'\u6e05\u9664\u5168\u90e8\u5931\u8d25\u8bb0\u5f55'}
            >
              <Trash2 size={14} />
              {'\u6e05\u9664\u5931\u8d25'}
              <span>{failed.length}</span>
            </button>
          )}
        </div>
        <div className={styles.tools}>
          <label className={styles.search}>
            <Search size={17} />
            <input type="search" placeholder={'\u641c\u7d22\u63d0\u793a\u8bcd'} aria-label={'\u641c\u7d22\u63d0\u793a\u8bcd'} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className={styles.filter} data-active={filter !== 'all'}>
            <ListFilter size={18} />
            <CustomSelect
              ariaLabel={'\u7b5b\u9009'}
              contentClassName={shell.selectMenu}
              value={filter}
              onValueChange={(next) => { setFilter(next); setTab('all'); }}
              options={[
                { value: 'all', label: '\u7b5b\u9009' },
                { value: 'wide', label: '\u6a2a\u56fe' },
                { value: 'tall', label: '\u7ad6\u56fe' },
                { value: 'square', label: '\u65b9\u56fe' },
                { value: 'failed', label: '\u5931\u8d25' },
              ]}
            />
          </div>
          <label className={styles.scale}>
            <Grid3X3 size={16} />
            <input type="range" aria-label={'\u4f5c\u54c1\u5c3a\u5bf8'} min="150" max="400" step="10" value={width} onChange={(e) => setWidth(Number(e.target.value))} />
            <Grid2X2 size={19} />
          </label>
        </div>
      </div>
      <div className={styles.scroll} key={tab + filter + query}>
        {feedState === 'error' && <p role="alert">{'\u8fd1\u671f\u4f5c\u54c1\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u5237\u65b0\u91cd\u8bd5'}</p>}
        {visibleItems.length === 0 ? (
          <div className={styles.empty}>
            {feedState === 'loading' ? <Loader2 className="animate-spin" /> : (
              <>
                <Images size={40} strokeWidth={1.35} />
                <strong>{search || filter !== 'all' ? '\u6ca1\u6709\u5339\u914d\u7684\u4f5c\u54c1' : tab === 'active' ? '\u6682\u65e0\u751f\u6210\u4e2d\u7684\u4efb\u52a1' : '\u8fd8\u6ca1\u6709\u4f5c\u54c1'}</strong>
                {search || filter !== 'all' ? (
                  <button onClick={() => { setQuery(''); setFilter('all'); setTab('all'); }}>{'\u6e05\u9664\u7b5b\u9009'}</button>
                ) : <p>{'\u5728\u4e0b\u65b9\u8f93\u5165\u63d0\u793a\u8bcd\uff0c\u5f00\u59cb\u521b\u4f5c'}</p>}
              </>
            )}
          </div>
        ) : (
          <div className={styles.wall} style={{ '--tile': width + 'px' } as CSSProperties}>
            {visibleItems.map((item) => 'resultUrl' in item ? (
              <article className={styles.card} key={item.id}>
                <Artwork generation={item} onSelect={onSelect} />
                <div className={styles.overlay}>
                  <div className={styles.quick}>
                    <button title={'\u653e\u5927'} onClick={() => onSelect(item)}><Maximize2 /></button>
                    <button title={'\u4e0b\u8f7d'} onClick={() => download(item)}><Download /></button>
                    <button
                      title={'\u5220\u9664'}
                      disabled={busyGenerationId === item.id}
                      onClick={() => onRemoveGeneration?.(item)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <p>{item.prompt}</p>
                  <div className={styles.actions}>
                    <button title={'\u518d\u6b21\u751f\u6210\uff0c\u5148\u586b\u56de\u63d0\u793a\u8bcd\u548c\u53c2\u6570'} onClick={() => onRemix?.(item)}>
                      <RotateCcw /><span>{'\u518d\u6b21\u751f\u6210'}</span>
                    </button>
                    <button title={'\u4f5c\u4e3a\u53c2\u8003\u56fe'} onClick={() => onReuseGeneration?.(item, 'image')}>
                      <ImagePlus /><span>{'\u53c2\u8003\u56fe'}</span>
                    </button>
                    <button title={'\u590d\u5236\u63d0\u793a\u8bcd'} disabled={!item.prompt.trim()} onClick={() => copyPrompt(item.prompt)}>
                      <Copy />
                    </button>
                  </div>
                </div>
              </article>
            ) : (
              <TaskCard key={item.id} task={item} onInspect={onInspect} onRemoveTask={onRemoveTask} />
            ))}
          </div>
        )}
        <div className={styles.footer}>
          <Link href="/history">{'\u67e5\u770b\u5168\u90e8\u5386\u53f2\u8bb0\u5f55'}</Link>
        </div>
      </div>
      {selected && (
        <StudioPreview
          items={visibleImages}
          selected={selected}
          onSelect={onSelect}
          onCopy={copyPrompt}
          onDownload={download}
          onRemoveGeneration={onRemoveGeneration}
          busyGenerationId={busyGenerationId}
          onRemix={onRemix}
          onReuseGeneration={onReuseGeneration}
        />
      )}
    </>
  );
}
