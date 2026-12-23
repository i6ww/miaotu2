'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowLeft, Cloud, Save, Loader2, Undo2, Redo2, Play, Coins, PencilLine } from 'lucide-react';
import { AccountMenu } from '@/components/layout/account-menu';
import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';
import { formatBalance } from '@/lib/utils';
import { toast } from '@/components/ui/toaster';
import type { WorkspaceNode, WorkspaceData, CharacterCard, ChatModel } from '@/types';
import { useProject, type Project } from './use-project';
import { useVideoCatalog } from './use-video-catalog';
import { useRunner } from './use-runner';
import { syncReferences } from './video-references';
import { Inspector } from './inspector';
import { Canvas } from './canvas';
import { invalidate, type Catalog } from './graph';
import s from './editor.module.css';

export default function WorkspaceEditorPage() {
  const { id } = useParams<{ id: string }>();
  return <Loader key={id} id={id} />;
}

function Loader({ id }: { id: string }) {
  const [project, setProject] = useState<Project>();
  const [error, setError] = useState('');
  const [catalog, setCatalog] = useState<Catalog>({
    image: [],
    video: [],
    chat: [],
    templates: [],
    cards: [],
  });
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function get(path: string) {
      const res = await fetch('/api/' + path, { signal });
      if (!res.ok) throw new Error('\u52a0\u8f7d\u5931\u8d25');
      return (await res.json()).data;
    }
    get('workspaces/' + id)
      .then((p) => {
        if (!Array.isArray(p.data?.nodes) || !Array.isArray(p.data?.edges))
          throw new Error('\u5de5\u4f5c\u6d41\u6570\u636e\u4e0d\u5b8c\u6574');
        if (!signal.aborted) setProject({ name: p.name, data: p.data });
      })
      .catch((e) => {
        if (!signal.aborted) setError(e.message);
      });
    const paths = {
      image: 'image-models',
      video: 'video-models',
      chat: 'chat/models',
      templates: 'prompts',
      cards: 'user/character-cards',
    };
    Object.entries(paths).forEach(([key, path]) =>
      get(path)
        .then((data) => {
          const list =
            key === 'cards'
              ? data.filter((c: CharacterCard) => c.status === 'completed' && c.characterName)
              : key === 'chat'
                ? data.filter((m: ChatModel) => m.enabled)
                : data.models || data;
          if (!signal.aborted && Array.isArray(list)) setCatalog((old) => ({ ...old, [key]: list }));
        })
        .catch(() => {
          if (!signal.aborted && ['image', 'video', 'chat'].includes(key))
            toast({
              title: '\u90e8\u5206\u6a21\u578b\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u5237\u65b0\u91cd\u8bd5',
            });
        })
    );
    return () => controller.abort();
  }, [id]);
  if (!project)
    return (
      <div className={s.loading}>
        {error ? (
          <>
            {error}
            <Link href="/workspace">{'\u8fd4\u56de\u5de5\u4f5c\u6d41'}</Link>
          </>
        ) : (
          <Loader2 className="animate-spin" />
        )}
      </div>
    );
  return <Editor id={id} initial={project} catalog={catalog} />;
}

function Editor({ id, initial, catalog: baseCatalog }: { id: string; initial: Project; catalog: Catalog }) {
  const router = useRouter();
  const { data: session } = useSession();
  const { openRecharge, balance } = useRecharge();
  const doc = useProject(id, initial);
  const { project, change, travel, save, status, current } = doc;
  const graph = project.data;
  const { catalog, loading: syncing, error: syncError, reload } = useVideoCatalog(baseCatalog, graph.nodes);
  const pendingSpec = syncing || syncError;
  const [selection, select] = useState(() => (window.innerWidth > 800 ? initial.data.nodes.at(-1)?.id : ''));
  const selected = graph.nodes.find((n) => n.id === selection);
  const [savingAsset, setSavingAsset] = useState(false);
  const { running, run, progress } = useRunner(id, doc, catalog, select);
  const locked = running || savingAsset;
  function edit(data: WorkspaceData, key = '') {
    if (running) return;
    try {
      const before = current.current.data;
      const synced = data.edges !== before.edges ? syncReferences(before, data) : data;
      change({ ...current.current, data: synced }, key);
      return true;
    } catch (e) {
      toast({ title: (e as Error).message });
      return false;
    }
  }
  function remove(node: WorkspaceNode) {
    if (locked) return;
    const dirty = invalidate(graph, node.id);
    if (
      edit({
        ...dirty,
        nodes: dirty.nodes.filter((n) => n.id !== node.id),
        edges: graph.edges.filter((e) => e.to !== node.id && e.from !== node.id),
      })
    )
      select('');
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
        return;
      }
      if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return;
      if (e.key === 'Escape' && !savingAsset) select('');
      if (!locked && mod && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        travel(e.shiftKey || e.key.toLowerCase() === 'y');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [travel, locked, savingAsset, save]);
  async function leave() {
    if (savingAsset) {
      toast({ title: '\u6b63\u5728\u4fdd\u5b58\u7d20\u6750\uff0c\u8bf7\u7a0d\u5019' });
      return;
    }
    if (await save()) router.push('/workspace');
  }
  const messages = {
    saved: '\u5df2\u4fdd\u5b58',
    saving: '\u4fdd\u5b58\u4e2d',
    edited: '\u5f85\u4fdd\u5b58',
    error: '\u4fdd\u5b58\u5931\u8d25',
  };
  return (
    <div className={s.editor}>
      <header className={s.top}>
        <button className={s.brand} onClick={leave} title={'\u79d2\u56feAI \u00b7 \u5de5\u4f5c\u6d41'}>
          <Image src="/landing/mark.svg" alt="" width={38} height={29} priority />
          <Image src="/landing/wordmark.svg" alt={'\u79d2\u56feAI'} width={105} height={35} priority />
        </button>
        <span className={s.divider} />
        <button onClick={leave} title={'\u8fd4\u56de\u5de5\u4f5c\u6d41\u5217\u8868'}>
          <ArrowLeft size={19} />
        </button>
        <label className={s.name}>
          <input
            aria-label={'\u9879\u76ee\u540d\u79f0'}
            maxLength={100}
            value={project.name}
            placeholder={'\u672a\u547d\u540d\u5de5\u4f5c\u6d41'}
            disabled={running}
            onChange={(e) => change({ ...project, name: e.target.value }, 'name')}
          />
          <PencilLine size={15} />
        </label>
        <div className={s.history}>
          <button disabled={locked || !doc.canUndo} title={'\u64a4\u9500'} onClick={() => travel(false)}>
            <Undo2 size={18} />
          </button>
          <button disabled={locked || !doc.canRedo} title={'\u91cd\u505a'} onClick={() => travel(true)}>
            <Redo2 size={18} />
          </button>
        </div>
        <span className={s.status} data-error={status === 'error'}>
          <Cloud size={16} />
          {messages[status]}
        </span>
        <div className={s.spacer} />
        <button className={s.balance} onClick={() => openRecharge()} title={'\u5145\u503c'}>
          <Coins size={17} />
          {formatBalance(balance)}
          <span>{'\u5145\u503c'}</span>
        </button>
        <button
          className={s.save}
          onClick={async () => {
            if (await save()) toast({ title: '\u5df2\u4fdd\u5b58' });
          }}
          disabled={status === 'saving'}
          title={'\u4fdd\u5b58'}
        >
          <Save size={16} />
          <span>{'\u4fdd\u5b58'}</span>
        </button>
        <button
          className={s.primary}
          onClick={() => run()}
          disabled={locked || pendingSpec || !graph.nodes.length}
          title={'\u8fd0\u884c\u5de5\u4f5c\u6d41'}
        >
          {running ? <Loader2 className="animate-spin" size={16} /> : <Play fill="currentColor" size={15} />}
          <span>{running ? '\u8fd0\u884c\u4e2d' : '\u8fd0\u884c\u5de5\u4f5c\u6d41'}</span>
        </button>
        {session?.user && <AccountMenu user={session.user} balance={balance} />}
      </header>
      {pendingSpec && (
        <div className={s.sync}>
          {syncError ? (
            <button onClick={reload}>
              {'\u8bfb\u53d6\u89c6\u9891\u6a21\u578b\u5931\u8d25\uff0c\u70b9\u51fb\u91cd\u8bd5'}
            </button>
          ) : (
            '\u6b63\u5728\u540c\u6b65\u89c6\u9891\u6a21\u578b\u2026'
          )}
        </div>
      )}
      <div className={s.stage}>
        <Canvas
          graph={graph}
          edit={edit}
          catalog={catalog}
          selected={selected}
          select={savingAsset ? () => {} : select}
          running={locked}
          run={run}
          syncing={pendingSpec}
          remove={remove}
        />
        {selected && (
          <Inspector
            key={selected.id}
            id={id}
            busy={setSavingAsset}
            savingAsset={savingAsset}
            progress={progress}
            node={selected}
            graph={graph}
            catalog={catalog}
            running={running}
            close={() => select('')}
            syncing={pendingSpec && selected.type === 'video'}
            run={() => run(selected.id)}
            remove={() => remove(selected)}
            unlink={(from) =>
              edit(
                invalidate(
                  { ...graph, edges: graph.edges.filter((e) => e.from !== from || e.to !== selected.id) },
                  selected.id
                )
              )
            }
            edit={(fields) => {
              const latest = current.current.data;
              const nodes = latest.nodes.map((n) =>
                n.id === selected.id ? { ...n, data: { ...n.data, ...fields } } : n
              );
              edit(
                invalidate({ ...latest, nodes }, selected.id),
                !('videoReferences' in fields) && ('prompt' in fields || 'templateOutput' in fields)
                  ? selected.id
                  : ''
              );
            }}
          />
        )}
      </div>
    </div>
  );
}
