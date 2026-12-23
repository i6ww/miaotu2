import { cachedSnapshot } from './cache';
import { getRecentVideoStatuses } from './db';
import type { Generation } from '@/types';

export type VideoStatusTask = {
  id: string;
  status: Generation['status'];
  createdAt: number;
  updatedAt: number;
  durationMs?: number;
  elapsedMs?: number;
};

export type VideoStatusSnapshot = {
  updatedAt: number;
  tasks: VideoStatusTask[];
};

function buildTaskSnapshot(generation: VideoStatusTask, now: number): VideoStatusTask {
  const createdAt = Number(generation.createdAt) || 0;
  const updatedAt = Number(generation.updatedAt) || createdAt;
  const status = generation.status || 'pending';
  const isTerminal = status === 'completed' || status === 'failed' || status === 'cancelled';
  const durationMs = isTerminal ? Math.max(0, updatedAt - createdAt) : undefined;
  const elapsedMs = !isTerminal ? Math.max(0, now - createdAt) : undefined;

  return {
    id: generation.id,
    status,
    createdAt,
    updatedAt,
    durationMs,
    elapsedMs,
  };
}

export function getVideoStatus(userId?: string): Promise<VideoStatusSnapshot> {
  const key = userId === undefined ? 'status:video:site' : 'status:video:user:' + userId;
  return cachedSnapshot(key, 5, async () => {
    const generations = await getRecentVideoStatuses(userId);
    const now = Date.now();
    return { updatedAt: now, tasks: generations.map(item => buildTaskSnapshot(item, now)) };
  });
}
