import type { PaymentConfig } from '@/types';

export const OFFICIAL_ALIPAY = 'alipay_official';

export function availableMethods(payment: PaymentConfig, officialEnabled: boolean) {
  const methods = payment.enabled
    ? payment.methods.filter(({ type }) => type !== OFFICIAL_ALIPAY)
    : [];
  if (!officialEnabled) return methods;

  return [
    ...methods.map((method) => ({
      ...method,
      name: method.name + '\uff08\u6613\u652f\u4ed8\uff09',
    })),
    { type: OFFICIAL_ALIPAY, name: '\u652f\u4ed8\u5b9d\uff08\u5b98\u65b9\uff09', color: '#1677ff' },
  ];
}
