import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getStatsOverview, initializeCodesTables } from '@/lib/db-codes';
import { getPaymentOrdersForAdmin } from '@/lib/db';
import { getStatsReport, statsRange } from '@/lib/admin-overview';
import type { PaymentOrderStatus } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'moderator')) {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const days = Math.min(Math.max(Number(searchParams.get('days')) || 30, 7), 90);
    const paymentPage = Math.max(Number(searchParams.get('paymentPage')) || 1, 1);
    const paymentLimit = Math.min(Math.max(Number(searchParams.get('paymentLimit')) || 20, 1), 100);
    const paymentOffset = (paymentPage - 1) * paymentLimit;
    const rawPaymentStatus = searchParams.get('paymentStatus') || 'all';
    const paymentStatus = ['all', 'pending', 'succeeded', 'failed'].includes(rawPaymentStatus)
      ? (rawPaymentStatus as PaymentOrderStatus | 'all')
      : 'all';
    const paymentSearch = (searchParams.get('paymentSearch') || '').trim();
    const view = searchParams.get('view');
    if (view === 'report' || view === 'orders') {
      const range = statsRange(searchParams.get('date'), Number(searchParams.get('days') ?? 30));
      if (!range) return NextResponse.json({ error: 'Invalid date range' }, { status: 400 });
      if (view === 'report') {
        const report = await getStatsReport(range, {
          currentPointsOnly: searchParams.get('points') === 'current',
          signal: request.signal,
        });
        return NextResponse.json(report);
      }

      const provider = searchParams.get('provider') || 'cash';
      if (provider !== 'cash' && provider !== 'manual' && provider !== 'redemption' &&
          provider !== 'alipay' && provider !== 'easypay' && provider !== 'zpay') {
        return NextResponse.json({ error: 'Invalid payment provider' }, { status: 400 });
      }
      if (!Number.isSafeInteger(paymentOffset) || !Number.isInteger(paymentPage) || !Number.isInteger(paymentLimit)) {
        return NextResponse.json({ error: 'Invalid pagination' }, { status: 400 });
      }
      await initializeCodesTables();
      const { orders, total } = await getPaymentOrdersForAdmin({
        provider, paymentType: searchParams.get('paymentType') || undefined,
        limit: paymentLimit, offset: paymentOffset, search: paymentSearch, status: paymentStatus,
        startTime: range.start, endTime: range.end - 1,
      });
      return NextResponse.json({
        total,
        orders: orders.map(({ rawNotify: _notify, ...order }) => order),
      });
    }
    const paymentStartTime = Number(searchParams.get('paymentStartTime')) || undefined;
    const paymentEndTime = Number(searchParams.get('paymentEndTime')) || undefined;

    const stats = await getStatsOverview(days, {
      limit: paymentLimit,
      offset: paymentOffset,
      search: paymentSearch || undefined,
      status: paymentStatus,
      startTime: paymentStartTime,
      endTime: paymentEndTime,
    });
    return NextResponse.json({ success: true, data: stats });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error('Get stats error:', error);
    return NextResponse.json({ error: '获取统计失败' }, { status: 500 });
  }
}
