/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import {
  X,
  Plus,
  ChevronDown,
  Trash2,
  Sparkles,
  Copy,
  Coins,
  Download,
  Loader2,
  Unlink,
  Check,
  Image as ImageIcon,
  Video,
  MessageSquare,
  FileText,
} from 'lucide-react';
import type { WorkspaceNode, WorkspaceData } from '@/types';
import { toast } from '@/components/ui/toaster';
import { defaults, inputs, settings, labels, type Catalog, type Fields } from './graph';
import { VideoInputs } from './video-inputs';
import { mediaIssue, references } from './video-references';
import s from './editor.module.css';

export const icons = { 'prompt-template': FileText, chat: MessageSquare, image: ImageIcon, video: Video };

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

interface Props {
  syncing: boolean;
  id: string;
  busy: (value: boolean) => void;
  savingAsset: boolean;
  progress: Record<string, number>;
  node: WorkspaceNode;
  graph: WorkspaceData;
  catalog: Catalog;
  running: boolean;
  close: () => void;
  remove: () => void;
  run: () => void;
  unlink: (from: string) => void;
  edit: (fields: Partial<Fields>) => void;
}

export function Inspector({
  syncing,
  id,
  busy,
  savingAsset,
  progress,
  node,
  graph,
  catalog,
  running,
  close,
  remove,
  run,
  unlink,
  edit,
}: Props) {
  const { type, data } = node;
  const Icon = icons[type];
  const [uploading, setUploading] = useState(false);
  const sources = inputs(graph, node.id);
  const { model, image, video, qualities, quality, duration, durations, price, extra, limit } = settings(
    node,
    catalog,
    sources
  );
  const issue = video && mediaIssue(video, references(node, sources), data.prompt);
  const linked = sources.filter((n) => n.type === 'image');
  const text = sources.find((n) => n.type !== 'image');
  const template = type === 'prompt-template';
  const value = template ? data.templateOutput || '' : data.prompt;
  const ratios =
    video?.channelType === 'vividai'
      ? ['landscape', 'portrait'].map((value) => ({ value, label: value === 'landscape' ? '16:9' : '9:16' }))
      : image?.aspectRatios.map((value) => ({ value, label: value })) || video?.aspectRatios || [];
  const uploaded = data.uploadedImages || [];
  const sizes = image?.features.imageSize ? image.imageSizes || [] : qualities;
  const result = type === 'chat' ? data.chatOutput : data.revisedPrompt;
  async function upload(files: File[]) {
    setUploading(true);
    try {
      const images = await Promise.all(
        files
          .filter((f) => f.type.startsWith('image/'))
          .slice(0, limit - uploaded.length)
          .map(readFile)
      );
      if (images.length) edit({ uploadedImages: uploaded.concat(images) });
    } catch {
      toast({ title: '\u56fe\u7247\u8bfb\u53d6\u5931\u8d25' });
    } finally {
      setUploading(false);
    }
  }
  return (
    <aside className={s.panel}>
      <header>
        <i data-kind={type}>
          <Icon size={18} />
        </i>
        <strong>
          {labels[type]}
          {'\u8bbe\u7f6e'}
        </strong>
        <button title={'\u5220\u9664\u8282\u70b9'} disabled={running || savingAsset} onClick={remove}>
          <Trash2 size={16} />
        </button>
        <button title={'\u5173\u95ed\u8bbe\u7f6e'} disabled={savingAsset} onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className={s.body}>
        <fieldset disabled={running || savingAsset || uploading}>
          {template ? (
            <label>
              {'\u63d0\u793a\u8bcd\u6a21\u677f'}
              <span className={s.select}>
                <select
                  value={data.templateId || ''}
                  onChange={(e) => {
                    const item = catalog.templates.find((t) => t.id === e.target.value);
                    edit({ templateId: item?.id || '', templateOutput: item?.content || '' });
                  }}
                >
                  <option value="">{'\u81ea\u5b9a\u4e49\u63d0\u793a\u8bcd'}</option>
                  {catalog.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          ) : (
            <label>
              {'\u6a21\u578b\u9009\u62e9'}
              <span className={s.select}>
                <select
                  value={model?.id || ''}
                  onChange={(e) => edit(defaults(type, catalog, e.target.value))}
                >
                  <option disabled value="">
                    {catalog[type].length
                      ? '\u8bf7\u9009\u62e9\u6a21\u578b'
                      : '\u6682\u65e0\u53ef\u7528\u6a21\u578b'}
                  </option>
                  {catalog[type].map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          )}
          {sources.some((n) => !video || n.type === 'chat' || n.type === 'prompt-template') && (
            <div className={s.sources}>
              {sources
                .filter((n) => !video || n.type === 'chat' || n.type === 'prompt-template')
                .map((n) => (
                  <button key={n.id} title={'\u65ad\u5f00\u8fde\u63a5'} onClick={() => unlink(n.id)}>
                    {n.name}
                    <Unlink size={13} />
                  </button>
                ))}
            </div>
          )}
          {video ? (
            <VideoInputs
              id={id}
              key={video.id}
              model={video}
              node={node}
              sources={sources}
              cards={catalog.cards}
              edit={edit}
              busy={busy}
              unlink={unlink}
              progress={progress}
              running={running}
            />
          ) : (
            <>
              {(limit > 0 || !!uploaded.length || !!linked.length) && (
                <div>
                  <div className={s.row}>
                    {'\u53c2\u8003\u56fe'}
                    <small>
                      {linked.length ? '\u6765\u81ea\u4e0a\u6e38' : uploaded.length + ' / ' + limit}
                    </small>
                  </div>
                  <div className={s.thumbs}>
                    {linked.length ? (
                      linked.map((n) => (
                        <span key={n.id}>
                          {n.data.outputUrl ? <img src={n.data.outputUrl} alt={n.name} /> : <ImageIcon />}
                        </span>
                      ))
                    ) : (
                      <>
                        {uploaded.map((src, i) => (
                          <span key={i}>
                            <img src={src} alt="" />
                            <button
                              title={'\u79fb\u9664'}
                              onClick={() => edit({ uploadedImages: uploaded.filter((_, j) => i !== j) })}
                            >
                              <X size={14} />
                            </button>
                          </span>
                        ))}
                        {uploaded.length < limit && (
                          <label className={s.upload}>
                            <input
                              type="file"
                              hidden
                              accept="image/*"
                              multiple={limit > 1}
                              onChange={(e) => {
                                void upload(Array.from(e.target.files || []));
                                e.target.value = '';
                              }}
                            />
                            <Plus size={20} />
                            {'\u4e0a\u4f20\u56fe\u7247'}
                          </label>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
              <label>
                <span className={s.row}>
                  {'\u63d0\u793a\u8bcd'}
                  <small>
                    {value.length}
                    {type === 'chat' ? '/2000' : ''}
                  </small>
                </span>
                <textarea
                  rows={template ? 12 : 5}
                  maxLength={type === 'chat' ? 2000 : undefined}
                  value={value}
                  placeholder={
                    text
                      ? type === 'chat'
                        ? '\u8865\u5145\u8981\u6c42\u5c06\u8ffd\u52a0\u5230\u4e0a\u6e38\u63d0\u793a\u8bcd'
                        : '\u7559\u7a7a\u4f7f\u7528\u4e0a\u6e38\u63d0\u793a\u8bcd'
                      : '\u63cf\u8ff0\u4f60\u60f3\u521b\u4f5c\u7684\u5185\u5bb9\u2026'
                  }
                  onChange={(e) =>
                    edit(
                      template
                        ? { templateOutput: e.target.value, templateId: '' }
                        : { prompt: e.target.value }
                    )
                  }
                />
              </label>
            </>
          )}
          {!!ratios.length && (
            <div>
              {'\u753b\u9762\u6bd4\u4f8b'}
              <div className={s.ratios}>
                {ratios.map((r) => {
                  const ratio = r.value === 'landscape' ? '16:9' : r.value === 'portrait' ? '9:16' : r.value;
                  const [w, h] = ratio.split(':').map(Number);
                  return (
                    <button
                      key={r.value}
                      title={r.label}
                      aria-pressed={data.aspectRatio === r.value || data.aspectRatio === ratio}
                      onClick={() => edit({ aspectRatio: r.value })}
                    >
                      <span
                        style={{
                          width: w && h ? Math.min(21, (21 * w) / h) : 17,
                          height: w && h ? Math.min(21, (21 * h) / w) : 17,
                        }}
                      />
                      {ratio}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!!sizes.length && (
            <div>
              {'\u5206\u8fa8\u7387'}
              <div className={s.options}>
                {sizes.map((size) => (
                  <button
                    key={size}
                    aria-pressed={(video ? quality : data.imageSize || image?.defaultImageSize) === size}
                    onClick={() => edit({ imageSize: size })}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          )}
          {video && (video.channelType !== 'vividai' || !!video.features.vividai?.durations.length) && (
            <div>
              {'\u89c6\u9891\u65f6\u957f'}
              <div className={s.options}>
                {durations.map((d) => (
                  <button
                    key={d.value}
                    aria-pressed={duration === d.value}
                    onClick={() => edit({ duration: d.value })}
                  >
                    {d.label || d.value}
                  </button>
                ))}
              </div>
            </div>
          )}
        </fieldset>
        {result && (
          <div>
            <div className={s.row}>
              {type === 'chat' ? '\u5bf9\u8bdd\u7ed3\u679c' : '\u4f18\u5316\u63d0\u793a\u8bcd'}
              <button
                title={'\u590d\u5236'}
                onClick={() =>
                  navigator.clipboard
                    .writeText(result)
                    .then(() => toast({ title: '\u5df2\u590d\u5236' }))
                    .catch(() => toast({ title: '\u590d\u5236\u5931\u8d25' }))
                }
              >
                <Copy size={15} />
              </button>
            </div>
            <p className={s.output}>{result}</p>
          </div>
        )}
        {data.outputUrl && (
          <a
            className={s.link}
            href={data.outputUrl}
            target="_blank"
            rel="noreferrer"
            download={node.name + (type === 'video' ? '.mp4' : '.png')}
          >
            <Download size={16} />
            {'\u4e0b\u8f7d\u7ed3\u679c'}
          </a>
        )}
        {data.errorMessage && <p className={s.error}>{data.errorMessage}</p>}
      </div>
      <footer>
        {extra > 0 && (
          <small>
            {'\u5df2\u5305\u542b\u989d\u5916\u53c2\u8003\u56fe\u8d39\u7528 ' + extra + ' \u79ef\u5206'}
          </small>
        )}
        {template ? (
          <button className={s.primary} onClick={close}>
            <Check size={17} />
            {'\u5b8c\u6210\u7f16\u8f91'}
          </button>
        ) : (
          <>
            <div className={s.row}>
              {'\u672c\u8282\u70b9\u9884\u8ba1\u6d88\u8017'}
              <b>
                <Coins size={16} />
                {price ?? '\u2014'}
                {' \u79ef\u5206'}
              </b>
            </div>
            <button
              disabled={running || savingAsset || uploading || syncing || !model || !!issue}
              className={s.primary}
              onClick={run}
            >
              {running ? <Loader2 className="animate-spin" size={18} /> : <Sparkles size={18} />}
              {running
                ? '\u8fd0\u884c\u4e2d'
                : data.status === 'completed'
                  ? '\u91cd\u65b0\u751f\u6210'
                  : type === 'chat'
                    ? '\u53d1\u9001\u5bf9\u8bdd'
                    : type === 'image'
                      ? '\u751f\u6210\u56fe\u7247'
                      : '\u751f\u6210\u89c6\u9891'}
            </button>
          </>
        )}
      </footer>
    </aside>
  );
}
