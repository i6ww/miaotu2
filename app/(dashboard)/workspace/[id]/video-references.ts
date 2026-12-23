import type { SafeVideoModel, WorkspaceReference as Ref, WorkspaceNode, WorkspaceData } from '@/types';
import {
  videoReferenceLimit,
  videoReferenceSeconds,
  referenceSizeBytes,
  videoReferenceMime,
  referenceKind,
  type VideoReferenceKind as Kind,
  type VideoCapabilities,
} from '@/lib/vivid-video-capabilities';
import {
  labelReferences,
  remapReferences,
  vividPromptLengthIssue,
  vividReferenceIssue,
} from '@/lib/vivid-video-mentions';
import { prepareReferences, uploadReference, type Ticket } from '@/lib/vivid-reference-uploads';
import { compressImageToWebP, fileToBase64 } from '@/lib/image-compression';

export const names = { image: '\u56fe\u7247', video: '\u89c6\u9891', audio: '\u97f3\u9891' };
export const kinds = Object.keys(names) as Kind[];

export function capabilities(model: SafeVideoModel): VideoCapabilities {
  const mini = model.channelType === 'minimax-h3';
  if (model.channelType === 'vividai' && model.features.vividai) return model.features.vividai;
  return {
    qualities: [],
    durations: [],
    refImages: model.features.imageToVideo ? (mini ? 9 : Number.POSITIVE_INFINITY) : 0,
    refVideos: mini ? 3 : 0,
    refAudios: mini ? 3 : 0,
  };
}

export function references(node: WorkspaceNode, sources: WorkspaceNode[]): Ref[] {
  const media = sources.filter((s) => s.type === 'image' || s.type === 'video');
  const current =
    node.data.videoReferences ??
    (node.data.uploadedImages || []).map(
      (url, i): Ref => ({ kind: 'image', key: 'legacy-' + i, name: '\u56fe\u7247 ' + (i + 1), url })
    );
  const list = current.filter((r) => !r.sourceId || media.some((n) => n.id === r.sourceId));
  for (const n of media) {
    if (!list.some((r) => r.sourceId === n.id))
      list.push({
        key: 'node-' + n.id,
        kind: n.type === 'image' ? 'image' : 'video',
        sourceId: n.id,
        name: n.name,
      });
  }
  return list;
}

export function remapNode(node: WorkspaceNode, before: Ref[], after: Ref[]) {
  const result = remapReferences(before, after, node.data.prompt);
  if (result.prompt === undefined)
    throw new Error('\u8bf7\u5148\u4ece\u63d0\u793a\u8bcd\u4e2d\u79fb\u9664 ' + result.blocked);
  return {
    ...node,
    data: { ...node.data, prompt: result.prompt, videoReferences: after, uploadedImages: undefined },
  };
}

export function syncReferences(prev: WorkspaceData, next: WorkspaceData) {
  const incoming = (graph: WorkspaceData, id: string) =>
    graph.edges
      .filter((e) => e.to === id)
      .map((e) => graph.nodes.find((n) => n.id === e.from))
      .filter((n): n is WorkspaceNode => !!n);
  return {
    ...next,
    nodes: next.nodes.map((node) => {
      if (node.type !== 'video') return node;
      const old = prev.nodes.find((n) => n.id === node.id);
      if (!old) return node;
      const before = references(old, incoming(prev, node.id));
      const after = references(
        { ...node, data: { ...node.data, videoReferences: before } },
        incoming(next, node.id)
      );
      if (before.length === after.length && before.every((r, i) => r === after[i])) return node;
      return remapNode(node, before, after);
    }),
  };
}

export function mediaIssue(model: SafeVideoModel, refs: Ref[], prompt: string) {
  const spec = capabilities(model);
  const mini = model.channelType === 'minimax-h3';
  if (mini && refs.length > 12) return '\u53c2\u8003\u7d20\u6750\u5408\u8ba1\u6700\u591a 12 \u4e2a';
  for (const kind of kinds) {
    const group = refs.filter((r) => r.kind === kind);
    const max = videoReferenceLimit(spec, kind);
    if (group.length > max)
      return max
        ? names[kind] + '\u6700\u591a ' + max + ' \u4e2a'
        : '\u5f53\u524d\u6a21\u578b\u4e0d\u652f\u6301\u53c2\u8003' + names[kind];
    const limit = videoReferenceSeconds(spec, kind);
    if (limit && group.reduce((sum, r) => sum + (r.seconds || 0), 0) > limit)
      return names[kind] + '\u7d2f\u8ba1\u65f6\u957f\u4e0d\u80fd\u8d85\u8fc7 ' + limit + ' \u79d2';
  }
  if (model.channelType === 'vividai') {
    if (refs.some((r) => r.kind !== 'image' && r.url))
      return '\u8bf7\u79fb\u9664\u5916\u90e8\u94fe\u63a5\u5e76\u4e0a\u4f20\u672c\u5730\u7d20\u6750';
    return vividPromptLengthIssue(prompt) || vividReferenceIssue(prompt, labelReferences(refs));
  }
  if (mini && refs.some((r) => r.kind !== 'image' && !r.url))
    return '\u8bf7\u79fb\u9664\u539f\u6a21\u578b\u97f3\u89c6\u9891\u5e76\u91cd\u65b0\u4e0a\u4f20';
  return '';
}

export function assetUrl(id: string, ref: Ref, sources: WorkspaceNode[]) {
  if (ref.sourceId) return sources.find((n) => n.id === ref.sourceId)?.data.outputUrl || '';
  return (
    ref.url || '/api/workspaces/' + encodeURIComponent(id) + '/references?key=' + encodeURIComponent(ref.key)
  );
}

export async function storeReference(
  id: string,
  model: SafeVideoModel,
  file: File,
  kind: Kind,
  signal: AbortSignal
): Promise<Ref> {
  const mime = videoReferenceMime(file.type, file.name);
  const mini = model.channelType === 'minimax-h3' && kind !== 'image';
  const max = mini
    ? (kind === 'video' ? 200 : 50) * 1024 * 1024
    : model.channelType !== 'vividai'
      ? 15 * 1024 * 1024
      : referenceSizeBytes(kind);
  if (!file.size || file.size > max)
    throw new Error(
      file.name + ' \u00b7 \u6587\u4ef6\u4e3a\u7a7a\u6216\u8d85\u8fc7 ' + max / 1024 / 1024 + ' MB'
    );
  if (mini) {
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    const res = await fetch('/api/generate/sora/reference-media', { method: 'POST', body: form, signal });
    const body = await res.json();
    if (!res.ok || !body.data?.url) throw new Error(body.error || '\u4e0a\u4f20\u5931\u8d25');
    return {
      kind,
      key: body.data.url,
      url: body.data.url,
      name: file.name,
      mime,
      seconds: body.data.durationSeconds,
    };
  }
  if (referenceKind(mime) !== kind) throw new Error(file.name + ' \u00b7 \u683c\u5f0f\u4e0d\u652f\u6301');
  const res = await fetch('/api/workspaces/' + encodeURIComponent(id) + '/references', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': mime },
    signal,
  });
  const body = await res.json();
  if (!res.ok || !body.data?.key) throw new Error(body.error || '\u4fdd\u5b58\u7d20\u6750\u5931\u8d25');
  return { ...body.data, name: file.name };
}

async function loadFile(id: string, ref: Ref, sources: WorkspaceNode[], signal: AbortSignal) {
  const url = assetUrl(id, ref, sources);
  if (!url) throw new Error(ref.name + ' \u00b7 \u4e0a\u6e38\u7d20\u6750\u672a\u751f\u6210');
  const res = await fetch(url, { signal });
  if (!res.ok)
    throw new Error(
      ref.name + ' \u00b7 \u65e0\u6cd5\u8bfb\u53d6\u7d20\u6750\uff0c\u8bf7\u91cd\u65b0\u4e0a\u4f20'
    );
  const blob = await res.blob();
  return new File([blob], ref.name, { type: ref.mime || blob.type });
}

export async function videoPayload(
  id: string,
  node: WorkspaceNode,
  sources: WorkspaceNode[],
  video: SafeVideoModel,
  prompt: string,
  quality: string | undefined,
  duration: string | undefined,
  price: number | undefined,
  signal: AbortSignal,
  tickets: Map<string, Ticket>,
  report: (key: string, percent: number) => void
) {
  const refs = references(node, sources);
  const issue = mediaIssue(video, refs, prompt);
  if (issue) throw new Error(issue);
  const aspectRatio = node.data.aspectRatio || video.defaultAspectRatio;
  const base = { modelId: video.id, aspectRatio, duration, prompt };
  if (video.channelType === 'vividai') {
    const assets = refs.map((ref) => ({
      ref,
      url: JSON.stringify([
        video.id,
        node.id,
        ref.key,
        ref.sourceId
          ? sources.find((n) => n.id === ref.sourceId)?.data.generationId || assetUrl(id, ref, sources)
          : '',
      ]),
    }));
    let failure: Error | undefined;
    const receipts = await prepareReferences(
      assets,
      tickets,
      async ({ ref, url }) => {
        try {
          report(ref.key, 0);
          const file = await loadFile(id, ref, sources, signal);
          const mime = videoReferenceMime(file.type, file.name);
          if (referenceKind(mime) !== ref.kind || file.size > referenceSizeBytes(ref.kind))
            throw new Error(
              '\u7d20\u6750\u683c\u5f0f\u6216\u5927\u5c0f\u4e0d\u7b26\u5408\u6a21\u578b\u8981\u6c42'
            );
          const ticket = await uploadReference(video.id, { file, kind: ref.kind, mime, url }, signal, (p) =>
            report(ref.key, p)
          );
          report(ref.key, 100);
          return ticket;
        } catch (err) {
          report(ref.key, -1);
          failure = new Error(ref.name + ' \u00b7 ' + (err as Error).message);
          throw failure;
        }
      },
      signal
    ).catch((error) => {
      throw failure || error;
    });
    return {
      ...base,
      model: video.apiModel,
      vividReceipts: receipts,
      vividQuality: quality,
      quotedVideoCost: price,
    };
  }
  const files = [];
  const images = refs.filter((r) => r.kind === 'image');
  let referenceImageUrl: string | undefined;
  for (const ref of images) {
    if (images.length === 1 && ref.sourceId) {
      referenceImageUrl = assetUrl(id, ref, sources);
      if (!referenceImageUrl) throw new Error('\u4e0a\u6e38\u56fe\u7247\u672a\u751f\u6210');
      continue;
    }
    const file = await loadFile(id, ref, sources, signal);
    const compressed = await compressImageToWebP(file).catch(() => file);
    files.push({ mimeType: compressed.type, data: await fileToBase64(compressed) });
  }
  const urls = (kind: Kind) => refs.filter((r) => r.kind === kind).map((r) => r.url);
  return {
    ...base,
    model: 'sora2-' + aspectRatio + '-' + duration,
    files,
    referenceImageUrl,
    referenceVideoUrls: urls('video'),
    referenceAudioUrls: urls('audio'),
  };
}
