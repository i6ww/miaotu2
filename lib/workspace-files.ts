import { createHash } from 'node:crypto';
import path from 'node:path';
import { readdir, unlink, rmdir, stat, writeFile } from 'node:fs/promises';
import type { WorkspaceData } from '@/types';

export function workspaceDirectory(user: string, id: string) {
  const folder = createHash('sha256')
    .update(JSON.stringify([user, id]))
    .digest('hex');
  return path.join(process.env.DATA_DIR || './data', 'private', 'workspace-media', folder);
}

// Keep recently detached files available for undo and concurrent uploads.
export async function pruneWorkspaceFiles(user: string, id: string, data?: WorkspaceData) {
  const dir = workspaceDirectory(user, id);
  const entries: string[] = await readdir(dir).catch(() => []);
  if (!entries.length) return;
  const used = new Set(data?.nodes.flatMap((n) => n.data.videoReferences?.map((ref) => ref.key) || []));
  for (const file of entries) {
    if (!/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(file)) continue;
    const target = path.join(dir, file);
    const marker = target + '.detached';
    if (data && used.has(file)) {
      if (entries.includes(file + '.detached')) await unlink(marker);
      continue;
    }
    if (data) {
      if (!entries.includes(file + '.detached')) {
        await writeFile(marker, '', { flag: 'wx' });
        continue;
      }
      if (Date.now() - (await stat(marker)).mtimeMs < 86400000) continue;
    }
    await unlink(target);
    if (entries.includes(file + '.detached')) await unlink(marker);
  }
  if (!data) await rmdir(dir);
}
