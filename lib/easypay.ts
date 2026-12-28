import crypto from 'crypto';
import type { PaymentConfig, PaymentOrder } from '@/types';

export interface EasyPayNotifyPayload {
  pid?: string;
  trade_no?: string;
  out_trade_no?: string;
  type?: string;
  name?: string;
  money?: string;
  trade_status?: string;
  sign?: string;
  sign_type?: string;
  [key: string]: string | undefined;
}

export function formatMoney(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2);
}

export function signEasyPayParams(
  params: Record<string, string | number | undefined>,
  apiKey: string
): string {
  const preSign = buildVerifyParams(params);
  return crypto
    .createHash('md5')
    .update(`${preSign}${apiKey}`, 'utf8')
    .digest('hex');
}

export function verifyEasyPaySign(
  params: Record<string, string | undefined>,
  apiKey: string
): boolean {
  if (!params.sign) return false;
  return signEasyPayParams(params, apiKey) === params.sign;
}

interface EasyPayInput {
  config: PaymentConfig;
  order: PaymentOrder;
  siteName: string;
  notifyUrl: string;
  returnUrl: string;
  clientIp?: string;
}

function signedParams(input: EasyPayInput) {
  const params: Record<string, string> = {
    money: formatMoney(input.order.paidAmountCents),
    name: `${input.siteName || '\u79d2\u56feAI'} 积分充值`,
    notify_url: input.notifyUrl,
    out_trade_no: input.order.outTradeNo,
    pid: input.config.easyPay.merchantId,
    return_url: input.returnUrl,
    sitename: input.siteName || '\u79d2\u56feAI',
    type: input.order.paymentType,
  };
  if (input.clientIp && input.clientIp !== 'unknown') params.clientip = input.clientIp;
  const sign = signEasyPayParams(params, input.config.easyPay.apiKey);
  return new URLSearchParams({
    ...params,
    sign,
    sign_type: 'MD5',
  });

}

export function buildEasyPaySubmitUrl(input: EasyPayInput): string {
  const baseUrl = input.config.easyPay.baseUrl.replace(/\/+$/, '');
  return baseUrl + '/submit.php?' + signedParams(input);
}

function gateway(config: PaymentConfig) {
  const url = new URL(config.easyPay.baseUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid payment gateway');
  }
  return url.href.replace(/\/+$/, '') + '/';
}

async function post(config: PaymentConfig, path: string, body: URLSearchParams) {
  const response = await fetch(gateway(config) + path, {
    method: 'POST', body, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('EasyPay unavailable');
  return response.json() as Promise<any>;
}

function easyPaySuccessCode(value: unknown) {
  return value === undefined || value === null || value === '' ||
    value === 1 || value === '1' || value === 200 || value === '200';
}

function easyPayScalar(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function easyPayData(response: any): any {
  return response?.data && typeof response.data === 'object' && !Array.isArray(response.data)
    ? response.data : response;
}

function easyPayQueryData(response: any): any {
  if (Array.isArray(response?.data)) {
    const first = response.data[0];
    return first && typeof first === 'object' ? first : null;
  }
  return response?.data && typeof response.data === 'object' ? response.data : null;
}

function resolveEasyPayReference(config: PaymentConfig, value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const trimmed = value.trim();
  if (/^(https|wxp|weixin|alipays|mqqapi):\/\//i.test(trimmed)) return trimmed;
  if (!trimmed.startsWith('/')) return '';
  const resolved = new URL(trimmed, gateway(config));
  return resolved.protocol === 'https:' && !resolved.username && !resolved.password
    ? resolved.href : '';
}

export function matchesMoney(value: unknown, cents: number) {
  return (typeof value === 'string' || typeof value === 'number') &&
    /^\d{1,10}(?:\.\d{1,2})?$/.test(String(value)) && Math.round(Number(value) * 100) === cents;
}

export async function createEasyPayQR(input: EasyPayInput) {
  const result = await post(input.config, 'mapi.php', signedParams(input));
  if (!easyPaySuccessCode(result?.code)) throw new Error('EasyPay rejected request');
  const { order } = input;
  const data = easyPayData(result);
  const returnedOrder = easyPayScalar(result?.out_trade_no ?? data?.out_trade_no);
  if (returnedOrder && returnedOrder !== order.outTradeNo) throw new Error('EasyPay checkout mismatch');
  const returnedMoney = result?.money ?? data?.money;
  if (returnedMoney !== undefined && !matchesMoney(returnedMoney, order.paidAmountCents)) {
    throw new Error('EasyPay checkout amount mismatch');
  }
  const code = result?.qrcode ?? data?.qrcode;
  const qrReference = resolveEasyPayReference(input.config, code);
  if (qrReference && qrReference.length <= 2048) return { qrCode: qrReference };
  const imageRef = result?.code_url ?? data?.code_url;
  if (typeof imageRef === 'string' && imageRef.trim()) {
    const image = new URL(imageRef, gateway(input.config));
    if (image.protocol === 'https:' && !image.username && !image.password) return { qrImage: image.href };
  }
  const payUrl = resolveEasyPayReference(input.config, result?.payurl ?? data?.payurl);
  if (payUrl) return { paymentUrl: payUrl };
  throw new Error('Missing EasyPay QR');
}

export async function queryEasyPay(config: PaymentConfig, order: PaymentOrder) {
  // SanHub stores EasyPay's system order number in `out_trade_no`.
  // EasyPay uses type=2 for system-order lookups. Using type=1 makes a paid
  // order look nonexistent, so the reconciliation loop can never credit it.
  const body = new URLSearchParams({ order_no: order.outTradeNo, type: '2' });
  const response = await fetch(gateway(config) + 'api/findorder', {
    method: 'POST', body, redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('EasyPay unavailable');
  const result = await response.json() as any;
  if (String(result?.code) !== '200') return null;
  const data = easyPayQueryData(result);
  if (!data) throw new Error('EasyPay query missing data');
  const echoed = easyPayScalar(data?.out_trade_no ?? result?.out_trade_no);
  if (echoed && echoed !== order.outTradeNo) throw new Error('EasyPay order mismatch');
  const type = easyPayScalar(data?.type ?? result?.type);
  if (type && type !== order.paymentType) throw new Error('EasyPay payment type mismatch');
  const status = easyPayScalar(data?.trade_status ?? result?.trade_status);
  const numericStatus = easyPayScalar(data?.status ?? result?.status);
  if (status ? status !== 'TRADE_SUCCESS' : numericStatus !== '1') return null;
  const tradeNo = easyPayScalar(data?.trade_no ?? result?.trade_no);
  const money = data?.money ?? result?.money;
  if (!tradeNo || !matchesMoney(money, order.paidAmountCents)) throw new Error('EasyPay order mismatch');
  const merchant = easyPayScalar(data?.pid ?? data?.id ?? result?.pid ?? result?.id);
  if (merchant && merchant !== config.easyPay.merchantId) throw new Error('EasyPay merchant mismatch');
  return tradeNo;
}

export function easyPaySearchParamsToPayload(
  searchParams: URLSearchParams
): EasyPayNotifyPayload {
  const payload: EasyPayNotifyPayload = {};
  searchParams.forEach((value, key) => {
    payload[key] = value;
  });
  return payload;
}

function buildVerifyParams(
  params: Record<string, string | number | undefined>
): string {
  return Object.entries(params)
    .filter(([key, value]) => {
      return key !== 'sign' && key !== 'sign_type' && value !== undefined && value !== '';
    })
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}
