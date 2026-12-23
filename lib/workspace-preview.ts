import type { WorkspaceData, WorkspaceSummary } from '@/types';

export function workspacePreview({ nodes, edges }: WorkspaceData): WorkspaceSummary['preview'] {
  const valid = nodes.filter(node => ['image', 'video', 'prompt-template', 'chat'].includes(node?.type));
  const image = valid.find(node => {
    const url = node.data?.outputUrl;
    return node.type === 'image' && typeof url === 'string' && url.length <= 4096 &&
      /^(https?:\/\/|\/(?!\/))/.test(url);
  });
  const focus = image || valid.find(node => node.type === 'image') || valid[0];
  if (!focus) return { types: [] };

  const source = edges.find(edge => edge?.to === focus.id)?.from;
  const target = edges.find(edge => edge?.from === focus.id)?.to;
  const next = edges.find(edge => edge?.from === target)?.to;
  const ids = source ? [source, focus.id, target] : [focus.id, target, next];
  const types = ids.flatMap(id => {
    const node = id && valid.find(item => item.id === id);
    return node ? [node.type] : [];
  });
  return { types, image: image?.data.outputUrl };
}
