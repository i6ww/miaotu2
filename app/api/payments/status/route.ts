import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { getPaymentOrderByOutTradeNo } from '@/lib/db';

export const dynamic = 'force-dynamic';

import { checkRateLimit, RateLimitConfig } from '@/lib/rate-limit';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const number = new URL(request.url).searchParams.get('outTradeNo')?.trim();
  if (!number) return NextResponse.json({ error: 'Missing order number' }, { status: 400 });
  const order = await getPaymentOrderByOutTradeNo(number);
  if (!order || order.userId !== session.user.id) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }
  const { reconcilePayment } = await import('@/lib/payment-reconciliation');
  if (order.status === 'pending') await reconcilePayment(order).catch(() => undefined);
  const latest = await getPaymentOrderByOutTradeNo(number);
  return NextResponse.json(
    { status: latest?.status ?? order.status, points: latest?.points ?? order.points },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const limit = checkRateLimit(request, RateLimitConfig.API, 'payment-query');
  if (!limit.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  const body = await request.json().catch(() => null);
  const number = typeof body?.outTradeNo === 'string' ? body.outTradeNo.trim() : '';
  if (!number) return NextResponse.json({ error: 'Missing order number' }, { status: 400 });
  const order = await getPaymentOrderByOutTradeNo(number);
  if (!order || (session.user.role !== 'admin' && order.userId !== session.user.id)) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }
  const { reconcilePayment } = await import('@/lib/payment-reconciliation');
  const check = order.status === 'pending' ? await reconcilePayment(order) : order.status;
  const latest = await getPaymentOrderByOutTradeNo(order.outTradeNo);
  return NextResponse.json({ status: latest?.status, check }, { headers: { 'Cache-Control': 'private, no-store' } });
}
