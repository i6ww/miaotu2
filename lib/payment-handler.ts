import {
  completePaymentOrder,
  getPaymentOrderByOutTradeNo,
  getSystemConfig,
} from '@/lib/db';
import { easyPaySearchParamsToPayload, matchesMoney, verifyEasyPaySign } from '@/lib/easypay';

export type PaymentCallbackProvider = 'easypay' | 'zpay';

export async function handlePaymentCallback(
  provider: PaymentCallbackProvider,
  searchParams: URLSearchParams
): Promise<{ ok: boolean; message: string; outTradeNo?: string; credited?: boolean }> {
  const config = await getSystemConfig();
  const gatewayConfig = provider === 'zpay' ? config.payment.zPay : config.payment.easyPay;
  const payload = easyPaySearchParamsToPayload(searchParams);

  if (!gatewayConfig.apiKey || !gatewayConfig.merchantId) {
    return { ok: false, message: 'payment disabled' };
  }
  if (!verifyEasyPaySign(payload, gatewayConfig.apiKey)) {
    return { ok: false, message: 'invalid sign' };
  }
  if (payload.pid !== gatewayConfig.merchantId) {
    return { ok: false, message: 'invalid merchant id' };
  }
  if (payload.trade_status !== 'TRADE_SUCCESS') {
    return { ok: false, message: 'payment not successful' };
  }
  if (!payload.out_trade_no) {
    return { ok: false, message: 'missing out_trade_no' };
  }

  const order = await getPaymentOrderByOutTradeNo(payload.out_trade_no);
  if (!order || order.provider !== provider) {
    return { ok: false, message: 'order not found', outTradeNo: payload.out_trade_no };
  }
  if (!payload.trade_no?.trim() || payload.out_trade_no !== order.outTradeNo ||
      (payload.type && payload.type !== order.paymentType) ||
      !matchesMoney(payload.money, order.paidAmountCents)) {
    return { ok: false, message: 'amount mismatch', outTradeNo: payload.out_trade_no };
  }

  const result = await completePaymentOrder({
    order,
    providerTradeNo: payload.trade_no,
    rawNotify: JSON.stringify(payload),
  });
  return { ok: true, message: 'success', outTradeNo: payload.out_trade_no, credited: result.credited };
}

export function handleEasyPayCallback(searchParams: URLSearchParams) {
  return handlePaymentCallback('easypay', searchParams);
}

export function handleZPayCallback(searchParams: URLSearchParams) {
  return handlePaymentCallback('zpay', searchParams);
}
