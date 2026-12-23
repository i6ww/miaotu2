import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { generationMetrics } from '@/lib/admin-overview';
import { getAllGenerations, getGenerationFailureSummary, getAvailableChannelTypes, adminDeleteGeneration } from '@/lib/db-codes';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'admin') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(Number(searchParams.get('page')) || 1, 1);
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 50, 1), 100);
    const offset = (page - 1) * limit;

    const userId = searchParams.get('userId') || undefined;
    const type = searchParams.get('type') || undefined;
    const channelType = searchParams.get('channelType') || undefined;
    const kindParam = searchParams.get('kind');
    const kind = kindParam === 'image' || kindParam === 'video' ? kindParam : undefined;
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('q')?.trim() || undefined;
    // Number(null) === 0, so guard explicitly against missing params to avoid
    // accidentally filtering on timestamp 0 (which would hide all records for endTime).
    const startTimeParam = searchParams.get('startTime');
    const endTimeParam = searchParams.get('endTime');
    const startTime =
      startTimeParam !== null && startTimeParam !== '' && Number.isFinite(Number(startTimeParam))
        ? Number(startTimeParam)
        : undefined;
    const endTime =
      endTimeParam !== null && endTimeParam !== '' && Number.isFinite(Number(endTimeParam))
        ? Number(endTimeParam)
        : undefined;

    const selected = searchParams.get('tab');
    const tab = selected === 'images' || selected === 'videos' || selected === 'failed' || selected === 'review'
      ? selected : undefined;
    const filters = { userId, type, search, startTime, endTime, channelType, kind, tab } as const;
    const { generations, total, summary } = await getAllGenerations({ ...filters, status, limit, offset });
    const failureSummary = searchParams.get('failures') !== '0' && (!status || status === 'failed') && summary.failed
      ? await getGenerationFailureSummary(filters) : undefined;
    const metrics = searchParams.get('metrics') === '1' ? await generationMetrics() : undefined;

    const availableChannelTypes = await getAvailableChannelTypes();

    return NextResponse.json({
      success: true,
      data: generations,
      total,
      summary,
      metrics,
      page,
      hasMore: offset + generations.length < total,
      failureSummary,
      availableChannelTypes,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Get generations error:', error);
    return NextResponse.json({ error: '获取记录失败' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'admin') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ error: '缺少 ID' }, { status: 400 });
    }

    const success = await adminDeleteGeneration(id);
    return NextResponse.json({ success });
  } catch (error) {
    console.error('Delete generation error:', error);
    return NextResponse.json({ error: '删除失败' }, { status: 500 });
  }
}
