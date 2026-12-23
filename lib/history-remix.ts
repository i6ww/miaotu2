import type { Generation } from '@/types';

export type HistoryDraft = Pick<Generation, 'params' | 'prompt'>;
const key = 'studio:history-remix';

export function storeRemix(item: Generation) {
  const { modelId, aspectRatio, quality, duration, imageSize } = item.params;
  const draft: HistoryDraft = { prompt: item.prompt || '', params: { modelId, aspectRatio, quality, duration, imageSize } };
  sessionStorage.setItem(key, JSON.stringify(draft));
}

export function takeRemix(): HistoryDraft | undefined {
  const url = new URL(window.location.href);
  if (url.searchParams.get('remix') !== '1') return;
  url.searchParams.delete('remix');
  window.history.replaceState(window.history.state, '', url);
  try {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (value) return JSON.parse(value);
  } catch { /* Storage may be unavailable in private browsing. */ }
}
