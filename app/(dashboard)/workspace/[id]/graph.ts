import type {
  WorkspaceData,
  WorkspaceNode,
  WorkspaceNodeType,
  SafeImageModel,
  SafeVideoModel,
  ChatModel,
  CharacterCard,
} from '@/types';
import { capabilities, references } from './video-references';
import { videoQuote } from '@/lib/video-quality-pricing';

export type Point = WorkspaceNode['position'];
export type Fields = WorkspaceNode['data'];
export interface Catalog {
  image: SafeImageModel[];
  video: SafeVideoModel[];
  chat: ChatModel[];
  cards: CharacterCard[];
  templates: { id: string; name: string; content: string }[];
}

export const labels = {
  'prompt-template': '\u63d0\u793a\u8bcd',
  chat: 'AI \u5bf9\u8bdd',
  image: '\u56fe\u7247\u751f\u6210',
  video: '\u89c6\u9891\u751f\u6210',
};
export const WIDTH = 262;
export const HEIGHT = 248;

export function inputs(graph: WorkspaceData, id: string) {
  const ids = new Set(graph.edges.filter((e) => e.to === id).map((e) => e.from));
  return graph.nodes.filter((n) => ids.has(n.id));
}

export function ordered(graph: WorkspaceData, target?: string) {
  const done = new Set<string>();
  const stack = new Set<string>();
  const result: WorkspaceNode[] = [];
  function visit(node: WorkspaceNode) {
    if (done.has(node.id)) return;
    if (stack.has(node.id))
      throw new Error(
        '\u8fde\u7ebf\u5f62\u6210\u4e86\u5faa\u73af\uff0c\u8bf7\u5148\u65ad\u5f00\u5176\u4e2d\u4e00\u6761'
      );
    stack.add(node.id);
    inputs(graph, node.id).forEach(visit);
    stack.delete(node.id);
    done.add(node.id);
    result.push(node);
  }
  graph.nodes.filter((n) => !target || n.id === target).forEach(visit);
  return result;
}

export function compatibleTypes(from: WorkspaceNodeType, to: WorkspaceNodeType) {
  return to !== 'prompt-template' && (from !== 'video' || to === 'video') && !(from === 'chat' && to === 'chat');
}

// Pick the first compatible model in the same order as the inspector.
export function linkedDefaults(from: WorkspaceNodeType, to: WorkspaceNodeType, catalog: Catalog) {
  if (!compatibleTypes(from, to)) return;
  if (from === 'prompt-template' || from === 'chat') return defaults(to, catalog);
  if (to === 'video') {
    const model = catalog.video.find((m) =>
      from === 'image' ? capabilities(m).refImages > 0 :
        m.channelType === 'vividai' && capabilities(m).refVideos > 0
    );
    if (model) return defaults(to, catalog, model.id);
  } else if (to === 'image') {
    const model = catalog.image.find((m) => m.features.imageToImage);
    if (model) return defaults(to, catalog, model.id);
  } else if (to === 'chat') {
    const model = catalog.chat.find((m) => m.supportsVision);
    if (model) return defaults(to, catalog, model.id);
  }
}

export function duplicateNode(graph: WorkspaceData, source: WorkspaceNode, id: string, position: Point) {
  const data = { ...source.data, status: 'idle' as const };
  delete data.generationId;
  delete data.errorMessage;
  delete data.outputUrl;
  delete data.outputType;
  delete data.revisedPrompt;
  delete data.chatMessages;
  delete data.chatOutput;
  const copy = { ...source, id, position, data };
  const incoming = graph.edges.filter((e) => e.to === source.id).map((e) => ({
    id: e.from + '-' + id, from: e.from, to: id,
  }));
  return { ...graph, nodes: [...graph.nodes, copy], edges: [...graph.edges, ...incoming] };
}

export function connect(graph: WorkspaceData, from: string, to: string) {
  const source = graph.nodes.find((n) => n.id === from);
  const dest = graph.nodes.find((n) => n.id === to);
  if (!source || !dest || from === to || !compatibleTypes(source.type, dest.type))
    throw new Error('\u4e0d\u652f\u6301\u6b64\u8fde\u63a5');
  if (graph.edges.some((e) => e.from === from && e.to === to)) return graph;
  const multiple =
    (dest.type === 'chat' && source.type === 'image') ||
    (dest.type === 'video' && ['image', 'video'].includes(source.type));
  const edges = graph.edges.filter((e) => {
    if (e.to !== to || multiple) return true;
    const existing = graph.nodes.find((n) => n.id === e.from);
    return existing?.type === 'video' || (existing?.type === 'image') !== (source.type === 'image');
  });
  edges.push({ id: from + '-' + to, from, to });
  const next = { ...graph, edges };
  ordered(next, to);
  return invalidate(next, to);
}

export function invalidate(graph: WorkspaceData, id: string) {
  const affected = new Set([id]);
  affected.forEach((source) => {
    for (const e of graph.edges) if (e.from === source) affected.add(e.to);
  });
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      affected.has(n.id) && n.data.status !== 'idle'
        ? {
            ...n,
            data: { ...n.data, status: 'idle' as const, errorMessage: undefined, generationId: undefined },
          }
        : n
    ),
  };
}

export function arrange(graph: WorkspaceData) {
  const layers = new Map<string, number>();
  const columns: WorkspaceNode[][] = [];
  for (const node of ordered(graph)) {
    const depth = Math.max(0, ...inputs(graph, node.id).map((n) => 1 + (layers.get(n.id) ?? 0)));
    layers.set(node.id, depth);
    (columns[depth] ??= []).push(node);
  }
  return graph.nodes.map((n) => {
    const depth = layers.get(n.id)!;
    const column = columns[depth];
    return {
      ...n,
      position: { x: depth * (WIDTH + 96), y: (column.indexOf(n) - (column.length - 1) / 2) * (HEIGHT + 56) },
    };
  });
}

export function settings(node: WorkspaceNode, catalog: Catalog, sources: WorkspaceNode[] = []) {
  const { type, data } = node;
  const image = type === 'image' ? catalog.image.find((m) => m.id === data.modelId) : undefined;
  const video = type === 'video' ? catalog.video.find((m) => m.id === data.modelId) : undefined;
  const chat = type === 'chat' ? catalog.chat.find((m) => m.id === data.chatModelId) : undefined;
  const model = image || video || chat;
  const qualities = video?.features.vividai?.qualities ?? [];
  const quality = qualities.includes(data.imageSize ?? '') ? data.imageSize : qualities[0];
  const allowed = video?.features.vividai?.durations;
  const durations =
    video?.durations.filter((d) => !allowed?.length || allowed.includes(Number(d.value.replace(/s$/, '')))) ||
    [];
  const duration =
    durations.find((d) => d.value === (data.duration || video?.defaultDuration))?.value ||
    durations[0]?.value;
  const extra =
    video?.channelType === 'minimax-h3'
      ? Math.max(0, references(node, sources).filter((r) => r.kind === 'image').length - 5) * 10
      : 0;
  const quote = video ? videoQuote(video, quality, duration) : undefined;
  const price = video
    ? quote === undefined
      ? undefined
      : quote + extra
    : (image?.costPerGeneration ?? chat?.costPerMessage);
  const limit = image?.features.imageToImage
    ? image.features.multipleImages
      ? 10
      : 1
    : video
      ? capabilities(video).refImages
      : 0;
  return { image, video, chat, model, qualities, quality, duration, durations, price, extra, limit };
}

export function defaults(type: WorkspaceNodeType, catalog: Catalog, id?: string): Partial<Fields> {
  if (type === 'prompt-template') return {};
  if (type === 'chat') return { chatModelId: id || catalog.chat[0]?.id };
  const models = catalog[type];
  const model = models.find((m) => m.id === id) || models[0];
  if (!model) return {};
  return {
    modelId: model.id,
    aspectRatio: model.defaultAspectRatio,
    ...('durations' in model
      ? { duration: model.defaultDuration, imageSize: model.features.vividai?.qualities[0] }
      : { imageSize: model.defaultImageSize }),
  };
}
