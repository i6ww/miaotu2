/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X, Music, Video, Image as ImageIcon, Scan } from 'lucide-react';
import type { WorkspaceNode, WorkspaceReference as Ref, SafeVideoModel, CharacterCard } from '@/types';
import {
  videoReferenceLimit,
  videoReferenceSeconds,
  videoReferenceTypes,
  referenceKind,
  videoReferenceMime,
  type VideoReferenceKind as Kind,
} from '@/lib/vivid-video-capabilities';
import { labelReferences, promptMentions } from '@/lib/vivid-video-mentions';
import {
  assetUrl,
  references,
  remapNode,
  storeReference,
  mediaIssue,
  capabilities,
  kinds,
  names,
} from './video-references';
import s from './editor.module.css';

interface Props {
  id: string;
  node: WorkspaceNode;
  model: SafeVideoModel;
  sources: WorkspaceNode[];
  cards: CharacterCard[];
  edit: (patch: Partial<WorkspaceNode['data']>) => void;
  unlink: (id: string) => void;
  busy: (value: boolean) => void;
  progress: Record<string, number>;
  running: boolean;
}
const icons = { image: ImageIcon, video: Video, audio: Music };
export function VideoInputs({
  id,
  node,
  model,
  sources,
  cards,
  edit,
  unlink,
  busy,
  progress,
  running,
}: Props) {
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');
  const [links, setLinks] = useState({ video: '', audio: '' });
  const [preview, setPreview] = useState<Ref>();
  const dialog = useRef<HTMLDialogElement>(null);
  const abort = useRef<AbortController>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const [mention, setMention] = useState<{ start: number; end: number; query: string }>();
  const [active, setActive] = useState(0);
  const prompt = node.data.prompt;
  const refs = references(node, sources);
  const spec = capabilities(model);
  const vivid = model.channelType === 'vividai';
  const mini = model.channelType === 'minimax-h3';
  const issue = mediaIssue(model, refs, prompt);
  const labels = labelReferences(refs);
  const url = (r: Ref) => assetUrl(id, r, sources);
  const options = vivid
    ? labels.map(({ asset, token, alias }) => ({
        token,
        alias,
        name: asset.name,
        img: asset.kind === 'image' ? url(asset) : '',
      }))
    : model.channelType === 'sora'
      ? cards.map((c) => ({ token: '@' + c.characterName, name: '', alias: '', img: c.avatarUrl }))
      : defaultOptions;
  const matches = mention
    ? options.filter((o) =>
        [o.name, o.token, o.alias].some((v) => v.toLowerCase().includes(mention.query.toLowerCase()))
      )
    : [];
  useEffect(
    () => () => {
      abort.current?.abort();
      busy(false);
    },
    [busy]
  );
  useEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);
  useEffect(() => {
    if (matches.length) choices.current?.scrollIntoView({ block: 'nearest' });
  }, [matches.length]);
  function replace(next: Ref[]) {
    try {
      const updated = remapNode(node, refs, next);
      edit({ videoReferences: next, uploadedImages: undefined, prompt: updated.data.prompt });
      setError('');
      setMention(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function move(index: number, delta: number) {
    const next = refs.slice();
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    replace(next);
  }
  function addLinks(kind: 'audio' | 'video') {
    const urls = Array.from(new Set(links[kind].split(/[\s,\uff0c]+/).filter(Boolean))).filter(
      (value) => !refs.some((r) => r.url === value)
    );
    try {
      const added = urls.map((value) => {
        const parsed = new URL(value);
        if (
          !['https:', 'http:'].includes(parsed.protocol) ||
          parsed.hostname === 'localhost' ||
          parsed.hostname.endsWith('.localhost') ||
          (parsed.port && !['80', '443'].includes(parsed.port))
        )
          throw new Error();
        return { kind, name: parsed.pathname.split('/').pop() || parsed.hostname, key: value, url: value };
      });
      const reason = mediaIssue(model, refs.concat(added), prompt);
      if (reason) {
        setError(reason);
        return;
      }
      replace(refs.concat(added));
      setLinks({ ...links, [kind]: '' });
    } catch {
      setError('\u8bf7\u8f93\u5165\u6709\u6548\u7684\u516c\u7f51 HTTP(S) \u94fe\u63a5');
    }
  }
  async function add(files: File[], expected?: Kind) {
    if (!files.length || abort.current || running) return;
    const task = new AbortController();
    abort.current = task;
    busy(true);
    setError('');
    const next = refs.slice(),
      errors: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (task.signal.aborted) return;
        setStage('\u4fdd\u5b58\u7d20\u6750 ' + (i + 1) + ' / ' + files.length);
        const kind =
          expected ||
          referenceKind(videoReferenceMime(file.type, file.name)) ||
          (mini && file.type.startsWith('audio/')
            ? 'audio'
            : mini && file.type.startsWith('video/')
              ? 'video'
              : undefined);
        if (!kind || !videoReferenceLimit(spec, kind)) {
          errors.push(file.name + ' \u00b7 \u5f53\u524d\u6a21\u578b\u4e0d\u652f\u6301\u6b64\u683c\u5f0f');
          continue;
        }
        if (
          next.filter((r) => r.kind === kind).length >= videoReferenceLimit(spec, kind) ||
          (mini && next.length >= 12)
        ) {
          errors.push(file.name + ' \u00b7 \u5df2\u8fbe\u7d20\u6750\u6570\u91cf\u4e0a\u9650');
          continue;
        }
        try {
          const ref = await storeReference(id, model, file, kind, task.signal);
          const limit = videoReferenceSeconds(spec, kind);
          if (
            limit &&
            next.filter((r) => r.kind === kind).reduce((sum, r) => sum + (r.seconds || 0), ref.seconds || 0) >
              limit
          ) {
            errors.push(
              file.name +
                ' \u00b7 ' +
                names[kind] +
                '\u7d2f\u8ba1\u65f6\u957f\u8d85\u8fc7 ' +
                limit +
                ' \u79d2'
            );
            continue;
          }
          if (!next.some((r) => r.key === ref.key)) next.push(ref);
        } catch (e) {
          errors.push((e as Error).message);
        }
      }
      if (task.signal.aborted) return;
      if (next.length > refs.length) replace(next);
      if (errors.length) setError('\u8df3\u8fc7 ' + errors.length + ' \u4e2a\u6587\u4ef6\uff0c' + errors[0]);
    } finally {
      if (!task.signal.aborted) {
        setStage('');
        busy(false);
        abort.current = undefined;
      }
    }
  }
  function updateMention(el: HTMLTextAreaElement) {
    const end = el.selectionEnd;
    const m = el.selectionStart === end && el.value.slice(0, end).match(/@([^\s@]*)$/);
    setMention(
      m && !promptMentions(m[0]).length ? { start: end - m[0].length, end, query: m[1] } : undefined
    );
    setActive(0);
  }
  function insert(token: string) {
    const start = mention?.start ?? editor.current?.selectionStart ?? prompt.length;
    const end = mention?.end ?? editor.current?.selectionEnd ?? start;
    edit({ prompt: prompt.slice(0, start) + token + ' ' + prompt.slice(end) });
    setMention(undefined);
    setError('');
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(start + token.length + 1, start + token.length + 1);
    });
  }
  return (
    <>
      {(kinds.some((k) => videoReferenceLimit(spec, k)) || refs.length > 0) && (
        <section
          className={s.media}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void add(Array.from(e.dataTransfer.files));
          }}
        >
          <div className={s.row}>
            {'\u53c2\u8003\u7d20\u6750'}
            <small>{stage || '\u652f\u6301\u62d6\u5165\u6587\u4ef6'}</small>
          </div>
          <div className={s.pickers}>
            {kinds.map((kind) => {
              const max = videoReferenceLimit(spec, kind);
              if (!max) return null;
              const Icon = icons[kind],
                count = refs.filter((r) => r.kind === kind).length;
              return (
                <label key={kind} data-full={count >= max}>
                  <Icon size={18} />
                  <span>{names[kind]}</span>
                  <small>
                    {count}
                    {Number.isFinite(max) ? ' / ' + max : ''}
                  </small>
                  <input
                    type="file"
                    hidden
                    multiple
                    aria-label={'\u4e0a\u4f20' + names[kind]}
                    disabled={count >= max}
                    accept={
                      vivid
                        ? videoReferenceTypes[kind].join(',') + (kind === 'audio' ? ',.wav,.m4a' : '')
                        : kind + '/*'
                    }
                    onChange={(e) => {
                      void add(Array.from(e.target.files || []), kind);
                      e.target.value = '';
                    }}
                  />
                </label>
              );
            })}
          </div>
          {kinds.map((kind) => {
            const limit = videoReferenceSeconds(spec, kind);
            const group = refs.filter((r) => r.kind === kind);
            return limit ? (
              <small key={kind}>
                {names[kind] +
                  '\u7d2f\u8ba1 ' +
                  Number(group.reduce((sum, r) => sum + (r.seconds || 0), 0).toFixed(2)) +
                  ' / ' +
                  limit +
                  ' \u79d2'}
              </small>
            ) : null;
          })}
          {mini && (
            <details>
              <summary>
                {'\u89c6\u9891\u548c\u97f3\u9891\u94fe\u63a5 \u00b7 \u6bcf\u6bb5 2\u201315 \u79d2'}
              </summary>
              {(['video', 'audio'] as const).map((kind) => (
                <div key={kind} className={s.url}>
                  <input
                    value={links[kind]}
                    placeholder={names[kind] + '\u516c\u7f51\u94fe\u63a5'}
                    onChange={(e) => setLinks({ ...links, [kind]: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addLinks(kind);
                    }}
                  />
                  <button
                    title={'\u6dfb\u52a0' + names[kind] + '\u94fe\u63a5'}
                    disabled={!links[kind].trim()}
                    onClick={() => addLinks(kind)}
                  >
                    <Plus size={17} />
                  </button>
                </div>
              ))}
            </details>
          )}
          {labels.length > 0 && (
            <div className={s.assets}>
              {labels.map(({ asset: r, token }, i) => {
                const src = url(r),
                  p = progress[node.id + ':' + r.key];
                const Icon = icons[r.kind];
                return (
                  <div key={r.key} className={s.asset}>
                    <button
                      title={vivid ? '\u63d2\u5165 ' + token : r.name}
                      onClick={() => (vivid ? insert(token) : setPreview(r))}
                    >
                      {src && r.kind === 'image' ? (
                        <img src={src} alt="" />
                      ) : src && r.kind === 'video' ? (
                        <video src={src} muted preload="none" />
                      ) : (
                        <Icon size={20} />
                      )}
                      <span>
                        {vivid ? token : r.name}
                        <small>
                          {p !== undefined
                            ? p < 0
                              ? '\u4e0a\u4f20\u5931\u8d25'
                              : p + '%'
                            : r.sourceId
                              ? src
                                ? '\u4e0a\u6e38 \u00b7 ' + r.name
                                : '\u5f85\u751f\u6210'
                              : r.name}
                        </small>
                      </span>
                    </button>
                    <button title={'\u9884\u89c8'} disabled={!src} onClick={() => setPreview(r)}>
                      <Scan size={14} />
                    </button>
                    <button title={'\u524d\u79fb'} disabled={!i} onClick={() => move(i, -1)}>
                      <ArrowLeft size={14} />
                    </button>
                    <button
                      title={'\u540e\u79fb'}
                      disabled={i === refs.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowRight size={14} />
                    </button>
                    <button
                      title={'\u79fb\u9664'}
                      onClick={() => (r.sourceId ? unlink(r.sourceId) : replace(refs.filter((a) => a !== r)))}
                    >
                      <X size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {preview && (
            <dialog
              ref={dialog}
              className={s.lightbox}
              onClose={() => setPreview(undefined)}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <div className={s.row}>
                {preview.name}
                <button onClick={() => dialog.current?.close()}>
                  <X />
                </button>
              </div>
              {preview.kind === 'image' ? (
                <img src={url(preview)} alt="" />
              ) : preview.kind === 'video' ? (
                <video src={url(preview)} controls playsInline />
              ) : (
                <audio src={url(preview)} controls />
              )}
            </dialog>
          )}
        </section>
      )}
      <div>
        <div className={s.row}>
          {'\u63d0\u793a\u8bcd'}
          <small>
            {Array.from(prompt).length}
            {vivid ? '/5000' : ''}
          </small>
        </div>
        <textarea
          rows={5}
          aria-label={'\u63d0\u793a\u8bcd'}
          ref={editor}
          value={prompt}
          placeholder={
            sources.some((n) => n.type === 'chat' || n.type === 'prompt-template')
              ? '\u7559\u7a7a\u4f7f\u7528\u4e0a\u6e38\u63d0\u793a\u8bcd'
              : vivid
                ? '\u8f93\u5165 @ \u5f15\u7528\u56fe\u7247\u3001\u89c6\u9891\u6216\u97f3\u9891'
                : '\u63cf\u8ff0\u4e3b\u4f53\u3001\u52a8\u4f5c\u548c\u955c\u5934'
          }
          onChange={(e) => {
            edit({ prompt: e.target.value });
            updateMention(e.currentTarget);
            setError('');
          }}
          onClick={(e) => updateMention(e.currentTarget)}
          onBlur={() => setMention(undefined)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !matches.length) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              setMention(undefined);
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              insert((matches[active] || matches[0]).token);
            }
            if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
              e.preventDefault();
              const i = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
              setActive(i);
              document.getElementById('ref-' + i)?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
        {!!matches.length && (
          <div ref={choices} role="listbox" className={s.mentions}>
            {matches.map((m, i) => (
              <button
                key={i}
                id={'ref-' + i}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(m.token)}
              >
                {m.img && <img src={m.img} alt="" />}
                {m.token}
                <small>{m.name}</small>
              </button>
            ))}
          </div>
        )}
        {model.channelType === 'sora' && (
          <div className={s.sources}>
            {options.map((item, i) => (
              <button key={i} onClick={() => insert(item.token)}>
                {item.img && <img src={item.img} alt="" />}
                {item.token}
              </button>
            ))}
          </div>
        )}
        {(issue || error) && (
          <p role="alert" className={s.error}>
            {error || issue}
          </p>
        )}
      </div>
    </>
  );
}
const defaultOptions: { token: string; alias: string; name: string; img?: string }[] = [];
