/* eslint-disable @next/next/no-img-element */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { downloadAsset } from '@/lib/download';
import { CanvasMenu } from './canvas-menu';
import {
  MousePointer2,
  Pencil,
  Copy,
  Play,
  Hand,
  Plus,
  Minus,
  Maximize,
  Maximize2,
  Workflow,
  Check,
  Loader2,
  AlertCircle,
  Download,
  Trash2,
  LayoutGrid,
} from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import { MediaPreview, type PreviewMedia } from '@/components/generator/studio-preview';
import type { WorkspaceNode, WorkspaceNodeType, WorkspaceData } from '@/types';
import {
  WIDTH,
  HEIGHT,
  labels,
  settings,
  connect,
  arrange,
  defaults,
  duplicateNode,
  linkedDefaults,
  type Point,
  type Catalog,
} from './graph';
import { references, capabilities } from './video-references';
import { inputs } from './graph';
import { icons } from './inspector';
import s from './editor.module.css';

type View = Point & { z: number };
type Drag = { start: Point; view: View; node?: WorkspaceNode; wire?: string; preview?: boolean };
const types = Object.keys(icons) as WorkspaceNodeType[];
function curve(a: Point, b: Point) {
  const bend = Math.max(64, Math.abs(b.x - a.x) * 0.48);
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' C' +
    (a.x + bend) +
    ' ' +
    a.y +
    ' ' +
    (b.x - bend) +
    ' ' +
    b.y +
    ' ' +
    b.x +
    ' ' +
    b.y
  );
}
function bounds(nodes: WorkspaceNode[]) {
  const xs = nodes.map((n) => n.position.x),
    ys = nodes.map((n) => n.position.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) + WIDTH - x, h: Math.max(...ys) + HEIGHT - y };
}
function fit(nodes: WorkspaceNode[], width: number, height: number) {
  if (!nodes.length) return { x: 0, y: 0, z: 1 };
  const { x, y, w, h } = bounds(nodes);
  const z = Math.min(1, Math.max(0.08, Math.min((width - 132) / w, (height - 164) / h)));
  return { x: (width - w * z) / 2 - x * z + 24, y: (height - h * z) / 2 - y * z - 18, z };
}
function zoom(view: View, factor: number, point: Point) {
  const z = Math.min(2, Math.max(0.08, view.z * factor));
  return {
    x: point.x - ((point.x - view.x) * z) / view.z,
    y: point.y - ((point.y - view.y) * z) / view.z,
    z,
  };
}
function world(p: Point, v: View) {
  return { x: (p.x - v.x) / v.z, y: (p.y - v.y) / v.z };
}
function local(e: { clientX: number; clientY: number }, el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
type Context = { at: Point } & (
  | { mode: 'add' }
  | { mode: 'link'; from: string }
  | { mode: 'node'; id: string; element: HTMLElement }
);

function newId() {
  return crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function freePosition(nodes: WorkspaceNode[], start: Point): Point {
  let position = start;
  while (nodes.some((node) =>
    Math.abs(node.position.x - position.x) < WIDTH + 24 &&
    Math.abs(node.position.y - position.y) < HEIGHT + 24
  )) {
    position = { x: position.x + WIDTH + 80, y: position.y };
  }
  return position;
}

function resultUrl(node: WorkspaceNode) {
  const { status, outputUrl } = node.data;
  return (node.type === 'image' || node.type === 'video') &&
    status !== 'pending' && status !== 'processing' && status !== 'failed' && outputUrl;
}

interface Props {
  graph: WorkspaceData;
  catalog: Catalog;
  selected?: WorkspaceNode;
  running: boolean;
  select: (id: string) => void;
  edit: (graph: WorkspaceData) => boolean | undefined;
  run: (id: string) => void;
  syncing: boolean;
  remove: (node: WorkspaceNode) => void;
}
export function Canvas({ graph, catalog, selected, running, select, edit, remove, run, syncing }: Props) {
  const [context, setContext] = useState<Context>();
  const ref = useRef<HTMLDivElement>(null);
  const initial = useRef(graph.nodes);
  const drag = useRef<Drag>();
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [moving, setMoving] = useState<WorkspaceNode>();
  const [wire, setWire] = useState<string>();
  const [cursor, setCursor] = useState<Point>();
  const [hand, setHand] = useState(false);
  const [menu, setMenu] = useState(false);
  const [preview, setPreview] = useState<PreviewMedia>();
  const nodes = moving ? graph.nodes.map((n) => (n.id === moving.id ? moving : n)) : graph.nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  useLayoutEffect(() => {
    const el = ref.current!;
    const first = initial.current[0];
    const start = fit(initial.current, el.clientWidth, el.clientHeight);
    setView(
      first && el.clientWidth < 600 && start.z < 0.7 ? fit([first], el.clientWidth, el.clientHeight) : start
    );
    const observer = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    observer.observe(el);
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('[data-context]')) return;
      setContext(undefined);
      e.preventDefault();
      if (!drag.current)
        setView((v) => zoom(v, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0018), local(e, el)));
    };
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContext(undefined);
        setMenu(false);
        setWire(undefined);
        setMoving(undefined);
        drag.current = undefined;
      }
    };
    window.addEventListener('keydown', cancel);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', cancel);
    };
  }, []);
  const center = { x: size.w / 2, y: size.h / 2 };
  const closeMenu = useCallback(() => setContext(undefined), []);
  function reveal(position: Point) {
    const width = ref.current!.parentElement!.clientWidth;
    const w = width > 800 ? width - 328 : width;
    const keepVisible = (start: number, size: number, available: number) =>
      Math.max(12, Math.min(start, available - size * view.z - 12)) - start;
    const dx = keepVisible(position.x * view.z + view.x, WIDTH, w);
    const dy = keepVisible(position.y * view.z + view.y, HEIGHT, size.h);
    if (dx || dy) setView({ ...view, x: view.x + dx, y: view.y + dy });
  }
  function add(type: WorkspaceNodeType, context?: Context) {
    if (running) return;
    const from = context?.mode === 'link' ? context.from : undefined;
    const source = from ? byId.get(from) : undefined;
    if (from && !source) return;
    const fields = source ? linkedDefaults(source.type, type, catalog) : defaults(type, catalog);
    if (!fields) return;
    const p = world(context?.at ?? center, view);
    const start = { x: p.x - (source ? 0 : WIDTH / 2), y: p.y - HEIGHT / 2 };
    const node: WorkspaceNode = {
      id: newId(),
      type,
      name: labels[type],
      position: context ? start : freePosition(nodes, start),
      data: { prompt: '', status: 'idle', ...fields },
    };
    const next = { ...graph, nodes: [...nodes, node] };
    try {
      if (edit(from ? connect(next, from, node.id) : next) === false) return;
    } catch (e) {
      toast({ title: (e as Error).message });
      return;
    }
    setMenu(false);
    setWire(undefined);
    setHand(false);
    select(node.id);
    if (context) return reveal(node.position);
    const w = ref.current!.parentElement!.clientWidth;
    setView(fit(w < 600 ? [node] : next.nodes, w > 800 ? w - 328 : w, size.h));
  }
  function duplicate(node: WorkspaceNode) {
    if (running) return;
    const id = newId();
    const position = freePosition(nodes, { x: node.position.x + WIDTH + 36, y: node.position.y });
    if (edit(duplicateNode(graph, node, id, position)) === false) return;
    select(id);
    reveal(position);
  }
  function arrangeNodes() {
    try {
      const next = arrange(graph);
      if (edit({ ...graph, nodes: next }) !== false) setView(fit(next, size.w, size.h));
    } catch (e) {
      toast({ title: (e as Error).message });
    }
  }
  function showMedia(node: WorkspaceNode, element: HTMLElement) {
    const src = resultUrl(node);
    if (!src) return;
    const title = node.name || labels[node.type];
    if (node.type === 'video') {
      const player = element.querySelector('video');
      if (!player) return;
      player.pause();
      setPreview({ kind: 'video', src, title, player });
    } else {
      setPreview({ kind: 'image', src, title });
    }
  }
  function contextMenu(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    if (!e.currentTarget.contains(target) || target.closest('[data-tool]:not([data-empty])')) return;
    e.preventDefault();
    if (drag.current) return;
    setMenu(false);
    setWire(undefined);
    const at = local(e, e.currentTarget);
    const element = target.closest<HTMLElement>('article[data-id]');
    setContext(element?.dataset.id ? { mode: 'node', id: element.dataset.id, element, at } : { mode: 'add', at });
  }
  function wireTo(from: string, to: string) {
    setWire(undefined);
    const dest = byId.get(to);
    if (!dest || running) return;
    const config = settings(dest, catalog);
    const kind = byId.get(from)?.type;
    if (dest.type === 'video' && (kind === 'image' || kind === 'video')) {
      const spec = config.video && capabilities(config.video);
      const max =
        kind === 'image' ? spec?.refImages : config.video?.channelType === 'vividai' ? spec?.refVideos : 0;
      if (!max || references(dest, inputs(graph, to)).filter((r) => r.kind === kind).length >= max) {
        toast({
          title:
            '\u8be5\u6a21\u578b\u4e0d\u652f\u6301\u6b64\u8fde\u63a5\u6216\u5df2\u8fbe\u5230\u7d20\u6750\u4e0a\u9650',
        });
        return;
      }
    }
    if (byId.get(from)?.type === 'image' && config.model && !(config.limit || config.chat?.supportsVision)) {
      toast({ title: '\u5f53\u524d\u6a21\u578b\u4e0d\u652f\u6301\u53c2\u8003\u56fe' });
      return;
    }
    try {
      edit(connect(graph, from, to));
      select(to);
    } catch (e) {
      toast({ title: (e as Error).message });
    }
  }
  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button > 1 || drag.current) return;
    const target = e.target as HTMLElement;
    if (!e.currentTarget.contains(target)) return;
    const start = local(e, e.currentTarget);
    const output = target.closest<HTMLElement>('[data-out]')?.dataset.out;
    const input = target.closest<HTMLElement>('[data-in]')?.dataset.in;
    if (input) {
      if (wire) wireTo(wire, input);
      return;
    }
    if (output && !running) {
      if (output === wire) {
        setWire(undefined);
        return;
      }
      setCursor(world(start, view));
      setWire(output);
      drag.current = { start, view, wire: output };
    } else {
      if (target.closest('button,a,video,[data-tool]')) return;
      setMenu(false);
      setWire(undefined);
      const id = target.closest<HTMLElement>('article')?.dataset.id;
      const node = id && !hand && e.button === 0 ? byId.get(id) : undefined;
      drag.current = { start, view, node, preview: target.hasAttribute('data-preview') };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const p = local(e, e.currentTarget);
    if (wire) setCursor(world(p, view));
    if (!d || d.wire) return;
    const x = p.x - d.start.x,
      y = p.y - d.start.y;
    if (d.node) {
      if (!running && Math.hypot(x, y) > 3)
        setMoving({
          ...d.node,
          position: { x: d.node.position.x + x / view.z, y: d.node.position.y + y / view.z },
        });
    } else setView({ ...view, x: d.view.x + x, y: d.view.y + y });
  }
  function end(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    drag.current = undefined;
    setMoving(undefined);
    if (!d) return;
    if (e.type === 'pointercancel') {
      setWire(undefined);
      return;
    }
    const p = local(e, e.currentTarget);
    const click = Math.hypot(p.x - d.start.x, p.y - d.start.y) < 5;
    if (d.wire) {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const to = target?.closest<HTMLElement>('[data-in],article')?.dataset;
      const dest = to?.in || to?.id;
      if (dest && dest !== d.wire) wireTo(d.wire, dest);
      else if (!click) {
        setWire(undefined);
        if (!running && target && e.currentTarget.contains(target) && !target.closest('[data-tool],article')) {
          setMenu(false);
          setContext({ mode: 'link', at: p, from: d.wire });
        }
      }
    } else if (d.node) {
      if (moving && !running) edit({ ...graph, nodes });
      else if (click && d.preview && d.node.data.outputUrl) {
        setPreview({ kind: 'image', src: d.node.data.outputUrl, title: d.node.name || labels.image });
      } else if (click) {
        select(d.node.id);
        const w = ref.current!.parentElement!.clientWidth;
        if (w > 800 && (d.node.position.x + WIDTH) * view.z + view.x > w - 360)
          setView({ ...view, x: w - 380 - (d.node.position.x + WIDTH) * view.z });
      }
    } else if (click) select('');
  }
  const box = nodes.length ? bounds(nodes) : null;
  const map = box
    ? {
        x: Math.min(box.x, -view.x / view.z) - 70,
        y: Math.min(box.y, -view.y / view.z) - 70,
        right: Math.max(box.x + box.w, (size.w - view.x) / view.z) + 70,
        bottom: Math.max(box.y + box.h, (size.h - view.y) / view.z) + 70,
      }
    : null;
  function path(from: string, target: Point, id: string) {
    const source = byId.get(from);
    if (!source) return null;
    const p = source.position;
    return (
      <path
        key={id}
        className={source.id === selected?.id ? s.lit : undefined}
        d={curve({ x: p.x + WIDTH, y: p.y + HEIGHT / 2 }, target)}
      />
    );
  }
  function renderContext(ctx: Context) {
    const node = ctx.mode === 'node' ? byId.get(ctx.id) : undefined;
    const source = ctx.mode === 'link' ? byId.get(ctx.from) : undefined;
    const options = source ? types.filter((type) => linkedDefaults(source.type, type, catalog)) : types;
    const result = node && resultUrl(node);
    const title = node ? node.name || labels[node.type] : source ?
      '\u8fde\u63a5\u5230\u65b0\u8282\u70b9' : '\u6dfb\u52a0\u8282\u70b9';
    if ((ctx.mode === 'node' && !node) || (ctx.mode === 'link' && !source)) return null;
    return (
      <CanvasMenu at={ctx.at} title={title} close={closeMenu}>
        {node && ctx.mode === 'node' ? (
          <>
            <button role="menuitem" onClick={() => select(node.id)}>
              <Pencil size={17} />{'\u7f16\u8f91\u8282\u70b9'}
            </button>
            {node.type !== 'prompt-template' && (
              <button role="menuitem" onClick={() => { select(node.id); run(node.id); }}
                disabled={running || (node.type === 'video' && syncing) || !settings(node, catalog).model}>
                <Play size={17} />{'\u8fd0\u884c\u8282\u70b9'}
              </button>
            )}
            <button role="menuitem" disabled={running} onClick={() => duplicate(node)}>
              <Copy size={17} />{'\u590d\u5236\u8282\u70b9'}
            </button>
            {result && (
              <>
                <hr />
                <button role="menuitem" onClick={() => showMedia(node, ctx.element)}>
                  <Maximize2 size={17} />
                  {node.type === 'video' ? '\u5927\u5c4f\u9884\u89c8' : '\u67e5\u770b\u5927\u56fe'}
                </button>
                <button role="menuitem" onClick={() => {
                  const filename = (node.name || labels[node.type]) + (node.type === 'video' ? '.mp4' : '.png');
                  void downloadAsset(result, filename).catch(() => toast({ title: '\u4e0b\u8f7d\u5931\u8d25' }));
                }}>
                  <Download size={17} />{'\u4e0b\u8f7d\u7ed3\u679c'}
                </button>
              </>
            )}
            <hr />
            <button role="menuitem" disabled={running} className={s.danger} onClick={() => remove(node)}>
              <Trash2 size={17} />{'\u5220\u9664\u8282\u70b9'}
            </button>
          </>
        ) : (
          <>
            {options.map((type) => {
              const Icon = icons[type];
              return (
                <button key={type} role="menuitem" disabled={running} onClick={() => add(type, ctx)}>
                  <i data-kind={type}><Icon size={17} /></i>{labels[type]}
                </button>
              );
            })}
            {!options.length && <p>{'\u6682\u65e0\u517c\u5bb9\u7684\u4e0b\u6e38\u6a21\u578b'}</p>}
            {!source && (
              <>
                <hr />
                <button role="menuitem" disabled={running || !nodes.length} onClick={arrangeNodes}>
                  <LayoutGrid size={17} />{'\u81ea\u52a8\u6392\u5217'}
                </button>
                <button role="menuitem" disabled={!nodes.length} onClick={() => setView(fit(nodes, size.w, size.h))}>
                  <Maximize size={17} />{'\u9002\u5e94\u753b\u5e03'}
                </button>
              </>
            )}
          </>
        )}
      </CanvasMenu>
    );
  }
  function tools() {
    return types.map((type) => {
      const Icon = icons[type];
      return (
        <button key={type} disabled={running} title={labels[type]} onClick={() => add(type)}>
          <i data-kind={type}>
            <Icon size={19} />
          </i>
          <span>{labels[type]}</span>
        </button>
      );
    });
  }
  return (
    <div
      ref={ref}
      className={s.canvas}
      data-hand={hand}
      onPointerDown={down}
      onContextMenu={contextMenu}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      style={{
        backgroundPosition: view.x + 'px ' + view.y + 'px',
        backgroundSize: Math.max(10, 22 * view.z) + 'px ' + Math.max(10, 22 * view.z) + 'px',
      }}
    >
      <div
        className={s.world}
        style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')' }}
      >
        <svg className={s.wires}>
          {graph.edges.map((e) => {
            const n = byId.get(e.to);
            return n && path(e.from, { x: n.position.x, y: n.position.y + HEIGHT / 2 }, e.id);
          })}
          {wire && cursor && path(wire, cursor, 'preview')}
          {context?.mode === 'link' && path(context.from, world(context.at, view), 'link')}
        </svg>
        {nodes.map((n) => {
          const Icon = icons[n.type];
          const { data } = n;
          const { model, quality } = settings(n, catalog);
          const pending = data.status === 'pending' || data.status === 'processing';
          const content = data.chatOutput || data.templateOutput || data.prompt;
          const image = data.outputUrl || data.uploadedImages?.[0];
          const result = resultUrl(n);
          const previewLabel = n.type === 'video' ? '\u5927\u5c4f\u9884\u89c8' : '\u67e5\u770b\u5927\u56fe';
          function openPreview(event: React.MouseEvent<HTMLButtonElement>) {
            showMedia(n, event.currentTarget.parentElement!);
          }
          const active = selected?.id === n.id;
          return (
            <article
              key={n.id}
              data-id={n.id}
              data-kind={n.type}
              data-active={active}
              className={s.node}
              style={{ left: n.position.x, top: n.position.y, width: WIDTH, height: HEIGHT }}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.currentTarget === e.target) select(n.id);
              }}
            >
              <header>
                <i>
                  <Icon size={17} />
                </i>
                <strong>{n.name || labels[n.type]}</strong>
                {pending ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : data.status === 'completed' ? (
                  <Check size={17} color="#4ce4b1" />
                ) : data.status === 'failed' ? (
                  <AlertCircle size={16} color="#ff9185" />
                ) : null}
                <button title={'\u5220\u9664\u8282\u70b9'} disabled={running} onClick={() => remove(n)}>
                  <Trash2 size={15} />
                </button>
              </header>
              <div className={s.preview}>
                {data.status === 'failed' ? (
                  <p className={s.error}>{data.errorMessage || '\u751f\u6210\u5931\u8d25'}</p>
                ) : n.type === 'video' && data.outputUrl ? (
                  <video key={data.outputUrl} src={data.outputUrl} controls preload="metadata" playsInline />
                ) : image ? (
                  <img alt="" src={image} draggable={false} data-preview={result ? '' : undefined} />
                ) : content ? (
                  <p>{content}</p>
                ) : (
                  <div>
                    <Icon size={32} strokeWidth={1.4} />
                    {n.type === 'prompt-template'
                      ? '\u70b9\u51fb\u7f16\u8f91\u63d0\u793a\u8bcd'
                      : n.type === 'chat'
                        ? '\u8f93\u5165\u5bf9\u8bdd\u5185\u5bb9'
                        : '\u70b9\u51fb\u8bbe\u7f6e\u751f\u6210\u53c2\u6570'}
                  </div>
                )}
                {pending && (
                  <div className={s.pending}>
                    <Loader2 className="animate-spin" size={23} />
                    {'\u751f\u6210\u4e2d\u2026'}
                  </div>
                )}
                {result && n.type === 'video' && !hand && (
                  <button
                    className={s.videoSurface}
                    tabIndex={-1}
                    aria-label={previewLabel}
                    onClick={openPreview}
                  />
                )}
                {result && (
                  <button
                    className={s.expand}
                    title={previewLabel}
                    onClick={openPreview}
                  >
                    <Maximize2 size={15} />
                  </button>
                )}
                {data.outputUrl && !pending && (
                  <a title={'\u4e0b\u8f7d'} download href={data.outputUrl} target="_blank" rel="noreferrer">
                    <Download size={15} />
                  </a>
                )}
              </div>
              <footer>
                <span>
                  {n.type === 'prompt-template'
                    ? (data.templateOutput?.length || 0) + ' \u5b57'
                    : model?.name || '\u8bf7\u9009\u62e9\u6a21\u578b'}
                </span>
                {data.status === 'idle' && (data.outputUrl || data.chatOutput) ? (
                  <small>{'\u4e0a\u6b21\u7ed3\u679c'}</small>
                ) : (
                  <small>
                    {[
                      data.aspectRatio === 'landscape'
                        ? '16:9'
                        : data.aspectRatio === 'portrait'
                          ? '9:16'
                          : data.aspectRatio,
                      quality || data.imageSize,
                      data.duration,
                    ]
                      .filter(Boolean)
                      .join(' \u00b7 ')}
                  </small>
                )}
              </footer>
              {n.type !== 'prompt-template' && (
                <button
                  className={s.port}
                  data-in={n.id}
                  title={'\u8f93\u5165'}
                  disabled={running}
                  onClick={(e) => {
                    if (e.detail === 0 && wire) wireTo(wire, n.id);
                  }}
                />
              )}
              {
                <button
                  className={s.port}
                  data-out={n.id}
                  title={'\u8f93\u51fa'}
                  disabled={running}
                  onClick={(e) => {
                    if (e.detail === 0) setWire(n.id);
                  }}
                />
              }
            </article>
          );
        })}
      </div>
      {preview && <MediaPreview media={preview} onClose={() => setPreview(undefined)} />}
      {!nodes.length && (
        <div className={s.empty} data-tool="" data-empty="">
          <div className={s.symbol}>
            <Workflow size={36} />
          </div>
          <strong>{'\u6dfb\u52a0\u7b2c\u4e00\u4e2a\u8282\u70b9'}</strong>
          <p>
            {
              '\u4ece\u63d0\u793a\u8bcd\u5f00\u59cb\uff0c\u8fde\u63a5\u56fe\u7247\u3001\u89c6\u9891\u6216 AI \u5bf9\u8bdd'
            }
          </p>
          <div>{tools()}</div>
        </div>
      )}
      <div className={s.rail} data-tool="">
        <button title={'\u9009\u62e9'} aria-pressed={!hand} onClick={() => setHand(false)}>
          <MousePointer2 size={19} />
        </button>
        <button title={'\u5e73\u79fb'} aria-pressed={hand} onClick={() => setHand(true)}>
          <Hand size={19} />
        </button>
        <hr />
        <button
          title={'\u6dfb\u52a0\u8282\u70b9'}
          className={s.add}
          disabled={running}
          onClick={() => setMenu(!menu)}
        >
          <Plus size={21} />
        </button>
        {tools()}
        {menu && <div className={s.menu}>{tools()}</div>}
      </div>
      <div className={s.zoom} data-tool="">
        <button title={'\u7f29\u5c0f'} onClick={() => setView(zoom(view, 0.85, center))}>
          <Minus size={16} />
        </button>
        <button title={'\u91cd\u7f6e\u7f29\u653e'} onClick={() => setView(zoom(view, 1 / view.z, center))}>
          {Math.round(view.z * 100)}%
        </button>
        <button title={'\u653e\u5927'} onClick={() => setView(zoom(view, 1 / 0.85, center))}>
          <Plus size={16} />
        </button>
        <span className={s.divider} />
        <button title={'\u9002\u5e94\u753b\u5e03'} onClick={() => setView(fit(nodes, size.w, size.h))}>
          <Maximize size={16} />
        </button>
        <button
          title={'\u81ea\u52a8\u6392\u5217'}
          disabled={running || !nodes.length}
          onClick={arrangeNodes}
        >
          <LayoutGrid size={16} />
          <span>{'\u81ea\u52a8\u6392\u5217'}</span>
        </button>
      </div>
      {context && renderContext(context)}
      {map && (
        <svg
          className={s.map}
          data-tool=""
          viewBox={[map.x, map.y, map.right - map.x, map.bottom - map.y].join(' ')}
          onClick={(e) => {
            const matrix = e.currentTarget.getScreenCTM();
            if (!matrix) return;
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
            setView({ ...view, x: center.x - p.x * view.z, y: center.y - p.y * view.z });
          }}
        >
          {nodes.map((n) => (
            <rect
              key={n.id}
              x={n.position.x}
              y={n.position.y}
              width={WIDTH}
              height={HEIGHT}
              rx="14"
              fill={n.id === selected?.id ? '#23b9fa' : '#476882'}
            />
          ))}
          <rect
            x={-view.x / view.z}
            y={-view.y / view.z}
            width={size.w / view.z}
            height={size.h / view.z}
            stroke="#409bd8"
            vectorEffect="non-scaling-stroke"
            fill="#38bdf812"
          />
        </svg>
      )}
    </div>
  );
}
