import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

// The presence of this marker disables only the standalone chat page.
const directory = process.env.DATA_DIR || './data';
const marker = path.join(directory, 'chat-page.disabled');

export async function isChatPageEnabled(): Promise<boolean> {
  try {
    await stat(marker);
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw error;
  }
}

export async function setChatPageEnabled(enabled: boolean): Promise<void> {
  if (enabled) {
    await rm(marker, { force: true });
    return;
  }
  await mkdir(directory, { recursive: true });
  await writeFile(marker, '');
}
