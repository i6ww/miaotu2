const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const assert = require('node:assert/strict');
const path = require('node:path');
const net = require('node:net');

async function testServer(t, adapter, db, directory) {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = String(listener.address().port);
  const base = 'http://127.0.0.1:' + port;
  listener.close();
  await once(listener, 'close');
  const app = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(directory), windowsHide: true,
    env: {
      ...process.env, PORT: port, HOSTNAME: '127.0.0.1', NEXTAUTH_URL: base,
      NEXTAUTH_SECRET: randomUUID(), NEXT_TELEMETRY_DISABLED: '1',
    },
  });
  let errors = 0;
  app.stdout.on('data', chunk => {
    if (/Ready in|Starting/.test(chunk.toString())) t.diagnostic(chunk.toString().trim());
  });
  app.stderr.on('data', chunk => {
    if (chunk.toString().includes('Error')) {
      errors++;
      t.diagnostic(chunk.toString().split('\n')[0].slice(0, 140));
    }
  });
  try {
    const deadline = Date.now() + 120_000;
    for (;;) {
      if (app.exitCode !== null || Date.now() > deadline) throw Error('Standalone service unavailable, exit=' + app.exitCode);
      try {
        const ready = await fetch(base + '/api/auth/providers', { signal: AbortSignal.timeout(15000) });
        await ready.text();
        if (ready.ok) break;
        await delay(250);
      }
      catch { await delay(250); }
    }

    function client() {
      const cookies = new Map();
      return async (url, status, options = {}) => {
        const cookie = Array.from(cookies, ([name, value]) => name + '=' + value).join('; ');
        const response = await fetch(base + url, {
          redirect: 'manual', signal: AbortSignal.timeout(90000), ...options, headers: { cookie },
        });
        for (const header of response.headers.getSetCookie()) {
          const [name, value] = header.split(';')[0].split('=');
          cookies.set(name, value);
        }
        const expected = Array.isArray(status) ? status : [status];
        assert.ok(expected.includes(response.status), url + ' status ' + response.status);
        return response;
      };
    }

    async function redirect(request, from, to) {
      const response = await request(from, [200, 307]);
      const body = await response.text();
      // Once streaming starts, Next emits a refresh tag instead of an HTTP redirect.
      const tag = body.match(/<meta\b[^>]*id="__next-page-redirect"[^>]*>/i)?.[0];
      const target = response.status === 307 ? response.headers.get('location')
        : tag?.match(/content="[01];url=([^"]+)"/i)?.[1]?.replaceAll('&amp;', '&');
      assert.equal(target, to, from + ' redirect target ' + target);
      t.diagnostic(from + ' -> ' + target + ' (' + response.status + ')');
    }

    async function login(email, password, role) {
      const request = client();
      const { csrfToken } = await (await request('/api/auth/csrf', 200)).json();
      await (await request('/api/auth/callback/credentials', 200, {
        method: 'POST', body: new URLSearchParams({ email, password, csrfToken, json: 'true', callbackUrl: base + '/image' }),
      })).json();
      const session = await (await request('/api/auth/session', 200)).json();
      assert.equal(session.user?.role, role);
      return request;
    }

    const guest = client();
    for (const url of ['/', '/login', '/register']) await (await guest(url, 200)).text();
    assert.equal((await adapter.execute('SELECT COUNT(*) AS n FROM studio_schema_migrations'))[0][0].n, 3);
    await redirect(guest, '/image', '/login');
    await redirect(guest, '/create?mode=video', '/login?next=%2Fvideo');
    await (await guest('/api/status/pending', 401)).text();
    const password = randomUUID();
    const user = await db.createUser('fixture@example.test', password, 'Fixture', 'user', 107);
    const record = await db.saveGeneration({
      userId: user.id, type: 'gemini-image', prompt: 'sample', resultUrl: '', params: {},
      status: 'processing', cost: 1,
    });
    const member = await login(user.email, password, 'user');
    await redirect(member, '/create?mode=image', '/image');
    await redirect(member, '/create?mode=video', '/video');
    await redirect(member, '/gallery', '/history');
    await redirect(member, '/admin', '/');
    for (const page of ['/image', '/batch-image', '/video', '/history', '/workspace', '/recharge']) {
      const html = await (await member(page, 200)).text();
      assert.ok(!html.includes('NEXT_HTTP_ERROR_FALLBACK') && !html.includes('NEXT_REDIRECT'), page);
    }
    const admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD, 'admin');
    await (await admin('/admin', 200)).text();
    const pending = async client => (await (await client('/api/status/pending', 200)).json()).data;
    assert.deepEqual(await pending(member), { balance: 107 });
    const counts = await pending(admin);
    assert.equal(counts.count, 1);
    assert.equal(counts.imageCount, 1);
    assert.equal(counts.videoCount, 0);
    for (const route of ['/api/user/tasks','/api/user/history?view=library','/api/user/history?kind=image']) {
      const data = (await (await member(route, 200)).json()).data;
      assert.equal(data[0].id, record.id);
    }
    await db.updateGeneration(record.id, { status: 'completed', resultUrl: 'file:sample' });
    await db.updateUserBalance(user.id, 15);
    assert.deepEqual(await pending(member), { balance: 122 });
    await delay(1100);
    assert.equal((await pending(admin)).count, 0);
    const samples = [];
    for (let round = 0; round < 20; round++) {
      await Promise.all([member,admin,member,admin].map(async client => {
        const start = performance.now();
        const data = await pending(client);
        assert.equal(data.balance, client === member ? 122 : counts.balance);
        samples.push(performance.now() - start);
      }));
    }
    samples.sort((a,b) => a-b);
    t.diagnostic('80 status requests, concurrency 4, p50 ' + samples[39].toFixed(2) +
      ' ms, p95 ' + samples[75].toFixed(2) + ' ms');
    assert.equal(errors, 0);
  } finally {
    if (app.exitCode === null) {
      const exited = once(app, 'exit');
      app.kill();
      await exited;
    }
  }
}

module.exports = { testServer };
