import { createHash } from 'node:crypto';
import type { AlipayConfig, PaymentConfig, PaymentOrder } from '@/types';
import { queryAlipay } from './alipay';
import { queryEasyPay } from './easypay';
import { queryZPay } from './zpay';
import {
  claimPaymentQuery, completePaymentOrder, duePaymentOrders, getSystemConfig, readAlipay,
} from './db';

export function paymentIdentity(config: PaymentConfig | AlipayConfig, provider: 'easypay' | 'zpay' = 'easypay') {
  const identity = 'easyPay' in config
    ? [provider, (provider === 'zpay' ? config.zPay.baseUrl : config.easyPay.baseUrl).replace(/\/+$/, ''),
      provider === 'zpay' ? config.zPay.merchantId : config.easyPay.merchantId]
    : ['alipay', config.appId, config.sellerId];
  return 'checkout:' + createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

export async function reconcilePayment(order: PaymentOrder, now = Date.now()) {
  if (order.status !== 'pending' || !['alipay', 'easypay', 'zpay'].includes(order.provider) ||
      !order.rawNotify?.startsWith('checkout:')) return 'unavailable';
  if (!(await claimPaymentQuery(order, now))) return 'cooldown';
  try {
    const config = order.provider === 'alipay' ? await readAlipay() : (await getSystemConfig()).payment;
    if (order.rawNotify !== paymentIdentity(config, order.provider === 'zpay' ? 'zpay' : 'easypay')) return 'unavailable';
    const tradeNo = 'easyPay' in config
      ? order.provider === 'zpay'
        ? await queryZPay(config.zPay, order)
        : await queryEasyPay(config, order)
      : await queryAlipay(config, order);
    if (!tradeNo) return 'pending';
    await completePaymentOrder({
      order, providerTradeNo: tradeNo,
      rawNotify: JSON.stringify({
        source: 'query', provider: order.provider, outTradeNo: order.outTradeNo,
        tradeNo, cents: order.paidAmountCents, checkedAt: now,
      }),
    });
    return 'succeeded';
  } catch {
    // SDK errors can include signed payloads. Never log their contents.
    console.warn('[Payment] Unable to confirm order', order.provider, order.outTradeNo);
    return 'unavailable';
  }
}

export async function reconcilePendingPayments(now = Date.now()) {
  const orders = await duePaymentOrders(now);
  for (let index = 0; index < orders.length; index += 3) {
    await Promise.all(orders.slice(index, index + 3).map(order => reconcilePayment(order)));
  }
}

const state = globalThis as typeof globalThis & { paymentSweep?: NodeJS.Timeout };

export function startPaymentReconciliation() {
  if (state.paymentSweep || process.env.PAYMENT_RECONCILIATION === 'false') return;
  const schedule = () => {
    state.paymentSweep = setTimeout(async () => {
      try {
        await reconcilePendingPayments();
      } catch {
        console.error('[Payment] Pending order check failed');
      } finally {
        schedule();
      }
    }, 15000);
    state.paymentSweep.unref();
  };
  schedule();
}
