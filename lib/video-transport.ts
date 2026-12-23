import { Agent, fetch, type RequestInit } from 'undici';
import { VIDEO_GENERATION_TIMEOUT_MS } from './polling-utils';

// Some providers send no headers or stream data until the video is ready.
const videoAgent = new Agent({
  headersTimeout: VIDEO_GENERATION_TIMEOUT_MS,
  bodyTimeout: VIDEO_GENERATION_TIMEOUT_MS,
});

export class VideoSubmissionRateLimit extends Error {}

// A dropped response does not imply that a paid submission was rejected.
export function fetchVideoGeneration(url: string, init: RequestInit) {
  return fetch(url, {
    ...init,
    dispatcher: videoAgent,
    signal: init.signal ?? AbortSignal.timeout(VIDEO_GENERATION_TIMEOUT_MS),
  });
}
