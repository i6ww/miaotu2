import { buildAlipayUrl, precreateAlipay, validateAlipay } from '@/lib/alipay';
import { alipayRoute, OFFICIAL_ALIPAY } from '@/lib/payment-methods';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createPaymentOrder, getSystemConfig, readAlipay } from '@/lib/db';
import { paymentIdentity } from '@/lib/payment-reconciliation';
import { buildEasyPaySubmitUrl, createEasyPayQR } from '@/lib/easypay';
import { buildZPaySubmitUrl, createZPayQR } from '@/lib/zpay';
import { checkRateLimit, getClientIP, RateLimitConfig } from '@/lib/rate-limit';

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

function resolveNotifyUrl(callbackUrl: string, baseUrl: string, provider: 'easypay' | 'zpay'): string {
  const trimmed = callbackUrl.trim();
  const providerPath = `/api/payments/notify/${provider}`;
  if (!trimmed) return `${baseUrl}${providerPath}`;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${normalizeBaseUrl(parsed.origin)}${providerPath}`;
    }
    if (/\/api\/payments\/notify\/(?:easypay|zpay)\/?$/i.test(parsed.pathname)) {
      parsed.pathname = providerPath;
      parsed.search = '';
      parsed.hash = '';
      return parsed.toString().replace(/\/$/, '');
    }
    return trimmed;
  } catch {
    return `${baseUrl}${providerPath}`;
  }
}

function resolvePaymentMethod(payment: Awaited<ReturnType<typeof getSystemConfig>>['payment'], selection: string) {
  const parts = selection.split(':');
  const provider: 'easypay' | 'zpay' = parts[0] === 'zpay' ? 'zpay' : 'easypay';
  const gatewayType = parts.length > 1 && (parts[0] === 'zpay' || parts[0] === 'easypay')
    ? parts.slice(1).join(':')
    : selection;
  const method = payment.methods.find((item) =>
    (item.provider === provider || (!item.provider && provider === 'easypay')) && item.type === gatewayType
  );
  return { provider, gatewayType, method };
}

export async function POST(request: NextRequest) {
  try {
    const rateLimit = checkRateLimit(request, RateLimitConfig.API, 'payment-create');
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: rateLimit.headers });
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Login required' }, { status: 401 });

    const body = await request.json();
    const amountCny = Number(body.amountCny);
    const paymentType = typeof body.paymentType === 'string' ? body.paymentType.trim() : '';
    const config = await getSystemConfig();
    const payment = config.payment;
    const official = paymentType === OFFICIAL_ALIPAY;
    const selected = official ? null : resolvePaymentMethod(payment, paymentType);
    const provider = selected?.provider || 'easypay';
    const gatewayConfig = provider === 'zpay' ? payment.zPay : payment.easyPay;
    const alipay = official ? await readAlipay() : null;

    if (official ? !alipay?.enabled : !payment.enabled || (provider === 'zpay' && !payment.zPay.enabled)) {
      return NextResponse.json({ error: 'Payment method is disabled' }, { status: 403 });
    }
    if (official) {
      if (validateAlipay(alipay!, payment.serverBaseUrl)) {
        return NextResponse.json({ error: 'Alipay configuration is incomplete' }, { status: 400 });
      }
    } else if (!selected?.method || !gatewayConfig.baseUrl || !gatewayConfig.merchantId || !gatewayConfig.apiKey) {
      return NextResponse.json({ error: 'Payment provider configuration is incomplete' }, { status: 400 });
    }

    if (!Number.isFinite(amountCny) || amountCny < gatewayConfig.minAmountCny) {
      return NextResponse.json({ error: `Minimum recharge amount is ${gatewayConfig.minAmountCny} CNY` }, { status: 400 });
    }

    const discount = Number(payment.amountDiscounts[String(amountCny)] || 1);
    const safeDiscount = Number.isFinite(discount) && discount > 0 ? discount : 1;
    const amountCents = Math.round(amountCny * 100);
    const paidAmountCents = Math.max(1, Math.round(amountCents * safeDiscount));
    const points = Math.round(amountCny * payment.pointsPerCny);
    if (amountCents / 100 !== amountCny ||
        [amountCents, paidAmountCents, points].some((value) => !Number.isInteger(value) || value < 1 || value > 2147483647)) {
      return NextResponse.json({ error: 'Invalid recharge amount' }, { status: 400 });
    }

    const route = alipay && alipayRoute(alipay, request.headers.get('user-agent') || '');
    if (alipay && !route) return NextResponse.json({ error: 'Payment method is unavailable on this device' }, { status: 400 });

    const order = await createPaymentOrder({
      identity: official ? paymentIdentity(alipay!) : paymentIdentity(payment, provider),
      provider: official ? 'alipay' : provider,
      userId: session.user.id,
      paymentType: official ? paymentType : selected!.gatewayType,
      amountCents,
      paidAmountCents,
      points,
    });

    const baseUrl = normalizeBaseUrl(payment.serverBaseUrl || requestOrigin(request));
    let checkout;
    if (alipay && route) {
      if (route === 'qr') {
        try {
          checkout = await precreateAlipay(alipay, order, baseUrl);
        } catch (error) {
          if (alipay.desktopWeb === false) throw error;
          console.warn('[Alipay] Precreate unavailable, falling back to page pay');
          checkout = { paymentUrl: buildAlipayUrl(alipay, order, baseUrl, 'page') };
        }
      } else {
        checkout = { paymentUrl: buildAlipayUrl(alipay, order, baseUrl, route) };
      }
    } else {
      const input = {
        order,
        siteName: config.siteConfig.siteName,
        notifyUrl: resolveNotifyUrl(payment.callbackUrl, baseUrl, provider),
        returnUrl: `${baseUrl}/api/payments/return/${provider}`,
        clientIp: getClientIP(request),
      };
      if (selected!.method!.qrCode) {
        checkout = provider === 'zpay'
          ? await createZPayQR({ ...input, config: payment.zPay })
          : await createEasyPayQR({ ...input, config: payment });
      } else {
        checkout = {
          paymentUrl: provider === 'zpay'
            ? buildZPaySubmitUrl({ ...input, config: payment.zPay })
            : buildEasyPaySubmitUrl({ ...input, config: payment }),
        };
      }
    }

    return NextResponse.json({
      success: true,
      data: { ...checkout, outTradeNo: order.outTradeNo, amountCny, paidAmountCny: paidAmountCents / 100, points },
    });
  } catch (error) {
    console.error('Create payment error:', error instanceof Error ? error.name : 'Unknown');
    return NextResponse.json({ error: 'Failed to create payment order' }, { status: 500 });
  }
}
