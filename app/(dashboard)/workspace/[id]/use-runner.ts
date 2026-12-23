import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchGenerationSubmit, pollGenerationTask } from '@/lib/generation-client';
import { mediaIssue, references, videoPayload } from './video-references';
import type { Ticket } from '@/lib/vivid-reference-uploads';
import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';
import { toast } from '@/components/ui/toaster';
import type { WorkspaceData, WorkspaceNode } from '@/types';
import { inputs, invalidate, ordered, settings, type Catalog, type Fields } from './graph';
import type { useProject } from './use-project';

function requestData(node: WorkspaceNode, graph: WorkspaceData, catalog: Catalog) {
  const { data } = node;
  const sources = inputs(graph, node.id);
  const inherited = sources
    .map((n) => (n.type === 'chat' ? n.data.chatOutput : n.data.templateOutput))
    .filter(Boolean)
    .join('\n');
  const prompt =
    node.type === 'chat'
      ? [inherited, data.prompt.trim()].filter(Boolean).join('\n\n')
      : data.prompt.trim() || inherited;
  const linked = sources
    .filter((n) => n.type === 'image')
    .map((n) => n.data.outputUrl)
    .filter((v): v is string => !!v);
  const images = linked.length ? linked : data.uploadedImages || [];
  const config = settings(node, catalog, sources);
  return { ...config, prompt, images };
}

async function submit(
  node: WorkspaceNode,
  graph: WorkspaceData,
  catalog: Catalog,
  signal: AbortSignal,
  id: string,
  tickets: Map<string, Ticket>,
  report: (key: string, p: number) => void
): Promise<Partial<Fields>> {
  const { data } = node;
  const { chat, video, image, prompt, images, quality, duration, price } = requestData(node, graph, catalog);
  const headers = { 'Content-Type': 'application/json' };
  if (chat) {
    const res = await fetch('/api/chat/workspace', {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({ modelId: chat.id, prompt, images }),
    });
    const body = await res.json();
    if (!res.ok || !body.data?.content) throw new Error(body.error || '\u5bf9\u8bdd\u5931\u8d25');
    return {
      status: 'completed',
      chatOutput: body.data.content,
      chatMessages: [
        ...(data.chatMessages || []),
        { role: 'user', content: prompt },
        { role: 'assistant', content: body.data.content },
      ],
    };
  }
  let payload;
  if (image) {
    payload = {
      modelId: image.id,
      prompt,
      aspectRatio: data.aspectRatio || image.defaultAspectRatio,
      imageSize: image.features.imageSize ? data.imageSize : undefined,
      referenceImages: images,
    };
  } else if (video) {
    payload = await videoPayload(
      id,
      node,
      inputs(graph, node.id),
      video,
      prompt,
      quality,
      duration,
      price,
      signal,
      tickets,
      report
    );
  } else throw new Error('\u8bf7\u9009\u62e9\u6a21\u578b');
  const res = await fetchGenerationSubmit(image ? '/api/generate/image' : '/api/generate/sora', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });
  const body = await res.json();
  if (!res.ok || !body.data?.id) throw new Error(body.error || '\u63d0\u4ea4\u5931\u8d25');
  return { generationId: body.data.id, status: 'processing' };
}

function busy(n: WorkspaceNode) {
  return n.data.status === 'pending' || n.data.status === 'processing';
}
function reusable(n: WorkspaceNode) {
  return n.data.status === 'completed' && !!(n.type === 'chat' ? n.data.chatOutput : n.data.outputUrl);
}

export function useRunner(
  id: string,
  doc: ReturnType<typeof useProject>,
  catalog: Catalog,
  select: (id: string) => void
) {
  const { current, change, save, checkpoint } = doc;
  const { refreshBalance, checkBalance } = useRecharge();
  const [running, setRunning] = useState(() => current.current.data.nodes.some(busy));
  const lock = useRef(false);
  const tickets = useRef(new Map<string, Ticket>());
  const [progress, setProgress] = useState<Record<string, number>>({});
  const controller = useRef<AbortController | null>(null);
  const patch = useCallback(
    (id: string, data: Partial<Fields>) => {
      const p = current.current;
      const nodes = p.data.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...data } } : n));
      change({ ...p, data: { ...p.data, nodes } }, 'runtime');
    },
    [change, current]
  );

  const poll = useCallback(
    async (node: WorkspaceNode, taskId: string, signal: AbortSignal) => {
      let success = false;
      await pollGenerationTask({
        taskId,
        taskPrompt: node.data.prompt,
        taskType: node.type === 'image' ? 'image' : 'video',
        signal,
        onProgress: () => {},
        onCompleted: (_, payload) => {
          if (signal.aborted) return;
          success = true;
          patch(node.id, {
            status: 'completed',
            outputType: node.type === 'image' ? 'image' : 'video',
            outputUrl: payload.url,
            revisedPrompt: payload.params?.revised_prompt,
            errorMessage: undefined,
          });
        },
      onFailed: (message, payload) => {
        if (signal.aborted) return;
        patch(node.id, payload
          ? { status: 'failed', errorMessage: message }
          : { status: 'processing', generationId: taskId, errorMessage: '\u67e5\u8be2\u4e2d\u65ad\uff0c\u91cd\u65b0\u6253\u5f00\u5de5\u4f5c\u6d41\u53ef\u7ee7\u7eed\u67e5\u8be2' });
        },
        onTimeout: () => {
          if (!signal.aborted)
            patch(node.id, {
              status: 'processing',
              errorMessage:
                '\u7b49\u5f85\u8d85\u65f6\uff0c\u91cd\u65b0\u6253\u5f00\u5de5\u4f5c\u6d41\u53ef\u7ee7\u7eed\u67e5\u8be2',
            });
        },
      });
      if (!signal.aborted) await save();
      return success;
    },
    [patch, save]
  );

  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    const pending = current.current.data.nodes.filter(busy);
    if (pending.length) {
      lock.current = true;
      Promise.allSettled(
        pending.map(async (n) => {
          if (n.data.generationId && n.type !== 'chat') await poll(n, n.data.generationId, abort.signal);
          else if (!abort.signal.aborted)
            patch(n.id, {
              status: 'failed',
              errorMessage: '\u63d0\u4ea4\u4e2d\u65ad\uff0c\u8bf7\u5148\u6838\u5bf9\u5386\u53f2\u8bb0\u5f55',
            });
        })
      ).then(() => {
        if (!abort.signal.aborted) {
          lock.current = false;
          setRunning(false);
        }
      });
    }
    return () => abort.abort();
  }, [current, patch, poll]);

  async function run(target?: string) {
    if (lock.current || !controller.current) return;
    const { signal } = controller.current;
    const graph = current.current.data;
    let active: WorkspaceNode | undefined;
    try {
      const plan = ordered(graph, target).filter(
        (n) => n.type === 'prompt-template' || n.id === target || !reusable(n)
      );
      let cost = 0;
      for (const node of plan) {
        const { model, price, image, chat, limit, prompt, images, video } = requestData(node, graph, catalog);
        const upstream = inputs(graph, node.id);
        const linked = upstream.filter((n) => n.type === 'image').length;
        let error = '';
        if (node.type === 'prompt-template') {
          if (!node.data.templateOutput?.trim()) error = '\u8bf7\u586b\u5199\u63d0\u793a\u8bcd';
        } else if (busy(node))
          error =
            '\u4efb\u52a1\u4ecd\u5728\u5904\u7406\u4e2d\uff0c\u8bf7\u91cd\u65b0\u6253\u5f00\u5de5\u4f5c\u6d41\u67e5\u8be2';
        else if (!model || price === undefined)
          error = '\u8bf7\u9009\u62e9\u53ef\u7528\u6a21\u578b\u548c\u53c2\u6570';
        else if (video) {
          const refs = references(node, upstream);
          error = mediaIssue(video, refs, prompt);
          if (
            !error &&
            !prompt &&
            !upstream.some((n) => n.type === 'chat' || n.type === 'prompt-template') &&
            (video.channelType === 'vividai' || !refs.length)
          )
            error = '\u8bf7\u586b\u5199\u63d0\u793a\u8bcd\u6216\u6dfb\u52a0\u7d20\u6750';
        } else if (!prompt && !image?.allowEmptyPrompt && !upstream.some((n) => n.type !== 'image'))
          error = '\u8bf7\u586b\u5199\u63d0\u793a\u8bcd';
        else if (chat ? linked && !chat.supportsVision : (linked || images.length) > limit)
          error = '\u5f53\u524d\u6a21\u578b\u4e0d\u652f\u6301\u8fd9\u4e9b\u53c2\u8003\u56fe';
        else if (image?.requiresReferenceImage && !linked && !images.length)
          error = '\u8bf7\u6dfb\u52a0\u53c2\u8003\u56fe';
        if (error) {
          select(node.id);
          throw new Error(node.name + ' \u00b7 ' + error);
        }
        cost += price ?? 0;
      }
      const jobs = plan.filter((n) => n.type !== 'prompt-template');
      if (!jobs.length) {
        toast({ title: '\u6ca1\u6709\u5f85\u8fd0\u884c\u7684\u8282\u70b9' });
        return;
      }
      if (!checkBalance(cost)) return;
      lock.current = true;
      setRunning(true);
      if (!(await save()) || signal.aborted) return;
      checkpoint();
      for (const node of jobs) {
        if (signal.aborted) return;
        active = node;
        const p = current.current;
        change({ ...p, data: invalidate(p.data, node.id) }, 'runtime');
        patch(node.id, { status: 'pending', generationId: undefined, errorMessage: undefined });
        setProgress({});
        const fields = await submit(
          node,
          current.current.data,
          catalog,
          signal,
          id,
          tickets.current,
          (key, p) => {
            if (!signal.aborted) setProgress((old) => ({ ...old, [node.id + ':' + key]: p }));
          }
        );
        setProgress({});
        if (signal.aborted) return;
        patch(node.id, fields);
        active = undefined;
        refreshBalance();
        const persisted = await save();
        if (fields.generationId && !(await poll(node, fields.generationId, signal))) {
          if (!signal.aborted) select(node.id);
          return;
        }
        if (!persisted || !(await save())) return;
      }
      if (!signal.aborted) toast({ title: '\u8fd0\u884c\u5b8c\u6210' });
    } catch (e) {
      if (signal.aborted) return;
      const message = e instanceof Error ? e.message : '\u8fd0\u884c\u5931\u8d25';
      if (active) {
        patch(active.id, { status: 'failed', errorMessage: message });
        select(active.id);
      }
      toast({ title: message });
    } finally {
      lock.current = false;
      if (!signal.aborted) setRunning(false);
    }
  }
  return { running, run, progress };
}
