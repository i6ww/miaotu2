import type { PaymentOrder, ZPayConfig } from '@/types';
import { formatMoney, matchesMoney, signEasyPayParams, verifyEasyPaySign } from './easypay';

export interface ZPayInput {
  config: ZPayConfig;
  order: PaymentOrder;
  siteName: string;
  notifyUrl: string;
  returnUrl: string;
  clientIp?: string;
}

function gateway(config: ZPayConfig) {
  const url = new URL(config.baseUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid ZPAY gateway');
  }
  return url.href.replace(/\/+$/, '');
}

function signedParams(input: ZPayInput) {
  const params: Record<string, string> = {
    money: formatMoney(input.order.paidAmountCents),
    name: `${input.siteName || 'Miaotu AI'} points recharge`,
    notify_url: input.notifyUrl,
    out_trade_no: input.order.outTradeNo,
    pid: input.config.merchantId,
    return_url: input.returnUrl,
    sitename: input.siteName || 'Miaotu AI',
    type: input.order.paymentType,
  };
  if (input.clientIp && input.clientIp !== 'unknown') params.clientip = input.clientIp;
  return { ...params, sign: signEasyPayParams(params, input.config.apiKey), sign_type: 'MD5' };
}

function externalUrl(value: unknown, baseUrl: string) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), `${baseUrl}/`);
    return (url.protocol === 'https:' && !url.username && !url.password) ? url.href : '';
  } catch {
    return '';
  }
}

export function buildZPaySubmitUrl(input: ZPayInput): string {
  const query = new URLSearchParams(signedParams(input));
  return `${gateway(input.config)}/submit.php?${query.toString()}`;
}

export async function createZPayQR(input: ZPayInput) {
  const response = await fetch(`${gateway(input.config)}/mapi.php`, {
    method: 'POST',
    body: new URLSearchParams(signedParams(input)),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('ZPAY unavailable');
  const result = await response.json() as any;
  if (!(result?.code === 1 || result?.code === '1' || result?.code === 200 || result?.code === '200')) {
    throw new Error('ZPAY rejected request');
  }
  const data = result?.data && typeof result.data === 'object' ? result.data : result;
  const returnedOrder = String(data?.out_trade_no ?? result?.out_trade_no ?? '');
  if (returnedOrder && returnedOrder !== input.order.outTradeNo) throw new Error('ZPAY checkout mismatch');
  const returnedMoney = data?.money ?? result?.money;
  if (returnedMoney !== undefined && !matchesMoney(returnedMoney, input.order.paidAmountCents)) {
    throw new Error('ZPAY checkout amount mismatch');
  }
  const image = externalUrl(data?.img ?? result?.img ?? data?.code_url ?? result?.code_url, gateway(input.config));
  if (image) return { qrImage: image };
  const qr = externalUrl(data?.qrcode ?? result?.qrcode, gateway(input.config));
  if (qr) return { qrCode: qr };
  const payUrl = externalUrl(data?.payurl ?? result?.payurl ?? data?.payurl2 ?? result?.payurl2, gateway(input.config));
  if (payUrl) return { paymentUrl: payUrl };
  throw new Error('Missing ZPAY QR');
}

export async function queryZPay(config: ZPayConfig, order: PaymentOrder) {
  const url = new URL(`${gateway(config)}/api.php`);
  url.searchParams.set('act', 'order');
  url.searchParams.set('pid', config.merchantId);
  url.searchParams.set('key', config.apiKey);
  url.searchParams.set('out_trade_no', order.outTradeNo);
  const response = await fetch(url, { method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('ZPAY unavailable');
  const result = await response.json() as any;
  if (!(result?.code === 1 || result?.code === '1')) return null;
  const data = result?.data && typeof result.data === 'object' ? result.data : result;
  const echoed = String(data?.out_trade_no ?? result?.out_trade_no ?? '');
  if (echoed && echoed !== order.outTradeNo) throw new Error('ZPAY order mismatch');
  const status = String(data?.status ?? result?.status ?? '');
  if (status !== '1') return null;
  const type = String(data?.type ?? result?.type ?? '');
  if (type && type !== order.paymentType) throw new Error('ZPAY payment type mismatch');
  const money = data?.money ?? result?.money;
  const tradeNo = String(data?.trade_no ?? result?.trade_no ?? '').trim();
  if (!tradeNo || !matchesMoney(money, order.paidAmountCents)) throw new Error('ZPAY order mismatch');
  const merchant = String(data?.pid ?? data?.id ?? result?.pid ?? result?.id ?? '');
  if (merchant && merchant !== config.merchantId) throw new Error('ZPAY merchant mismatch');
  return tradeNo;
}

export { verifyEasyPaySign };
