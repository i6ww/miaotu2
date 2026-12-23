import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getPendingGenerationCounts } from '@/lib/db';
import { cachedSnapshot } from '@/lib/cache';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const { balance, role } = session.user;
    const data = role === 'admin' ? { balance, ...await cachedSnapshot('status:pending', 1, getPendingGenerationCounts) } : { balance };
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[API] Failed to get pending count:', error);
    return NextResponse.json(
      { error: '获取任务失败' },
      { status: 500 }
    );
  }
}
