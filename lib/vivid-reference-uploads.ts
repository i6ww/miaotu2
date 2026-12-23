import { formatVividVideoError } from './vivid-video-errors';
import type { VideoReferenceKind } from './vivid-video-capabilities';

export interface Asset {
  file: File;
  kind: VideoReferenceKind;
  mime: string;
  url: string;
  seconds?: number;
  sourceUrl?: string;
}

export interface Ticket {
  receipt: string;
  expires: number;
}

export interface Transfer {
  progress?: number;
  error?: string;
}

export function uploadReference(modelId: string, asset: Asset, signal: AbortSignal, progress: (value: number) => void) {
  return new Promise<Ticket>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const request = new XMLHttpRequest();
    request.open('POST', '/api/generate/vivid-video/references?modelId=' + encodeURIComponent(modelId));
    request.setRequestHeader('Content-Type', asset.mime);
    request.responseType = 'json';
    request.timeout = 180_000;
    const abort = () => request.abort();
    signal.addEventListener('abort', abort, { once: true });
    request.onloadend = () => signal.removeEventListener('abort', abort);
    request.upload.onprogress = event => {
      if (event.lengthComputable) progress(Math.min(99, Math.floor(event.loaded * 100 / event.total)));
    };
    request.onabort = () => reject(signal.reason);
    request.ontimeout = () => reject(new Error('\u4e0a\u4f20\u8d85\u65f6\uff0c\u8bf7\u91cd\u8bd5'));
    request.onerror = () => reject(new Error('\u7f51\u7edc\u5f02\u5e38\uff0c\u8bf7\u91cd\u8bd5'));
    request.onload = () => {
      const data = request.response;
      if (request.status === 200 && data?.receipt && Number.isFinite(data.expires)) resolve(data);
      else reject(new Error(formatVividVideoError(data?.error || '\u4e0a\u4f20\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5')));
    };
    request.send(asset.file);
  });
}

// Recheck early uploads after a slow batch. Preserve prompt order across concurrent uploads.
export async function prepareReferences<T extends {url:string}>(
  assets: T[],
  tickets: Map<string, Ticket>,
  send: (asset: T) => Promise<Ticket>,
  signal: AbortSignal,
) {
  const fresh = (asset: T) => (tickets.get(asset.url)?.expires ?? 0) > Date.now() + 30_000;
  for (let pass = 0; pass < 2; pass++) {
    const queue = assets.filter(asset => !fresh(asset));
    if (!queue.length) break;
    let failed = 0;
    const worker = async () => {
      while (queue.length && !signal.aborted) {
        const asset = queue.shift()!;
        try {
          tickets.set(asset.url, await send(asset));
        } catch {
          failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(queue.length, 3) }, worker));
    signal.throwIfAborted();
    if (failed) throw new Error(failed + ' \u4e2a\u7d20\u6750\u4e0a\u4f20\u5931\u8d25\uff0c\u8bf7\u5728\u7d20\u6750\u7ba1\u7406\u4e2d\u91cd\u8bd5');
  }
  return assets.map(asset => {
    if (!fresh(asset)) throw new Error('\u7d20\u6750\u5df2\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u63d0\u4ea4');
    return tickets.get(asset.url)!.receipt;
  });
}
