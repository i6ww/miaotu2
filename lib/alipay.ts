import { createPrivateKey, createPublicKey } from 'node:crypto';
import { AlipaySdk } from 'alipay-sdk';
import type { AlipayConfig, PaymentOrder } from '@/types';

function pem(value: string, label: string) {
  const key = value.trim().replace(/\\n/g, '\n');
  if (key.startsWith('-----BEGIN')) return key;
  return `-----BEGIN ${label}-----\n${key.replace(/\s/g, '')}\n-----END ${label}-----`;
}

export function validateAlipay(config: AlipayConfig, baseUrl: string) {
  if (config.desktopWeb === false && !config.mobileWeb && !config.precreate) {
    return '\u8bf7\u81f3\u5c11\u542f\u7528\u4e00\u79cd\u652f\u4ed8\u5b9d\u652f\u4ed8\u65b9\u5f0f';
  }
  if (!/^\d{16}$/.test(config.appId) || !/^\d{16}$/.test(config.sellerId)) {
    return '\u8bf7\u586b\u5199 16 \u4f4d\u652f\u4ed8\u5b9d AppID \u548c\u5546\u6237 PID';
  }
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
        url.search || url.hash) throw new Error();
  } catch {
    return '\u8bf7\u5728\u901a\u7528\u8bbe\u7f6e\u4e2d\u586b\u5199\u5b8c\u6574\u7684 HTTPS \u670d\u52a1\u5668\u57df\u540d';
  }
  try {
    const privateKey = createPrivateKey(pem(config.privateKey, 'PRIVATE KEY'));
    const publicPem = pem(config.alipayPublicKey, 'PUBLIC KEY');
    if (!publicPem.startsWith('-----BEGIN PUBLIC KEY-----')) throw new Error();
    const publicKey = createPublicKey(publicPem);
    for (const key of [privateKey, publicKey]) {
      if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength || 0) < 2048) {
        throw new Error();
      }
    }
    if (createPublicKey(privateKey).equals(publicKey)) return '\u8bf7\u4f7f\u7528\u652f\u4ed8\u5b9d\u516c\u94a5\uff0c\u4e0d\u80fd\u586b\u5199\u5e94\u7528\u516c\u94a5';
  } catch {
    return '\u8bf7\u68c0\u67e5\u5e94\u7528\u79c1\u94a5\u548c\u652f\u4ed8\u5b9d\u516c\u94a5\uff0c\u9700\u4f7f\u7528 RSA2 \u516c\u94a5\u6a21\u5f0f';
  }
  return null;
}

function sdk(config: AlipayConfig) {
  return new AlipaySdk({
    appId: config.appId,
    privateKey: pem(config.privateKey, 'PRIVATE KEY'),
    alipayPublicKey: pem(config.alipayPublicKey, 'PUBLIC KEY'),
    signType: 'RSA2',
    keyType: config.privateKey.includes('RSA PRIVATE KEY') ? 'PKCS1' : 'PKCS8',
  });
}

export function buildAlipayUrl(
  config: AlipayConfig, order: PaymentOrder, baseUrl: string, route: 'page' | 'wap'
) {
  const wap = route === 'wap';
  return sdk(config).pageExecute(wap ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay', 'GET', {
    notifyUrl: baseUrl + '/api/payments/notify/alipay',
    returnUrl: baseUrl + '/recharge?payment=processing',
    bizContent: {
      out_trade_no: order.outTradeNo,
      product_code: wap ? 'QUICK_WAP_WAY' : 'FAST_INSTANT_TRADE_PAY',
      total_amount: (order.paidAmountCents / 100).toFixed(2),
      subject: '\u79d2\u56feAI\u79ef\u5206\u5145\u503c',
    },
  });
}

export function verifyAlipayNotice(config: AlipayConfig, params: URLSearchParams) {
  const data = Object.fromEntries(params);
  if (params.size !== Object.keys(data).length || !data.sign || data.sign_type !== 'RSA2' ||
      !data.out_trade_no || !data.trade_no || !config.appId || !config.sellerId ||
      data.app_id !== config.appId || data.seller_id !== config.sellerId ||
      !['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(data.trade_status) ||
      !/^\d{1,10}(?:\.\d{1,2})?$/.test(data.total_amount) ||
      !sdk(config).checkNotifySignV2(data)) return null;
  return {
    outTradeNo: data.out_trade_no,
    tradeNo: data.trade_no,
    cents: Math.round(Number(data.total_amount) * 100),
    rawNotify: JSON.stringify(data),
  };
}

export async function precreateAlipay(config: AlipayConfig, order: PaymentOrder, baseUrl: string) {
  const result = await sdk(config).exec('alipay.trade.precreate', {
    notifyUrl: baseUrl + '/api/payments/notify/alipay',
    bizContent: {
      out_trade_no: order.outTradeNo,
      seller_id: config.sellerId,
      total_amount: (order.paidAmountCents / 100).toFixed(2),
      subject: '\u79d2\u56feAI\u79ef\u5206\u5145\u503c',
      product_code: 'FACE_TO_FACE_PAYMENT',
      timeout_express: '15m',
    },
  }, { validateSign: true });
  if (result.code !== '10000' || result.outTradeNo !== order.outTradeNo ||
      typeof result.qrCode !== 'string' || !/^https:\/\//i.test(result.qrCode) ||
      result.qrCode.length > 1024) throw new Error('Invalid Alipay precreate response');
  return { qrCode: result.qrCode as string };
}

export async function queryAlipay(config: AlipayConfig, order: PaymentOrder) {
  const result = await sdk(config).exec('alipay.trade.query', {
    bizContent: { out_trade_no: order.outTradeNo },
  }, { validateSign: true });
  if (result.code !== '10000' || !['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(result.tradeStatus)) return null;
  if (result.outTradeNo !== order.outTradeNo || typeof result.tradeNo !== 'string' || !result.tradeNo.trim() ||
      (result.sellerId !== undefined && result.sellerId !== config.sellerId) ||
      (result.appId !== undefined && result.appId !== config.appId) ||
      !/^\d{1,10}(?:\.\d{1,2})?$/.test(result.totalAmount) ||
      Math.round(Number(result.totalAmount) * 100) !== order.paidAmountCents) {
    throw new Error('Alipay order mismatch');
  }
  return result.tradeNo as string;
}
