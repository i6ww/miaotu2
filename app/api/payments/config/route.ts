import { availableMethods, alipayRoute, OFFICIAL_ALIPAY } from '@/lib/payment-methods';
import { NextResponse } from 'next/server';
import { getSystemConfig, readAlipay } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const config = await getSystemConfig();
    const payment = config.payment;
    const official = await readAlipay().catch(() => null);
    const route = official?.enabled && alipayRoute(official, request?.headers.get('user-agent') || '');
    const methods = availableMethods(payment, !!route).map(method => ({
      ...method, name: method.type === OFFICIAL_ALIPAY && route === 'qr' ? '\u652f\u4ed8\u5b9d\uff08\u5b98\u65b9\u4e8c\u7ef4\u7801\uff09' : method.name, qrCode: method.type === OFFICIAL_ALIPAY ? route === 'qr' : !!method.qrCode,
    }));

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
