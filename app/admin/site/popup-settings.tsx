'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, Upload, X } from 'lucide-react';
import { PopupCard } from '@/components/layout/campaign-popup';
import { toast } from '@/components/ui/toaster';
import { parsePopup, type CampaignPopup } from '@/lib/campaign';
import { background } from './campaign-settings';

const endpoint = '/api/admin/campaign?slot=popup';
const input = 'mt-1 block w-full rounded-lg border border-border bg-background/70 px-3 py-2.5 text-foreground focus:border-sky-500 focus:outline-none';

export function PopupSettings() {
  const router = useRouter();
  const [draft, setDraft] = useState<CampaignPopup>();
  const [upload, setUpload] = useState<Blob>();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error();
        setDraft(parsePopup(await res.json()));
      })
      .catch(() => { if (!controller.signal.aborted) setError('\u5f39\u7a97\u8bfb\u53d6\u5931\u8d25\uff0c\u8bf7\u5237\u65b0\u91cd\u8bd5'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!upload) return;
    const url = URL.createObjectURL(upload);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [upload]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.set('campaign', JSON.stringify(parsePopup(draft, !!upload)));
      if (upload) form.set('background', upload, 'popup.webp');
      const res = await fetch(endpoint, { method: 'POST', body: form });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || '\u5f39\u7a97\u4fdd\u5b58\u5931\u8d25');
      setDraft(parsePopup(data));
      setUpload(undefined);
      router.refresh();
      toast({ title: '\u5f39\u7a97\u5df2\u4fdd\u5b58\uff0c\u5237\u65b0\u524d\u53f0\u9875\u9762\u5373\u53ef\u67e5\u770b' });
    } catch (err) {
      setError(err instanceof Error ? err.message : '\u5f39\u7a97\u4fdd\u5b58\u5931\u8d25');
    } finally {
      setBusy(false);
    }
  }

  if (!draft) return <p className="text-sm">{error || '\u6b63\u5728\u8bfb\u53d6\u5f39\u7a97\u2026'}</p>;
  return (
    <fieldset className="min-w-0 space-y-4 text-sm" disabled={busy}>
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" role="switch" className="h-4 w-4 accent-sky-500" checked={draft.enabled}
          onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
        {'\u5728\u5168\u7ad9\u524d\u53f0\u5c55\u793a'}
      </label>
      <p className="text-xs text-foreground/70">{'\u7ba1\u7406\u540e\u53f0\u4e0d\u5f39\u51fa\u3002\u540c\u4e00\u6807\u7b7e\u9875\u5173\u95ed\u540e\uff0c\u5237\u65b0\u6216\u5207\u6362\u9875\u9762\u4e0d\u518d\u5f39\u51fa\uff0c\u66f4\u65b0\u5185\u5bb9\u540e\u53ef\u518d\u6b21\u5c55\u793a\u3002'}</p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <label>{'\u6d77\u62a5\u56fe\u7247\u5730\u5740'}
            <input className={input} maxLength={2048} placeholder={upload ? '\u5df2\u9009\u62e9\u672c\u5730\u56fe\u7247' : '/landing/tide.webp'}
              value={draft.image} onChange={e => { setUpload(undefined); setDraft({ ...draft, image: e.target.value }); }} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2">
              <Upload size={16} />{'\u4e0a\u4f20\u56fe\u7247'}
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp"
                onChange={async event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  setBusy(true);
                  setError('');
                  try {
                    setUpload(await background(file));
                    setDraft({ ...draft, image: '' });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : '\u56fe\u7247\u8bfb\u53d6\u5931\u8d25');
                  } finally {
                    setBusy(false);
                  }
                }} />
            </label>
            {(upload || draft.image) && (
              <button type="button" className="flex items-center gap-1" onClick={() => {
                setUpload(undefined);
                setDraft({ ...draft, image: '' });
              }}><X size={15} />{'\u79fb\u9664\u56fe\u7247'}</button>
            )}
            <p className="text-xs text-foreground/65">{'\u5efa\u8bae 920 \u00d7 460\uff0c\u652f\u6301 JPG\u3001PNG\u3001WebP\uff0c\u6700\u5927 10 MB\u3002'}</p>
          </div>
          <label>{'\u6d77\u62a5\u6807\u9898\uff08\u56fe\u7247\u5df2\u542b\u6587\u5b57\u65f6\u53ef\u7559\u7a7a\uff09'}
            <input className={input} maxLength={60} value={draft.title}
              onChange={e => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <label>{'\u6d3b\u52a8\u6587\u6848\uff08\u6bcf\u884c\u4e00\u6761\uff0c\u53ef\u7559\u7a7a\uff09'}
            <textarea className={input} rows={4} maxLength={1000} value={draft.text}
              onChange={e => setDraft({ ...draft, text: e.target.value })} />
          </label>
          <label>{'\u6309\u94ae\u6587\u5b57\uff08\u7559\u7a7a\u9690\u85cf\uff09'}
            <input className={input} maxLength={24} value={draft.button}
              onChange={e => setDraft({ ...draft, button: e.target.value })} />
          </label>
          <label>{'\u6309\u94ae\u94fe\u63a5\uff08\u7ad9\u5185\u8def\u5f84\u6216 HTTPS\uff09'}
            <input className={input} maxLength={2048} value={draft.href}
              onChange={e => setDraft({ ...draft, href: e.target.value })} />
          </label>
        </div>
        <div className="min-w-0 space-y-4 rounded-xl bg-slate-950/90 p-4">
          <p className="text-xs text-white/75">{'\u5f39\u7a97\u9884\u89c8'}</p>
          <PopupCard value={{ ...draft, image: upload ? preview : draft.image }} />
        </div>
      </div>
      {error && <p role="alert" className="text-red-500">{error}</p>}
      <button type="button" onClick={save} disabled={busy}
        className="ml-auto flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
        <Save size={16} />{'\u4fdd\u5b58\u5f39\u7a97'}
      </button>
    </fieldset>
  );
}
