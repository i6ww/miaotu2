import { useEffect, useState } from 'react';
import type { VideoCapabilities } from '@/lib/vivid-video-capabilities';
import type { WorkspaceNode } from '@/types';
import type { Catalog } from './graph';

export function useVideoCatalog(catalog: Catalog, nodes: WorkspaceNode[]) {
  const [specs, setSpecs] = useState<Record<string, VideoCapabilities>>({});
  const [failed, setFailed] = useState<string[]>([]);

  const required = Array.from(
    new Set(nodes.filter((n) => n.type === 'video').map((n) => n.data.modelId))
  ).filter((id) => catalog.video.some((m) => m.id === id && m.channelType === 'vividai'));
  const missing = JSON.stringify(required.filter((id) => id && !specs[id] && !failed.includes(id)));
  useEffect(() => {
    const controller = new AbortController();
    const ids: string[] = JSON.parse(missing);
    if (!ids.length) return;
    Promise.allSettled(
      ids.map(async (id) => {
        const res = await fetch('/api/generate/vivid-video/references?modelId=' + encodeURIComponent(id), {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) throw new Error();
        const spec: VideoCapabilities = await res.json();
        if (!Array.isArray(spec.qualities) || !Array.isArray(spec.durations)) throw new Error();
        return spec;
      })
    ).then((results) => {
      if (controller.signal.aborted) return;
      const next: Record<string, VideoCapabilities> = {};
      const errors: string[] = [];
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') next[ids[i]] = r.value;
        else errors.push(ids[i]);
      });
      setSpecs((old) => ({ ...old, ...next }));
      if (errors.length) setFailed((old) => old.concat(errors));
    });
    return () => controller.abort();
  }, [missing]);
  const video = catalog.video.map((model) => {
    const spec = specs[model.id];
    if (!spec) return model;
    return {
      ...model,
      features: { ...model.features, vividai: { ...spec, pricing: model.features.vividai?.pricing } },
    };
  });
  const error = required.some((id) => id && failed.includes(id));
  return {
    catalog: { ...catalog, video },
    error,
    loading: missing !== '[]',
    reload: () => {
      setFailed([]);
    },
  };
}
