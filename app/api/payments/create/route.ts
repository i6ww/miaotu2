import { buildAlipayUrl, validateAlipay } from '@/lib/alipay';
import { OFFICIAL_ALIPAY } from '@/lib/payment-methods';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createPaymentOrder, getSystemConfig, readAlipay } from '@/lib/db';
import { buildEasyPaySubmitUrl } from '@/lib/easypay';
import { checkRateLimit, RateLimitConfig } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function requestOrigin(request: NextRequest): string {
  const configuredHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const protocol = request.headers.get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '');
  return configuredHost ? `${protocol}://${configuredHost}` : new URL(request.url).origin;
}

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function resolveNotifyUrl(callbackUrl: string, baseUrl: string): string {
  const trimmed = callbackUrl.trim();
  if (!trimmed) {
    return `${baseUrl}/api/payments/notify/easypay`;
  }

  try {
    const parsed = new URL(trimmed);
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${normalizeBaseUrl(parsed.origin)}/api/payments/notify/easypay`;
    }
    return trimmed;
  } catch {
    return `${baseUrl}/api/payments/notify/easypay`;
  }
}

export async function POST(request: NextRequest) {
  try {
    const rateLimit = checkRateLimit(request, RateLimitConfig.API, 'payment-create');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: rateLimit.headers }
      );
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: '请先登录' }, { status: 401 });
    }

    const body = await request.json();
    const amountCny = Number(body.amountCny);
    const paymentType = typeof body.paymentType === 'string' ? body.paymentType.trim() : '';
    const config = await getSystemConfig();
    const payment = config.payment;

    const official = paymentType === OFFICIAL_ALIPAY;
    const alipay = official ? await readAlipay() : null;
    if (official ? !alipay?.enabled : !payment.enabled) {
      return NextResponse.json({ error: '\u8be5\u652f\u4ed8\u6e20\u9053\u672a\u542f\u7528' }, { status: 403 });
    }
    if (alipay) {
      if (validateAlipay(alipay, payment.serverBaseUrl)) {
        return NextResponse.json({ error: '\u652f\u4ed8\u5b9d\u5b98\u65b9\u914d\u7f6e\u4e0d\u5b8c\u6574' }, { status: 400 });
      }
    } else {
      if (!payment.easyPay.baseUrl || !payment.easyPay.merchantId || !payment.easyPay.apiKey) {
        return NextResponse.json({ error: '\u6613\u652f\u4ed8\u914d\u7f6e\u4e0d\u5b8c\u6574' }, { status: 400 });
      }
      if (!payment.methods.some((item) => item.type === paymentType)) {
        return NextResponse.json({ error: '\u652f\u4ed8\u65b9\u5f0f\u4e0d\u53ef\u7528' }, { status: 400 });
      }
    }

    if (!Number.isFinite(amountCny) || amountCny < payment.easyPay.minAmountCny) {
      return NextResponse.json(
        { error: `充值金额不能低于 ${payment.easyPay.minAmountCny} 元` },
        { status: 400 }
      );
    }

    const discount = Number(payment.amountDiscounts[String(amountCny)] || 1);
    const safeDiscount = Number.isFinite(discount) && discount > 0 ? discount : 1;
    const amountCents = Math.round(amountCny * 100);
    const paidAmountCents = Math.max(1, Math.round(amountCents * safeDiscount));
    const points = Math.round(amountCny * payment.pointsPerCny);
    if (amountCents / 100 !== amountCny ||
        [amountCents, paidAmountCents, points].some((n) => !Number.isInteger(n) || n < 1 || n > 2147483647)) {
      return NextResponse.json({ error: '\u5145\u503c\u91d1\u989d\u65e0\u6548' }, { status: 400 });
    }
    const order = await createPaymentOrder({
      provider: official ? 'alipay' : 'easypay',
      userId: session.user.id,
      paymentType,
      amountCents,
      paidAmountCents,
      points,
    });
    const baseUrl = normalizeBaseUrl(payment.serverBaseUrl || requestOrigin(request));
    const paymentUrl = alipay
      ? buildAlipayUrl(alipay, order, baseUrl, request.headers.get('user-agent') || '')
      : buildEasyPaySubmitUrl({
          config: payment,
          order,
          siteName: config.siteConfig.siteName,
          notifyUrl: resolveNotifyUrl(payment.callbackUrl, baseUrl),
          returnUrl: `${baseUrl}/api/payments/return/easypay`,
        });

    return NextResponse.json({
      success: true,
      data: {
        paymentUrl,
        outTradeNo: order.outTradeNo,
        amountCny,
        paidAmountCny: paidAmountCents / 100,
        points,
      },
    });
  } catch (error) {
    console.error('Create payment error:', error instanceof Error ? error.name : 'Unknown');
    return NextResponse.json(
      { error: '\u521b\u5efa\u652f\u4ed8\u8ba2\u5355\u5931\u8d25' },
      { status: 500 }
    );
  }
}
