import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { getPaymentOrderByOutTradeNo } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const number = new URL(request.url).searchParams.get('outTradeNo')?.trim();
  if (!number) return NextResponse.json({ error: 'Missing order number' }, { status: 400 });
  const order = await getPaymentOrderByOutTradeNo(number);
  if (!order || order.userId !== session.user.id) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }
  return NextResponse.json(
    { status: order.status, points: order.points },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
