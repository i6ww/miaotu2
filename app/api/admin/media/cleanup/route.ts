import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getReferencedLocalMediaFilenames } from '@/lib/db';
import { cleanupLocalMediaFiles } from '@/lib/media-storage';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'admin') {
    return false;
  }
  return true;
}

let inspection: ReturnType<typeof cleanupLocalMediaFiles> | undefined;

async function inspectLocalMedia(deleteOrphans: boolean) {
  // Only overlapping previews may share a scan. Deletion always needs a fresh reference set.
  if (deleteOrphans) {
    inspection = undefined;
    return cleanupLocalMediaFiles(await getReferencedLocalMediaFilenames(), { deleteOrphans: true });
  }
  if (!inspection) {
    const pending = getReferencedLocalMediaFilenames().then(files => cleanupLocalMediaFiles(files));
    inspection = pending;
    try {
      return await pending;
    } finally {
      if (inspection === pending) inspection = undefined;
    }
  }
  return inspection;
}

export async function GET() {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const result = await inspectLocalMedia(false);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('[Media Cleanup] Failed to inspect local media:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '本地媒体统计加载失败' },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const result = await inspectLocalMedia(true);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('[Media Cleanup] Failed to clean local media:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '本地媒体清理失败' },
      { status: 500 }
    );
  }
}
