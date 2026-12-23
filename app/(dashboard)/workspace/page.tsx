'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Bot, ChevronDown, ChevronRight, Ellipsis, FileText, Film, Image as Picture,
  LayoutGrid, List, Loader2, Pause, Pencil, Play, Plus, Search, Trash2, Workflow,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { toast } from '@/components/ui/toaster';
import type { WorkspaceData, WorkspaceSummary, ChatModel, SafeImageModel, SafeVideoModel } from '@/types';
import styles from './workspace.module.css';

const starters = [
  { key: 'blank', icon: Workflow, title: '\u7a7a\u767d\u5de5\u4f5c\u6d41', description: '\u4ece\u96f6\u642d\u5efa\u4e13\u5c5e\u521b\u4f5c\u6d41\u7a0b' },
  { key: 'image', icon: Picture, title: '\u6587\u751f\u56fe', description: '\u7528\u6587\u5b57\u63cf\u8ff0\uff0c\u751f\u6210\u9ad8\u54c1\u8d28\u56fe\u7247' },
  { key: 'video', icon: Film, title: '\u56fe\u751f\u89c6\u9891', description: '\u8ba9\u56fe\u7247\u52a8\u8d77\u6765\uff0c\u521b\u9020\u66f4\u591a\u53ef\u80fd' },
  { key: 'chat', icon: Bot, title: 'AI \u5bf9\u8bdd\u521b\u4f5c', description: '\u4e0e AI \u6df1\u5ea6\u5bf9\u8bdd\uff0c\u6fc0\u53d1\u521b\u4f5c\u7075\u611f' },
] as const;
type Starter = typeof starters[number];
const labels = { 'prompt-template': '\u63d0\u793a\u8bcd', image: '\u56fe\u7247\u751f\u6210', video: '\u89c6\u9891\u751f\u6210', chat: 'AI \u5bf9\u8bdd' };
const sorting = { 'updated-desc': '\u6700\u8fd1\u66f4\u65b0', 'updated-asc': '\u6700\u65e9\u66f4\u65b0', 'created-desc': '\u6700\u8fd1\u521b\u5efa', 'created-asc': '\u6700\u65e9\u521b\u5efa' };
const batch = 12;

async function starterData(type: Starter['key']): Promise<WorkspaceData> {
  if (type === 'blank') return { nodes: [], edges: [] };
  const url = type === 'chat' ? '/api/chat/models' : '/api/' + type + '-models';
  const result = await fetch(url);
  if (!result.ok) throw new Error('\u65e0\u6cd5\u52a0\u8f7d\u6a21\u578b\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5');
  const { data } = await result.json();
  const position = { x: 30, y: 35 };
  const base = { prompt: '', status: 'idle' as const };
  if (type === 'chat') {
    const model = data?.find((item: ChatModel) => item.enabled);
    return {
      nodes: [{ type, position, id: 'chat', name: labels.chat,
        data: { ...base, chatModelId: model?.id || '', chatMessages: [], chatOutput: '', inputImages: [] } }],
      edges: [],
    };
  }
  if (type === 'video') {
    const model: SafeVideoModel | undefined = data?.models?.[0];
    // A video node exposes the upload control only when it has no incoming image edge.
    return {
      nodes: [{ type, position, id: 'video', name: labels.video, data: {
        ...base, modelId: model?.id || '', duration: model?.defaultDuration || '8s',
        aspectRatio: model?.defaultAspectRatio || 'landscape',
      } }],
      edges: [],
    };
  }
  const model: SafeImageModel | undefined = data?.models?.[0];
  return {
    nodes: [
      { id: 'template', type: 'prompt-template', position, name: '\u63d0\u793a\u8bcd\u6a21\u677f', data: { ...base, templateId: '', templateOutput: '' } },
      { id: 'image', type, position: { x: 390, y: 35 }, name: labels.image, data: {
        ...base, modelId: model?.id || '', aspectRatio: model?.defaultAspectRatio || '1:1',
        imageSize: model?.defaultImageSize,
      } },
    ],
    edges: [{ id: 'template-image', from: 'template', to: 'image' }],
  };
}

function Showcase() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  function toggle() {
    const clip = video.current;
    if (!clip) return;
    if (!clip.paused) clip.pause();
    else void clip.play().catch(() => toast({ title: '\u9884\u89c8\u64ad\u653e\u5931\u8d25' }));
  }
  return (
    <div className={styles.stage}>
      <div className={styles.prompt}>
        <strong><FileText />{'\u63d0\u793a\u8bcd\u8282\u70b9'}</strong>
        <p>{'\u201c\u7ea2\u88d9\u5973\u5b50\u7ad9\u5728\u6c34\u9762\u4e0a\uff0c\u957f\u7eb1\u968f\u98ce\u98d8\u626c\uff0c\u7535\u5f71\u611f\uff0c\u6c1b\u56f4\u5149\u2026\u2026\u201d'}</p>
      </div>
      <Wire />
      <div className={styles.picture}>
        <strong><Picture />{'AI \u56fe\u7247\u751f\u6210'}</strong>
        <div />
      </div>
      <Wire />
      <button className={styles.video} onClick={toggle} aria-label={playing ? '\u6682\u505c\u89c6\u9891\u9884\u89c8' : '\u64ad\u653e\u89c6\u9891\u9884\u89c8'}>
        <strong><Film />{'\u89c6\u9891\u751f\u6210'}</strong>
        <video ref={video} playsInline muted preload="none" src="/landing/silk.mp4" poster="/landing/silk.webp"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        <span>{playing ? <Pause /> : <Play fill="currentColor" />}</span>
      </button>
      <div className={styles.signature}>{'\u7075\u611f\u6d41\u52a8'}<br />{'\u521b\u9020\u65e0\u9650'}</div>
    </div>
  );
}

function Wire() {
  return (
    <svg className={styles.wire} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 15 C64 15 30 85 100 85" />
      <path d="M0 15 C64 15 30 85 100 85" />
    </svg>
  );
}

function Preview({ preview }: Pick<WorkspaceSummary, 'preview'>) {
  const [broken, setBroken] = useState(false);
  const nodes = preview?.types || [];
  return (
    <div className={styles.preview} aria-hidden="true">
      {!nodes.length && <Workflow size={36} />}
      {nodes.map((type, index) => (
        <span key={index}>
          {index > 0 && <Wire />}
          {type === 'image' && preview?.image && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img loading="lazy" src={preview.image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
          ) : <b>{labels[type]}</b>}
        </span>
      ))}
    </div>
  );
}

type Action = { item: WorkspaceSummary; kind: 'rename' | 'delete' };

export default function WorkspaceListPage() {
  const router = useRouter();
  const [items, setItems] = useState<WorkspaceSummary[]>([]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<keyof typeof sorting>('updated-desc');
  const [list, setList] = useState(false);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState<Starter['key']>();
  const [action, setAction] = useState<Action>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== query.trim()) {
        setOffset(0);
        setSearch(query.trim());
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [query, search]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const [field, order] = sort.split('-');
    const params = new URLSearchParams({ search, sort: field, order, limit: String(batch + 1), offset: String(offset) });
    setLoading(true);
    setFailed(false);
    if (!offset) setItems([]);
    async function load() {
      try {
        const response = await fetch('/api/workspaces?' + params, { signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        const { data }: { data: WorkspaceSummary[] } = await response.json();
        if (signal.aborted) return;
        setMore(data.length > batch);
        setItems(previous => {
          const combined = [...(offset ? previous : []), ...data.slice(0, batch)];
          return Array.from(new Map(combined.map(item => [item.id, item])).values());
        });
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [offset, search, sort, revision]);

  async function create(starter: Starter) {
    if (creating) return;
    setCreating(starter.key);
    try {
      const data = await starterData(starter.key);
      const name = starter.key === 'blank' ? '\u672a\u547d\u540d\u5de5\u4f5c\u6d41' : starter.title;
      const res = await fetch('/api/workspaces', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, data }),
      });
      const result = await res.json();
      if (!res.ok || !result.data?.id) throw new Error(result.error || '\u521b\u5efa\u5de5\u4f5c\u6d41\u5931\u8d25');
      router.push('/workspace/' + result.data.id);
    } catch (error) {
      setCreating(undefined);
      toast({ title: error instanceof Error ? error.message : '\u521b\u5efa\u5931\u8d25', variant: 'destructive' });
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || saving) return;
    const remove = action.kind === 'delete';
    const name = String(new FormData(event.currentTarget).get('name') || '').trim();
    if (!remove && !name) return;
    setSaving(true);
    try {
      const response = await fetch('/api/workspaces/' + action.item.id, remove
        ? { method: 'DELETE' }
        : { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      if (!response.ok) throw new Error();
      setAction(undefined);
      setOffset(0);
      setRevision(value => value + 1);
    } catch {
      toast({ title: '\u64cd\u4f5c\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.gridFloor} />
        <div className={styles.intro}>
          <h1>{'\u5de5\u4f5c\u6d41\u521b\u4f5c'}</h1>
          <p>{'\u8fde\u63a5\u6bcf\u4e00\u4e2a\u7075\u611f\uff0c\u8ba9\u521b\u4f5c\u81ea\u7531\u6d41\u52a8'}</p>
          <button disabled={!!creating} onClick={() => create(starters[0])}>
            {creating === 'blank' ? <Loader2 className="animate-spin" /> : <Plus />}{'\u521b\u5efa\u5de5\u4f5c\u6d41'}
          </button>
          <small>{'\u66f4\u5f3a\u7684\u6a21\u578b\u3000 |\u3000 \u66f4\u7075\u6d3b\u7684\u7ec4\u5408\u3000 |\u3000 \u66f4\u9ad8\u6548\u7684\u521b\u4f5c'}</small>
        </div>
        <Showcase />
      </section>

      <div className={styles.starters}>
        {starters.map(starter => (
          <button disabled={!!creating} key={starter.key} onClick={() => create(starter)}>
            <span><starter.icon /></span>
            <div><strong>{starter.title}</strong><p>{starter.description}</p></div>
            {creating === starter.key ? <Loader2 className="animate-spin" /> : <ChevronRight />}
          </button>
        ))}
      </div>

      <div className={styles.toolbar}>
        <h2>{search ? '\u641c\u7d22\u7ed3\u679c' : '\u6700\u8fd1\u7f16\u8f91'}</h2>
        <label><Search size={19} /><input type="search" aria-label={'\u641c\u7d22\u5de5\u4f5c\u6d41\u540d\u79f0'} placeholder={'\u641c\u7d22\u5de5\u4f5c\u6d41\u540d\u79f0'}
          value={query} onChange={event => setQuery(event.target.value)} /></label>
        <Menu.Root>
          <Menu.Trigger className={styles.sort}>{sorting[sort]}<ChevronDown size={18} /></Menu.Trigger>
          <Menu.Portal>
            <Menu.Content className={styles.menu} align="end" sideOffset={6}>
              {(Object.keys(sorting) as (keyof typeof sorting)[]).map(key => (
                <Menu.Item key={key} data-active={sort === key} onSelect={() => { setSort(key); setOffset(0); }}>
                  {sorting[key]}
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <div className={styles.views}>
          <button aria-label={'\u7f51\u683c\u89c6\u56fe'} aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={19} /></button>
          <button aria-label={'\u5217\u8868\u89c6\u56fe'} aria-pressed={list} onClick={() => setList(true)}><List size={20} /></button>
        </div>
      </div>

      <div className={styles.projects} data-list={list}>
        {items.map(item => (
          <article key={item.id}>
            <Link href={'/workspace/' + item.id} prefetch={false}>
              {!list && <Preview preview={item.preview} />}
              <div className={styles.caption}>
                {list && <Workflow size={22} />}
                <h3 title={item.name}>{item.name}</h3>
                <time>{formatDate(item.updatedAt)}{' \u66f4\u65b0'}</time>
              </div>
            </Link>
            <Menu.Root>
              <Menu.Trigger className={styles.options} aria-label={item.name + ' \u66f4\u591a\u64cd\u4f5c'}><Ellipsis /></Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className={styles.menu} align="end" sideOffset={5}>
                  <Menu.Item onSelect={() => setAction({ kind: 'rename', item })}><Pencil size={16} />{'\u91cd\u547d\u540d'}</Menu.Item>
                  <Menu.Item onSelect={() => setAction({ kind: 'delete', item })}><Trash2 size={16} />{'\u5220\u9664'}</Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </article>
        ))}
      </div>
      <div className={styles.status} role="status">
        {loading ? <Loader2 className="animate-spin" /> : failed ? (
          <button onClick={() => setRevision(value => value + 1)}>{'\u52a0\u8f7d\u5931\u8d25\uff0c\u70b9\u51fb\u91cd\u8bd5'}</button>
        ) : !items.length ? (
          <><Workflow /><p>{search ? '\u6ca1\u6709\u627e\u5230\u5339\u914d\u7684\u5de5\u4f5c\u6d41' : '\u9009\u62e9\u4e0a\u65b9\u7684\u521b\u4f5c\u65b9\u5f0f\uff0c\u5f00\u59cb\u7b2c\u4e00\u4e2a\u5de5\u4f5c\u6d41'}</p></>
        ) : more && <button onClick={() => setOffset(value => value + batch)}>{'\u52a0\u8f7d\u66f4\u591a'}</button>}
      </div>

      <Dialog.Root open={!!action} onOpenChange={open => { if (!open && !saving) setAction(undefined); }}>
        {action && <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
            <Dialog.Title>{action.kind === 'delete' ? '\u5220\u9664\u5de5\u4f5c\u6d41' : '\u91cd\u547d\u540d\u5de5\u4f5c\u6d41'}</Dialog.Title>
            <form onSubmit={save}>
              {action.kind === 'delete'
                ? <p>{'\u786e\u5b9a\u5220\u9664\u300c'}{action.item.name}{'\u300d\uff1f\u5220\u9664\u540e\u65e0\u6cd5\u6062\u590d\u3002'}</p>
                : <input name="name" aria-label={'\u5de5\u4f5c\u6d41\u540d\u79f0'} required pattern=".*\S.*" defaultValue={action.item.name} onFocus={e => e.target.select()} />}
              <footer>
                <Dialog.Close disabled={saving} type="button">{'\u53d6\u6d88'}</Dialog.Close>
                <button type="submit" disabled={saving} data-danger={action.kind === 'delete'}>
                  {action.kind === 'delete' ? '\u786e\u8ba4\u5220\u9664' : '\u4fdd\u5b58'}
                </button>
              </footer>
            </form>
          </Dialog.Content>
        </Dialog.Portal>}
      </Dialog.Root>
    </div>
  );
}

