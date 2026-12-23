'use client';
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { CustomSelect } from '@/components/ui/select-custom';
import shell from '@/components/layout/studio-shell.module.css';
import styles from './video-studio.module.css';
import type { SafeVideoModel } from '@/types';
import { videoReferenceLimit, videoReferenceMime, videoReferenceSeconds, referenceKind, referenceSizeBytes, referenceSizeMiB, type VideoCapabilities, type VideoReferenceKind } from '@/lib/vivid-video-capabilities';
import { formatVividVideoError } from '@/lib/vivid-video-errors';
import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';
import { videoQuote } from '@/lib/video-quality-pricing';
import { labelReferences, promptMentions, remapReferences, vividPromptLengthIssue, vividReferenceIssue } from '@/lib/vivid-video-mentions';

import { VividAssets } from './vivid-assets';
import { prepareReferences, uploadReference, type Asset, type Ticket, type Transfer } from '@/lib/vivid-reference-uploads';
const kinds: VideoReferenceKind[] = ['image', 'video', 'audio'];
const labels = { image: '\u56fe\u7247', video: '\u89c6\u9891', audio: '\u97f3\u9891' };
const control = 'rounded-lg border border-border/70 bg-background px-3 py-2 text-sm';

function assetIssue(assets: Asset[], spec: VideoCapabilities) {
  for (const kind of kinds) {
    let count = 0, total = 0;
    for (const asset of assets.filter(item => item.kind === kind)) {
      if (++count > videoReferenceLimit(spec, kind)) return asset.file.name + '\uff1a\u8d85\u8fc7\u5f53\u524d\u6a21\u578b\u7684' + labels[kind] + '\u6570\u91cf\u4e0a\u9650';
      if (kind !== 'image' && asset.seconds === undefined) return asset.file.name + '\uff1a\u6b63\u5728\u8bfb\u53d6\u65f6\u957f';
      if (kind !== 'image' && !asset.seconds) return asset.file.name + '\uff1a\u65e0\u6cd5\u8bfb\u53d6\u7d20\u6750\u65f6\u957f';
      total += asset.seconds || 0;
      const limit = videoReferenceSeconds(spec, kind);
      if (limit && total > limit) return asset.file.name + '\uff1a' + labels[kind] + '\u7d2f\u8ba1\u65f6\u957f\u8d85\u51fa ' + (total - limit).toFixed(2) + ' \u79d2';
    }
  }
  return '';
}

export function VividVideoForm({ externalReference, clearReference, model, modelPicker, prompt, setPrompt, onSubmitted, studio = false, onAssetCount, remixParams }: {
  externalReference?: import('@/lib/generation-client').ReusableImageReference | null;
  clearReference?: () => void;
  remixParams?: import('@/types').GenerationParams;
  studio?: boolean;
  onAssetCount?: (count: number) => void;
  model?: SafeVideoModel; modelPicker: ReactNode; prompt: string; setPrompt: (value: string) => void;
  onSubmitted: (id: string, prompt: string, model: SafeVideoModel) => void;
}) {
  const { checkBalance, openRecharge } = useRecharge();
  const [catalog, setCatalog] = useState<{id: string; spec: VideoCapabilities}>();
  const [assets, setAssets] = useState<Asset[]>([]);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    onAssetCount?.(assets.length);
    return () => onAssetCount?.(0);
  }, [assets.length, onAssetCount]);
  const [quality, setQuality] = useState('');
  const [duration, setDuration] = useState('');
  const [ratio, setRatio] = useState('landscape');
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [stage, setStage] = useState('');
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [transfers, setTransfers] = useState<Record<string, Transfer>>({});
  const tickets = useRef(new Map<string, Ticket>());
  const upload = useRef<AbortController | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [mention, setMention] = useState<{ start: number; end: number; query: string }>();
  const [activeOption, setActiveOption] = useState(0);

  const spec = catalog?.id === model?.id ? catalog?.spec : undefined;
  const modelId = model?.id;
  useEffect(() => {
    tickets.current.clear();
    setTransfers({});
    return () => upload.current?.abort();
  }, [modelId]);
  const defaultDuration = model?.defaultDuration;
  const defaultRatio = model?.defaultAspectRatio;
  useEffect(() => {
    if (!modelId) return;
    const abort = new AbortController();
    setCatalog(undefined);
    setCatalogError('');
    setError('');
    fetch('/api/generate/vivid-video/references?modelId=' + encodeURIComponent(modelId), { signal: abort.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(formatVividVideoError(data.error));
        if (abort.signal.aborted) return;
        setCatalog({ id: modelId, spec: data });
        setQuality(previous => {
          const preferred = remixParams?.quality || previous;
          return data.qualities.includes(preferred) ? preferred : data.qualities[0] || '';
        });
        setDuration(remixParams?.duration || defaultDuration || 'default');
        setRatio(remixParams?.aspectRatio || defaultRatio || 'landscape');
      }).catch(e => { if (!abort.signal.aborted) setCatalogError(e.message || '\u6a21\u578b\u52a0\u8f7d\u5931\u8d25'); });
    return () => abort.abort();
  }, [modelId, defaultDuration, defaultRatio, reload, remixParams]);
  useEffect(() => {
    const registry = urls.current;
    return () => registry.forEach(url => URL.revokeObjectURL(url));
  }, []);
  useEffect(() => {
    if (spec && kinds.some(kind => assets.filter(asset => asset.kind === kind).length > videoReferenceLimit(spec, kind))) {
      setExpanded(true);
    }
  }, [spec, assets]);
  const [imageError, setImageError] = useState('');
  const [imageRetry, setImageRetry] = useState(0);
  const source = externalReference?.sourceUrl;
  const imported = assets.find(asset => asset.sourceUrl);
  const waitingForImage = Boolean(source && imported?.sourceUrl !== source);
  const imageLimit = spec?.refImages;
  const full = imageLimit !== undefined && assets.filter(a => a.kind === 'image' && !a.sourceUrl).length >= imageLimit;
  const imageProblem = full ? '\u5f53\u524d\u6a21\u578b\u7684\u53c2\u8003\u56fe\u540d\u989d\u4e0d\u8db3\uff0c\u8bf7\u5207\u6362\u6a21\u578b\u6216\u79fb\u9664\u56fe\u7247\u3002' : imageError;
  useEffect(() => {
    if (imported && imported.sourceUrl !== source) {
      URL.revokeObjectURL(imported.url);
      urls.current.delete(imported.url);
      tickets.current.delete(imported.url);
      setAssets(list => list.filter(item => item.url !== imported.url));
      return;
    }
    if (!source || imported || imageLimit === undefined || full) return;
    const controller = new AbortController();
    setImageError('');
    async function readImage(url: string) {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error('\u65e0\u6cd5\u8bfb\u53d6\u53c2\u8003\u56fe\uff0c\u8bf7\u91cd\u8bd5\u6216\u91cd\u65b0\u4e0a\u4f20');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const mime = videoReferenceMime(blob.type, '');
      if (referenceKind(mime) !== 'image') throw new Error('\u53c2\u8003\u56fe\u683c\u5f0f\u4e0d\u652f\u6301\uff0c\u8bf7\u4f7f\u7528 PNG\u3001JPEG \u6216 WebP');
      if (!blob.size || blob.size > referenceSizeBytes('image')) throw new Error('\u53c2\u8003\u56fe\u4e3a\u7a7a\u6216\u8d85\u8fc7 ' + referenceSizeMiB.image + ' MiB');
      const file = new File([blob], 'reference.' + mime.split('/')[1], { type: mime });
      const preview = URL.createObjectURL(file);
      urls.current.add(preview);
      setAssets(list => [...list, { kind: 'image', mime, file, url: preview, sourceUrl: url }]);
      setExpanded(true);
    }
    void readImage(source).catch(reason => {
      if (!controller.signal.aborted) setImageError(reason instanceof TypeError ? '\u65e0\u6cd5\u8bfb\u53d6\u53c2\u8003\u56fe\uff0c\u8bf7\u91cd\u8bd5\u6216\u91cd\u65b0\u4e0a\u4f20' : reason.message);
    });
    return () => controller.abort();
  }, [source, imported, imageLimit, full, imageRetry]);
  if (!model) return null;

  const prices = model.durations.filter(item => !spec?.durations.length || spec.durations.includes(Number(item.value.replace(/s$/, ''))));
  const chosen = prices.find(item => item.value === duration) || prices[0];
  const quote = spec && chosen ? videoQuote(model, quality, chosen.value) : undefined;
  const references = labelReferences(assets);
  const issue = waitingForImage ? imageProblem || '\u6b63\u5728\u8bfb\u53d6\u53c2\u8003\u56fe' : (spec ? assetIssue(assets, spec) : '') || vividPromptLengthIssue(prompt) || vividReferenceIssue(prompt, references);
  const options = mention ? references.filter(({ token, alias, asset }) =>
    [token, alias, asset.file.name].some(value => value.toLowerCase().includes(mention.query.toLowerCase()))) : [];
  const selected = Math.min(activeOption, options.length - 1);
  function updateMention(input: HTMLTextAreaElement) {
    const end = input.selectionEnd;
    const match = input.selectionStart === end && input.value.slice(0, end).match(/@([^\s@]*)$/);
    setMention(match && !promptMentions(match[0]).length ? { start: end - match[0].length, end, query: match[1] } : undefined);
    setActiveOption(0);
  }
  function insertMention(token: string) {
    const start = mention?.start ?? editor.current?.selectionStart ?? prompt.length;
    const end = mention?.end ?? editor.current?.selectionEnd ?? start;
    const caret = start + token.length + 1;
    setPrompt(prompt.slice(0, start) + token + ' ' + prompt.slice(end));
    setError('');
    setMention(undefined);
    requestAnimationFrame(() => { editor.current?.focus(); editor.current?.setSelectionRange(caret, caret); });
  }
  function changeAssets(next: Asset[]) {
    if (lock.current) return;
    const result = remapReferences(assets, next, prompt);
    if (result.prompt === undefined) { setError('\u8bf7\u5148\u4ece\u63d0\u793a\u8bcd\u4e2d\u5220\u9664 ' + result.blocked); return; }
    setPrompt(result.prompt);
    setMention(undefined);
    setError('');
    for (const asset of assets) {
      if (next.includes(asset)) continue;
      if (asset.url === imported?.url) clearReference?.();
      URL.revokeObjectURL(asset.url);
      urls.current.delete(asset.url);
      tickets.current.delete(asset.url);
      setTransfers(old => { const copy = { ...old }; delete copy[asset.url]; return copy; });
    }
    setAssets(next);
  }
  function addFiles(files: FileList, expected?: VideoReferenceKind) {
    if (!spec || lock.current) return;
    const added: Asset[] = [];
    const skipped = [];
    for (const file of Array.from(files)) {
      const mime = videoReferenceMime(file.type, file.name);
      const kind = referenceKind(mime);
      if (!kind || (expected && kind !== expected) || !videoReferenceLimit(spec, kind)) {
        skipped.push(file.name + '\uff1a\u4e0d\u652f\u6301\u8be5\u683c\u5f0f');
        continue;
      }
      if (file.size > referenceSizeBytes(kind) || !file.size) {
        skipped.push(file.name + '\uff1a\u6587\u4ef6\u4e3a\u7a7a\u6216\u8d85\u8fc7 ' + referenceSizeMiB[kind] + ' MiB');
        continue;
      }
      if ([...assets, ...added].filter(a => a.kind === kind).length >= videoReferenceLimit(spec, kind)) {
        skipped.push(file.name + '\uff1a' + labels[kind] + '\u6570\u91cf\u5df2\u8fbe\u4e0a\u9650');
        continue;
      }
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      added.push({ file, url, kind, mime });
    }
    setError(skipped.length ? '\u5df2\u8df3\u8fc7 ' + skipped.length + ' \u4e2a\u6587\u4ef6\u3002' + skipped[0] : '');
    setAssets(old => [...old, ...added]);
  }
  function metadata(url: string, seconds: number) {
    setAssets(old => old.map(asset => asset.url === url ? { ...asset, seconds: Number.isFinite(seconds) ? seconds : 0 } : asset));
  }
  async function submit(retry?: Asset) {
    if (lock.current || !model || !spec || issue || (!retry && (!chosen || quote === undefined || !prompt.trim()))) return;
    if (!retry && quote !== undefined && !checkBalance(quote)) return;
    lock.current = true;
    setError('');
    const controller = new AbortController();
    upload.current = controller;
    const signal = controller.signal;
    const pending = retry ? [retry] : assets;
    let uploading = true;
    try {
      setStage('\u4e0a\u4f20\u7d20\u6750');
      const receipts = await prepareReferences(pending, tickets.current, async asset => {
        const report = (state: Transfer) => {
          if (!signal.aborted) setTransfers(old => ({ ...old, [asset.url]: state }));
        };
        report({ progress: 0 });
        try {
          const ticket = await uploadReference(model.id, asset, signal, progress => report({ progress }));
          report({ progress: 100 });
          return ticket;
        } catch (e) {
          report({ error: (e as Error).message });
          throw e;
        }
      }, signal);
      if (signal.aborted || retry || !chosen) return;
      uploading = false;
      setStage('\u63d0\u4ea4\u4e2d');
      const response = await fetch('/api/generate/sora', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.apiModel, modelId: model.id, prompt, aspectRatio: ratio,
          duration: chosen.value, vividQuality: quality, quotedVideoCost: quote, vividReceipts: receipts }) });
      const data = await response.json();
      if (response.status === 402) { openRecharge(quote); return; }
      if (!response.ok) throw new Error(formatVividVideoError(data.error));
      onSubmitted(data.data.id, prompt, model);
    } catch(e) {
      if (!signal.aborted) {
        if (uploading) setExpanded(true);
        setError(e instanceof Error ? e.message : '\u63d0\u4ea4\u5931\u8d25');
      }
    }
    finally { lock.current = false; setStage(''); }
  }
  const menu = studio ? shell.selectMenu : undefined;
  return <fieldset disabled={Boolean(stage)} className={studio ? 'min-w-0 space-y-3' : 'space-y-3 p-4'}>
    {!studio && modelPicker}
    {waitingForImage && <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-amber-300">
      <span>{imageProblem || '\u6b63\u5728\u8bfb\u53d6\u53c2\u8003\u56fe\u2026'}</span>
      {imageError && <button type="button" onClick={() => setImageRetry(n => n + 1)}>{'\u91cd\u8bd5'}</button>}
      <button type="button" onClick={clearReference}>{'\u79fb\u9664\u53c2\u8003\u56fe'}</button>
    </div>}
    {spec && <VividAssets assets={assets} spec={spec} transfers={transfers}
      expanded={expanded} toggle={setExpanded} add={addFiles} change={changeAssets}
      metadata={metadata} insert={insertMention} retry={asset => void submit(asset)}
      locked={!!stage} issue={issue} />}
    <div>
      <div className="relative min-w-0 flex-1">
        <textarea ref={editor} aria-label={'\u89c6\u9891\u63d0\u793a\u8bcd'} rows={3} className={control + ' block min-h-20 w-full resize-y'} value={prompt}
          aria-controls={options.length ? 'vivid-mentions' : undefined}
          aria-activedescendant={options.length ? 'vivid-option-' + selected : undefined}
          onChange={e => { setPrompt(e.target.value); setError(''); updateMention(e.currentTarget); }}
          onSelect={e => updateMention(e.currentTarget)} onBlur={() => setMention(undefined)}
          onKeyDown={e => {
            if (!options.length || e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Escape') { e.preventDefault(); setMention(undefined); }
            if (e.key === 'Enter') { e.preventDefault(); insertMention(options[selected].token); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
              setActiveOption(next);
              document.getElementById('vivid-option-' + next)?.scrollIntoView({ block: 'nearest' });
            }
          }} placeholder={'\u63cf\u8ff0\u4e3b\u4f53\u3001\u52a8\u4f5c\u548c\u955c\u5934\uff0c\u8f93\u5165 @ \u5f15\u7528\u53c2\u8003\u7d20\u6750'} />
        {options.length > 0 && <div id="vivid-mentions" role="listbox" aria-label={'\u53c2\u8003\u7d20\u6750'} className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-lg border bg-card p-1 shadow-lg">
          {options.map(({ asset, token }, index) => <button type="button" key={asset.url} role="option" id={'vivid-option-' + index}
            aria-selected={index === selected} tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => insertMention(token)}
            className={'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted ' + (selected === index ? 'bg-muted' : '')}>
            {asset.kind === 'image' && <img alt="" className="h-8 w-8 rounded object-cover" src={asset.url} />}
            <span className="shrink-0">{token}</span><span className="truncate text-foreground/60">{asset.file.name}</span>
          </button>)}
        </div>}
      </div>
    </div>
    <div className={studio ? styles.controls : 'flex flex-col gap-4 border-t border-border/60 pt-4 lg:flex-row lg:items-end'}>
      {studio && modelPicker}
      <div className={studio ? styles.options : 'grid w-full grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-5 lg:flex-1'}>
        {spec && spec.qualities.length > 0 && <div className="min-w-0 sm:w-32">
          <div className="mb-1.5 text-xs font-medium text-foreground/60">{'\u753b\u8d28'}</div>
          <CustomSelect contentClassName={menu} value={quality} onValueChange={setQuality}
            options={spec.qualities.map(value => ({ value, label: value }))} placeholder={'\u9009\u62e9\u753b\u8d28'} disabled={Boolean(stage)} />
        </div>}
        <div className="min-w-0 sm:w-40">
          <div className="mb-1.5 text-xs font-medium text-foreground/60">{'\u753b\u9762\u6bd4\u4f8b'}</div>
          <CustomSelect contentClassName={menu} value={ratio} onValueChange={setRatio}
            options={[{ value: 'landscape', label: '\u6a2a\u5c4f 16:9' }, { value: 'portrait', label: '\u7ad6\u5c4f 9:16' }]} disabled={Boolean(stage)} />
        </div>
        {spec && spec.durations.length > 0 && chosen && <div className="min-w-0 sm:w-36">
          <div className="mb-1.5 text-xs font-medium text-foreground/60">{'\u89c6\u9891\u65f6\u957f'}</div>
          <CustomSelect contentClassName={menu} value={chosen.value} onValueChange={setDuration}
            options={prices.map(item => ({
              value: item.value, label: item.label,
              description: (videoQuote(model, quality, item.value) ?? '\u2014') + ' \u79ef\u5206',
            }))} disabled={Boolean(stage)} />
        </div>}
      </div>
      <button type="button" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-700 to-emerald-700 px-6 text-sm font-semibold text-white shadow-md transition-shadow enabled:hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:saturate-50 disabled:opacity-75 sm:ml-auto sm:w-auto"
        disabled={Boolean(stage) || quote === undefined || !prompt.trim() || Boolean(issue)} onClick={() => void submit()}>
        {stage ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Sparkles aria-hidden className="h-4 w-4" />}
        {stage || ('\u751f\u6210\u89c6\u9891 \u00b7 ' + (quote ?? '\u2014') + ' \u79ef\u5206')}
      </button>
    </div>
    {catalogError ? <p role="alert" className="text-sm text-red-800 dark:text-red-400">
      {catalogError}
      <button type="button" className="ml-3 font-medium text-sky-400 underline" onClick={() => setReload(n => n + 1)}>
        {'\u91cd\u65b0\u8bfb\u53d6\u6a21\u578b'}
      </button>
    </p> : (issue || error) && <p role="alert" className="text-sm text-red-800 dark:text-red-400">{error || issue}</p>}
  </fieldset>;
}
