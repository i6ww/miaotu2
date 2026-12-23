import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { getAdminOverview, liveOverview, overviewRange } from '@/lib/admin-overview';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const role = session?.user.role;
  const query = new URL(request.url).searchParams;
  const live = query.has('live');
  if (role !== 'admin' && (role !== 'moderator' || live)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const range = overviewRange(query.get('date'), Number(query.get('days') ?? 1));
  if (!range) return NextResponse.json({ error: 'Invalid range' }, { status: 400 });
  try {
    const result = live ? await liveOverview() : await getAdminOverview(range, role === 'admin');
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Admin overview unavailable', error);
    return NextResponse.json({ error: 'Overview unavailable' }, { status: 500 });
  }
}
