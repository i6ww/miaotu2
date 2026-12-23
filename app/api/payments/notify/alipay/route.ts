import { verifyAlipayNotice } from '@/lib/alipay';
import { completePaymentOrder, getPaymentOrderByOutTradeNo, readAlipay } from '@/lib/db';

export async function POST(request: Request) {
  try {
    // A channel switch stops new orders. In-flight payments still need settlement.
    const config = await readAlipay();
    const notice = verifyAlipayNotice(config, new URLSearchParams(await request.text()));
    if (!notice) return new Response('failure', { status: 400 });

    const order = await getPaymentOrderByOutTradeNo(notice.outTradeNo);
    if (!order || order.provider !== 'alipay' || order.paidAmountCents !== notice.cents) {
      return new Response('failure', { status: 400 });
    }
    await completePaymentOrder({
      order,
      providerTradeNo: notice.tradeNo,
      rawNotify: notice.rawNotify,
    });
    return new Response('success');
  } catch {
    return new Response('failure', { status: 500 });
  }
}
