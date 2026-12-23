'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, Upload, X } from 'lucide-react';
import { BannerContent } from '@/components/layout/campaign-banner';
import { parseCampaign, type Campaign } from '@/lib/campaign';
import { toast } from '@/components/ui/toaster';

const input = 'mt-1 block w-full min-w-0 rounded-lg border border-border bg-background/70 px-3 py-2.5 text-foreground focus:border-sky-500 focus:outline-none';
const fields = [
  ['text', '\u6a2a\u5e45\u6587\u6848', 100],
  ['shortText', '\u7a84\u5c4f\u77ed\u6587\u6848', 16],
  ['button', '\u6309\u94ae\u6587\u5b57\uff08\u7559\u7a7a\u9690\u85cf\uff09', 12],
  ['href', '\u6309\u94ae\u94fe\u63a5\uff08\u7ad9\u5185\u8def\u5f84\u6216 HTTPS\uff09', 2048],
] as const;

export async function background(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10485760) {
    throw new Error('\u8bf7\u9009\u62e9 10 MB \u4ee5\u5185\u7684 JPG\u3001PNG \u6216 WebP \u56fe\u7247');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 3840 / bitmap.width, 1440 / bitmap.height);
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
    if (!blob || blob.type !== 'image/webp' || blob.size > 2097152) throw new Error('\u56fe\u7247\u8f6c\u6362\u5931\u8d25\uff0c\u8bf7\u6362\u7528\u8f83\u5c0f\u7684\u56fe\u7247');
    return blob;
  } finally {
    bitmap.close();
  }
}

function localTime(timestamp: number) {
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

export function CampaignSettings() {
  const router = useRouter();
  const [draft, setDraft] = useState<Campaign>();
  const [upload, setUpload] = useState<Blob>();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mobile, setMobile] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/campaign', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const value = parseCampaign(await res.json());
        setNow(Date.now());
        setDraft(value);
      })
      .catch(() => { if (!controller.signal.aborted) setError('\u6a2a\u5e45\u8bfb\u53d6\u5931\u8d25\uff0c\u8bf7\u5237\u65b0\u91cd\u8bd5'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!upload) return;
    const src = URL.createObjectURL(upload);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [upload]);

  useEffect(() => {
    if (!draft?.deadline) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [draft?.deadline]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.set('campaign', JSON.stringify(parseCampaign(draft)));
      if (upload) form.set('background', upload, 'banner.webp');
      const res = await fetch('/api/admin/campaign', { method: 'POST', body: form });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result) throw new Error(result?.error || '\u6a2a\u5e45\u4fdd\u5b58\u5931\u8d25');
      setDraft(parseCampaign(result));
      setUpload(undefined);
      router.refresh();
      toast({ title: '\u6a2a\u5e45\u5df2\u4fdd\u5b58\uff0c\u5237\u65b0\u524d\u53f0\u9875\u9762\u5373\u53ef\u67e5\u770b' });
    } catch (err) {
      setError(err instanceof Error ? err.message : '\u6a2a\u5e45\u4fdd\u5b58\u5931\u8d25');
    } finally {
      setBusy(false);
    }
  }

  if (!draft) return <p className="text-sm">{error || '\u6b63\u5728\u8bfb\u53d6\u6a2a\u5e45\u2026'}</p>;
  const expired = draft.deadline !== null && draft.deadline <= now;
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" role="switch" className="h-4 w-4 accent-sky-500" checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
          {'\u5728\u5168\u7ad9\u524d\u53f0\u5c55\u793a'}
        </label>
        <span className="text-foreground/70">{!draft.enabled ? '\u5df2\u5173\u95ed' : expired ? '\u5df2\u5230\u671f\uff0c\u524d\u53f0\u9690\u85cf' :
          draft.deadline === null ? '\u5e38\u9a7b\u5c55\u793a' : '\u5012\u8ba1\u65f6\u7ed3\u675f\u540e\u81ea\u52a8\u9690\u85cf'}</span>
      </div>
      <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3">
        <div className="flex items-center justify-between text-xs text-foreground/70">
          <span>{'\u6548\u679c\u9884\u89c8'}</span>
          <button type="button" className="text-sky-500" onClick={() => setMobile(!mobile)}>
            {mobile ? '\u5207\u6362\u5bbd\u5c4f' : '\u5207\u6362\u624b\u673a\u5bbd\u5ea6'}
          </button>
        </div>
        <div className={mobile ? 'mx-auto max-w-[390px]' : ''}>
          <BannerContent key={draft.deadline ?? 'off'} value={{ ...draft, image: upload ? preview : draft.image }} now={now} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {fields.map(([key, label, max]) => (
          <label key={key}>{label}
            <input className={input} maxLength={max} value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label>{'\u6a2a\u5e45\u5e95\u8272'}
          <span className="mt-1 flex items-center gap-2 rounded-lg border border-border px-2 py-2">
            <input className="h-6 w-8 cursor-pointer bg-transparent" type="color" value={draft.color}
              onChange={(e) => setDraft({ ...draft, color: e.target.value })} />
            {draft.color}
          </span>
        </label>
        <label className="min-w-0 flex-[1_1_230px]">{'\u5e95\u56fe\u5730\u5740\uff08\u7559\u7a7a\u4f7f\u7528\u7eaf\u8272\uff09'}
          <input className={input} maxLength={2048} value={upload ? '' : draft.image}
            placeholder={upload ? '\u5df2\u9009\u62e9\u672c\u5730\u56fe\u7247' : 'https://'}
            onChange={(e) => { setUpload(undefined); setDraft({ ...draft, image: e.target.value }); }} />
        </label>
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2.5">
          <Upload size={16} />{'\u4e0a\u4f20\u5e95\u56fe'}
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setBusy(true);
              setError('');
              try {
                setUpload(await background(file));
                setDraft({ ...draft, image: '' });
              } catch (err) {
                setError(err instanceof Error ? err.message : '\u5e95\u56fe\u8bfb\u53d6\u5931\u8d25');
              } finally {
                setBusy(false);
              }
            }} />
        </label>
        {(upload || draft.image) && (
          <button type="button" className="flex items-center gap-1 px-2 py-3" onClick={() => {
            setUpload(undefined);
            setDraft({ ...draft, image: '' });
          }}><X size={15} />{'\u79fb\u9664\u5e95\u56fe'}</button>
        )}
      </div>
      <p className="text-xs text-foreground/65">{'\u5efa\u8bae\u4f7f\u7528\u6a2a\u5411\u957f\u56fe\uff0c\u5c45\u4e2d\u88c1\u5207\u3002\u652f\u6301 JPG\u3001PNG\u3001WebP\uff0c\u6700\u5927 10 MB\u3002'}</p>
      <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4">
        <label className="flex items-center gap-2">
          <input className="h-4 w-4 accent-sky-500" type="checkbox" role="switch" checked={draft.deadline !== null}
            onChange={(e) => setDraft({ ...draft, deadline: e.target.checked ? Date.now() + 86400000 : null })} />
          {'\u5f00\u542f\u5012\u8ba1\u65f6'}
        </label>
        {draft.deadline !== null && (
          <label className="text-xs text-foreground/75">
            {'\u622a\u6b62\u65f6\u95f4 \u00b7 ' + Intl.DateTimeFormat().resolvedOptions().timeZone}
            <input className={input} type="datetime-local" step="1" value={localTime(draft.deadline)}
              onChange={(e) => {
                const deadline = Date.parse(e.target.value);
                if (Number.isFinite(deadline)) setDraft({ ...draft, deadline });
              }} />
          </label>
        )}
        <button type="button" disabled={busy} onClick={save}
          className="ml-auto flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
          <Save size={16} />{'\u4fdd\u5b58\u6a2a\u5e45'}
        </button>
      </div>
      {error && <p role="alert" className="text-red-500">{error}</p>}
    </fieldset>
  );
}
