import type { PaymentConfig } from '@/types';

export const OFFICIAL_ALIPAY = 'alipay_official';

export function paymentMethodKey(method: { provider?: string; type: string }) {
  return `${method.provider === 'zpay' ? 'zpay' : 'easypay'}:${method.type}`;
}

export function alipayRoute(config: import('@/types').AlipayConfig, agent: string) {
  const mobile = /Android|iPhone|iPod|Mobile/i.test(agent);
  const web = mobile && config.mobileWeb ? 'wap' : config.desktopWeb !== false ? 'page' : null;
  if (config.precreate && (config.priority === 'qr' || !web)) return 'qr';
  return web;
}

export function availableMethods(payment: PaymentConfig, officialEnabled: boolean) {
  const methods = payment.enabled
    ? payment.methods.filter(({ type, provider }) =>
      type !== OFFICIAL_ALIPAY && (provider !== 'zpay' || payment.zPay.enabled))
    : [];
  const publicMethods = methods.map((method) => ({
    ...method,
    type: paymentMethodKey(method),
    minAmountCny: method.provider === 'zpay'
      ? payment.zPay.minAmountCny
      : payment.easyPay.minAmountCny,
  }));
  if (!officialEnabled) return publicMethods;

  return [
    ...publicMethods.map((method) => ({
      ...method,
      name: method.name + (method.provider === 'zpay' ? ' (ZPAY)' : method.qrCode ? ' (EasyPay QR)' : ' (EasyPay)'),
    })),
    { type: OFFICIAL_ALIPAY, name: 'Alipay (Official)', color: '#1677ff', minAmountCny: 1 },
  ];
}
