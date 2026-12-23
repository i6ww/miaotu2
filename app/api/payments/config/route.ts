import { availableMethods } from '@/lib/payment-methods';
import { NextResponse } from 'next/server';
import { getSystemConfig, readAlipay } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const config = await getSystemConfig();
    const payment = config.payment;
    const official = await readAlipay().catch(() => null);
    const methods = availableMethods(payment, official?.enabled === true);

    return NextResponse.json({
      success: true,
      data: {
        enabled: methods.length > 0,
        pointsPerCny: payment.pointsPerCny,
        methods,
        amountOptions: payment.amountOptions,
        amountDiscounts: payment.amountDiscounts,
        minAmountCny: payment.easyPay.minAmountCny,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取支付配置失败' },
      { status: 500 }
    );
  }
}
