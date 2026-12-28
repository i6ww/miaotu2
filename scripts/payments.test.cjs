const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');

const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  if (!name.startsWith('@/')) return require(name);
  const filename = path.join(__dirname, '..', name.slice(2) + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const exports = {};
  modules.set(name, exports);
  const local = id => id.startsWith('.') ? load(path.posix.join(path.posix.dirname(name), id)) : load(id);
  new Function('exports', 'require', outputText)(exports, local);
  return exports;
}

test('independent checkout channels, verified notices and atomic credit', async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'payment-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  process.env.DATA_DIR = temp;
  const encryptionKey = require('node:crypto').randomBytes(32).toString('hex');
  process.env.PAYMENT_ENCRYPTION_KEY = encryptionKey;
  process.env.DB_TYPE = 'sqlite';
  process.env.SQLITE_PATH = ':memory:';
  const session = { user: { id: 'test', role: 'admin' } };
  modules.set('next-auth', { getServerSession: async () => session });
  modules.set('@/lib/auth', {});
  modules.set('@/lib/db-codes', {});
  modules.set('@/lib/rate-limit', { checkRateLimit: () => ({ allowed: true }), getClientIP: () => '127.0.0.1', RateLimitConfig: {} });
  const { cache } = load('@/lib/cache');
  t.after(() => clearInterval(cache.cleanupInterval));
  const adapter = load('@/lib/db-adapter');
  const database = process.env.STUDIO_TEST_MYSQL === '1'
    ? await require('./mysql-fixture.cjs').startMySql(t, adapter, 4)
    : adapter.getDatabaseAdapter();
  if (process.env.DB_TYPE === 'sqlite') t.after(() => database.close());
  const db = load('@/lib/db');
  const user = await db.createUser('user@example.com', 'test-only', 'Test', 'user', 0);
  session.user.id = user.id;
  const settings = load('@/app/api/admin/settings/route');
  const create = load('@/app/api/payments/create/route');
  const notify = load('@/app/api/payments/notify/alipay/route');
  const config = load('@/app/api/payments/config/route');
  const base = 'https://example.com';
  const request = (body, agent = '') => new Request(base, {
    method: 'POST', body: JSON.stringify(body), headers: { 'user-agent': agent },
  });
  const keys = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
  const app = keys();
  const gateway = keys();
  const alipay = {
    appId: '2026000000000001', sellerId: '2088000000000001', mobileWeb: true,
    privateKey: app.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    alipayPublicKey: gateway.publicKey.export({ type: 'spki', format: 'pem' }),
  };
  const legacy = path.join(temp, 'private', 'alipay.json');
  fs.mkdirSync(path.dirname(legacy));
  const previous = { ...alipay, enabled: false };
  fs.writeFileSync(legacy, JSON.stringify(previous));
  const stored = async () => (await database.execute('SELECT alipay_config FROM system_config WHERE id = 1'))[0][0].alipay_config;
  delete process.env.PAYMENT_ENCRYPTION_KEY;
  await assert.rejects(db.readAlipay(), /PAYMENT_ENCRYPTION_KEY/);
  assert.equal(await stored(), null);
  assert.equal(JSON.parse(fs.readFileSync(legacy, 'utf8')).appId, previous.appId);
  process.env.PAYMENT_ENCRYPTION_KEY = encryptionKey;
  const migrated = await db.readAlipay();
  assert.ok(migrated.privateKey === previous.privateKey);
  const ciphertext = await stored();
  assert.ok(ciphertext && !ciphertext.includes('PRIVATE KEY') && !ciphertext.includes(previous.appId));
  assert.ok(fs.readFileSync(legacy, 'utf8') === ciphertext);
  fs.unlinkSync(legacy);
  process.env.PAYMENT_ENCRYPTION_KEY = require('node:crypto').randomBytes(32).toString('hex');
  assert.equal((await (await settings.GET()).json()).alipay.unavailable, true);
  assert.equal((await settings.POST(request({ alipay: previous }))).status, 409);
  assert.ok((await stored()) === ciphertext);
  process.env.PAYMENT_ENCRYPTION_KEY = encryptionKey;
  assert.ok((await db.readAlipay()).privateKey === previous.privateKey);
  const checkout = (paymentType, agent) => create.POST(request({ paymentType, amountCny: 50 }, agent));
  for (const [easy, official] of [[false, false], [false, true], [true, true], [true, false]]) {
    const payment = { enabled: easy, serverBaseUrl: base };
    if (easy) payment.easyPay = { merchantId: '123', apiKey: official ? 'test-key' : '' };
    const response = await settings.POST(request({ payment, alipay: { ...alipay, enabled: official } }));
    const saved = await response.json();
    assert.equal(response.status, 200, saved.error);
    assert.equal(saved.alipay.privateKey, '');
    assert.equal(saved.data.payment.easyPay.apiKey, '');
    alipay.privateKey = '';
    const { data } = await (await config.GET(new Request(base))).json();
    assert.equal(data.enabled, easy || official);
    assert.deepEqual(data.methods.map(m => m.type), [
      ...(easy ? ['easypay:alipay'] : []), ...(official ? ['alipay_official'] : []),
    ]);
    assert.equal((await checkout('alipay')).status, easy ? 200 : 403);
    const result = await checkout('alipay_official', easy ? 'iPhone' : '');
    assert.equal(result.status, official ? 200 : 403);
    if (!official) continue;
    const order = (await result.json()).data;
    const url = new URL(order.paymentUrl);
    assert.equal(url.hostname, 'openapi.alipay.com');
    assert.equal(url.searchParams.get('method'), easy ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay');
    assert.equal(url.searchParams.get('notify_url'), base + '/api/payments/notify/alipay');
    assert.equal(JSON.parse(url.searchParams.get('biz_content')).total_amount, '48.00');
    assert.equal(order.points, 5000);
    assert.equal((await db.getPaymentOrderByOutTradeNo(order.outTradeNo)).provider, 'alipay');
    session.order = order;
  }
  assert.ok((await stored()) !== ciphertext);
  assert.ok((await db.readAlipay()).privateKey === previous.privateKey.trim());
  const notice = (changes, invalid = false) => {
    const fields = {
      trade_status: 'TRADE_SUCCESS', trade_no: 'test-trade', app_id: alipay.appId,
      seller_id: alipay.sellerId, out_trade_no: session.order.outTradeNo, total_amount: '48.00', ...changes,
    };
    const content = Object.keys(fields).sort().map(k => k + '=' + fields[k]).join('&');
    const signature = sign('RSA-SHA256', Buffer.from(content), gateway.privateKey).toString('base64');
    const body = new URLSearchParams({ ...fields, sign_type: 'RSA2', sign: invalid ? 'invalid' : signature });
    return notify.POST(new Request(base, { method: 'POST', body })).then(r => r.text());
  };
  const easyOrder = (await (await checkout('alipay')).json()).data;
  for (const change of [{ total_amount: '50.00' }, { seller_id: 'other' }, { app_id: 'other' },
    { trade_status: 'WAIT_BUYER_PAY' }, { out_trade_no: easyOrder.outTradeNo }]) {
    assert.equal(await notice(change), 'failure');
  }
  assert.equal(await notice({}, true), 'failure');
  assert.equal((await db.getUserById(user.id)).balance, 0);
  assert.deepEqual(await Promise.all([notice(), notice()]), ['success', 'success']);
  assert.equal((await db.getUserById(user.id)).balance, 5000);
  const missing = await db.createPaymentOrder({
    provider: 'alipay', userId: 'missing', paymentType: 'alipay_official',
    amountCents: 5000, paidAmountCents: 4800, points: 5000,
  });
  assert.equal(await notice({ out_trade_no: missing.outTradeNo }), 'failure');
  assert.equal((await db.getPaymentOrderByOutTradeNo(missing.outTradeNo)).status, 'pending');

  const currentConfig = await db.getSystemConfig();
  const zpayConfig = {
    ...currentConfig.payment.zPay,
    enabled: true,
    baseUrl: 'https://zpay.example',
    merchantId: '2002',
    apiKey: 'zpay-secret',
    minAmountCny: 1,
  };
  const persisted = await db.updateSystemConfig({
    payment: { ...currentConfig.payment, zPay: zpayConfig },
  });
  assert.deepEqual(persisted.payment.zPay, zpayConfig);

  const { paymentIdentity } = load('@/lib/payment-reconciliation');
  const { handleZPayCallback } = load('@/lib/payment-handler');
  const { signEasyPayParams } = load('@/lib/easypay');
  const zpayOrder = await db.createPaymentOrder({
    identity: paymentIdentity(persisted.payment, 'zpay'),
    provider: 'zpay', userId: user.id, paymentType: 'alipay',
    amountCents: 100, paidAmountCents: 100, points: 200,
  });
  const signedZpayNotice = changes => {
    const fields = {
      pid: zpayConfig.merchantId, trade_no: 'zpay-trade-1',
      out_trade_no: zpayOrder.outTradeNo, type: 'alipay', money: '1.00',
      ...changes,
    };
    return new URLSearchParams({ ...fields, sign: signEasyPayParams(fields, zpayConfig.apiKey), sign_type: 'MD5' });
  };
  const balanceBeforeZpay = (await db.getUserById(user.id)).balance;
  assert.equal((await handleZPayCallback(signedZpayNotice({ status: '0' }))).ok, false);
  assert.equal((await db.getUserById(user.id)).balance, balanceBeforeZpay);
  assert.equal((await handleZPayCallback(signedZpayNotice({ trade_status: 'TRADE_SUCCESS' }))).ok, true);
  assert.equal((await db.getUserById(user.id)).balance, balanceBeforeZpay + 200);
});

test('EasyPay QR creation and active order query validate the checkout identity', async () => {
  const { createEasyPayQR, queryEasyPay } = load('@/lib/easypay');
  const config = {
    easyPay: { baseUrl: 'https://gateway.example', merchantId: '1001', apiKey: 'secret', minAmountCny: 1 },
  };
  const order = { outTradeNo: 'SH-QR-1', paymentType: 'alipay', paidAmountCents: 100, status: 'pending' };
  const input = {
    config, order, siteName: 'Miaotu AI', notifyUrl: 'https://example.com/notify',
    returnUrl: 'https://example.com/return',
  };
  const originalFetch = global.fetch;
  const requests = [];
  try {
    global.fetch = async (url, options) => {
      requests.push({ url: String(url), options });
      if (String(url).includes('mapi.php')) {
        return new Response(JSON.stringify({ code: 1, qrcode: 'https://pay.example/qr/1', out_trade_no: order.outTradeNo, money: '1.00' }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 200, data: {
        out_trade_no: order.outTradeNo, status: 1,
        trade_no: 'T-1', money: '1.00', id: '1001', type: order.paymentType,
      } }), { status: 200 });
    };
    assert.deepEqual(await createEasyPayQR(input), { qrCode: 'https://pay.example/qr/1' });
    assert.equal(await queryEasyPay(config, order), 'T-1');
    assert.equal(requests.length, 2);
    assert.match(requests[1].url, /\/api\/findorder$/);
    assert.equal(requests[1].options.body.toString(), 'order_no=SH-QR-1&type=2');
    assert.equal(requests[1].url.includes('key='), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('ZPAY uses the legacy submit and order query protocol', async () => {
  const { createZPayQR, queryZPay } = load('@/lib/zpay');
  const config = { enabled: true, baseUrl: 'https://zpay.example', merchantId: '2002', apiKey: 'secret', minAmountCny: 1 };
  const order = { outTradeNo: 'SH-ZPAY-1', paymentType: 'alipay', paidAmountCents: 100, status: 'pending' };
  const originalFetch = global.fetch;
  const requests = [];
  try {
    global.fetch = async (url, options) => {
      requests.push({ url: String(url), options });
      if (String(url).endsWith('/mapi.php')) {
        return new Response(JSON.stringify({ code: 1, img: 'https://zpay.example/qr.png', out_trade_no: order.outTradeNo, money: '1.00' }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 1, status: 1, out_trade_no: order.outTradeNo, trade_no: 'Z-1', money: '1.00', pid: '2002', type: 'alipay' }), { status: 200 });
    };
    assert.deepEqual(await createZPayQR({ config, order, siteName: 'Miaotu AI', notifyUrl: 'https://example.com/notify', returnUrl: 'https://example.com/return' }), { qrImage: 'https://zpay.example/qr.png' });
    assert.equal(await queryZPay(config, order), 'Z-1');
    assert.equal(requests.length, 2);
    assert.match(requests[1].url, /\/api\.php\?act=order/);
    assert.match(requests[1].url, /out_trade_no=SH-ZPAY-1/);
  } finally {
    global.fetch = originalFetch;
  }
});
