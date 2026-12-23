import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { getWorkspaceById } from '@/lib/db';
import { detectAudioDurationSeconds, detectVideoDurationSeconds } from '@/lib/audio-duration';
import { referenceKind, referenceSizeBytes } from '@/lib/vivid-video-capabilities';
import { workspaceDirectory } from '@/lib/workspace-files';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };

async function directory(ctx: Context) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return;
  const { id } = await ctx.params;
  const project = await getWorkspaceById(session.user.id, id);
  if (project) return workspaceDirectory(session.user.id, project.id);
}

const formats: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
};
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function POST(request: NextRequest, ctx: Context) {
  const dir = await directory(ctx);
  if (!dir) return error('\u5de5\u4f5c\u6d41\u4e0d\u5b58\u5728\u6216\u65e0\u6743\u8bbf\u95ee', 404);
  const mime = request.headers.get('content-type')?.split(';')[0].toLowerCase().trim() || '';
  const kind = referenceKind(mime);
  if (!kind || !formats[mime]) return error('\u4e0d\u652f\u6301\u6b64\u7d20\u6750\u683c\u5f0f', 415);
  const limit = referenceSizeBytes(kind);
  const reader = request.body?.getReader();
  if (!reader) return error('\u6587\u4ef6\u4e0d\u80fd\u4e3a\u7a7a', 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return error('\u6587\u4ef6\u8fc7\u5927', 413);
    }
    chunks.push(value);
  }
  if (!size) return error('\u6587\u4ef6\u4e0d\u80fd\u4e3a\u7a7a', 400);
  const bytes = Buffer.concat(chunks);
  const seconds =
    kind === 'image'
      ? undefined
      : kind === 'video'
        ? detectVideoDurationSeconds(bytes, mime)
        : detectAudioDurationSeconds(bytes, mime);
  if (kind !== 'image' && (!seconds || seconds <= 0 || !Number.isFinite(seconds)))
    return error('\u65e0\u6cd5\u8bfb\u53d6\u7d20\u6750\u65f6\u957f', 400);
  const key = randomUUID() + '.' + formats[mime];
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, key), bytes, { flag: 'wx' });
  return NextResponse.json({ data: { key, kind, seconds, mime } });
}

export async function GET(request: NextRequest, ctx: Context) {
  const key = request.nextUrl.searchParams.get('key') || '';
  const mime = Object.keys(formats).find((type) => key.endsWith('.' + formats[type]));
  if (!mime || !/^([a-f0-9-]{36})\.[a-z0-9]+$/.test(key)) return error('\u7d20\u6750\u4e0d\u5b58\u5728', 404);
  const dir = await directory(ctx);
  if (!dir) return error('\u5de5\u4f5c\u6d41\u4e0d\u5b58\u5728\u6216\u65e0\u6743\u8bbf\u95ee', 404);
  const file = await readFile(path.join(dir, key)).catch(() => null);
  if (!file) return error('\u7d20\u6750\u4e0d\u5b58\u5728\uff0c\u8bf7\u91cd\u65b0\u4e0a\u4f20', 404);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(file.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; media-src 'self'; img-src 'self'; sandbox",
    },
  });
}
