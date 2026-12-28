const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-project.cjs');

process.env.DB_TYPE = 'sqlite';
process.env.SQLITE_PATH = ':memory:';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = 'isolated-fixture';
const adapters = load('@/lib/db-adapter');
const db = load('@/lib/db');
const codes = load('@/lib/db-codes');
const referrals = load('@/lib/invitations');

async function exercise(adapter) {
  await codes.initializeCodesTables();
  const { inviteSettings } = await db.getSystemConfig();
  const policy = { ...inviteSettings.policy, dailyLimit: 1, firstPaymentPoints: 30, rebatePercent: 10 };
  const settings = { ...inviteSettings, enabled: true, rewardEnabled: true, policy, inviterBonusPoints: 50, inviteeBonusPoints: 100 };
  await db.updateSystemConfig({ inviteSettings: settings });
  const register = (name, code = '', verified = true) => db.createUser(name + '@example.test', 'fixture', name, 'user', 5, { code, verified });
  const owner = await register('owner');
  const lookup = async user => Number((await referrals.rows('SELECT balance FROM users WHERE id = ?', [user.id]))[0].balance);
  const { code } = await referrals.personalCode(owner.id);
  assert.match(code, /^0[A-Z2-9]{7}$/);
  assert.equal((await referrals.personalCode(owner.id)).code, code);
  await assert.rejects(register('bad', 'BAD'), referrals.InviteError);
  const a = await register('alpha', code);
  const b = await register('beta', code);
  assert.equal(await lookup(a), 105);
  assert.equal(await lookup(owner), 5);
  const work = user => db.saveGeneration({ userId: user.id, type: 'gemini-image', prompt: 'sample', params: {}, resultUrl: '', status: 'pending', cost: 0 });
  const g = await work(a);
  await db.updateGeneration(g.id, { status: 'failed' });
  assert.equal(await lookup(owner), 5);
  const finish = id => db.updateGeneration(id, { status: 'completed', resultUrl: 'sample.png' });
  const next = await work(b);
  await Promise.all([finish(g.id), finish(g.id), finish(next.id)]);
  assert.equal(await lookup(owner), 55);
  const pay = provider => db.createPaymentOrder({ userId: a.id, provider, paymentType: 'alipay', amountCents: 100, paidAmountCents: 100, points: 200 });
  const orders = await Promise.all([pay('alipay'), pay('easypay'), pay('zpay')]);
  await Promise.all(orders.map(order => db.completePaymentOrder({ order, rawNotify: '{}' })));
  await db.completePaymentOrder({ order: orders[0], rawNotify: '{}' });
  assert.equal(await lookup(owner), 145);
  assert.equal(await lookup(a), 705);
  const reports = load('@/lib/invite-report');
  const own = await reports.inviteReport(new URLSearchParams(), owner.id);
  assert.equal(own.earned, 140);
  assert.equal(own.valid, 2);
  assert.equal(own.total, 2);
  assert.equal(own.entries.some(row => row.ownerId || row.code || row.signup), false);
  assert.ok(own.entries.every(row => row.friend.includes('***')));
  assert.equal((await reports.overview()).cents, 300);
  const cashOrders = await db.getPaymentOrdersForAdmin({ provider: 'cash', limit: 20 });
  assert.equal(cashOrders.total, 3);
  const { getStatsReport, statsRange } = load('@/lib/admin-overview');
  const stats = await getStatsReport(statsRange(null, 7, Date.now()));
  assert.equal(stats.channels.reduce((sum, channel) => sum + channel.cents, 0), 300);
  const admin = await reports.inviteReport(new URLSearchParams('status=qualified&q=alpha'));
  assert.equal(admin.entries[0].signup, 100);
  assert.equal(admin.entries[0].rebate, 60);
  assert.equal(admin.entries[0].owner, owner.email);
  await db.updateSystemConfig({ inviteSettings: { ...settings, rewardEnabled: false } });
  const off = await register('off', code);
  await db.updateSystemConfig({ inviteSettings: settings });
  await finish((await work(off)).id);
  const offOrder = await db.createPaymentOrder({ userId: off.id, provider: 'easypay', paymentType: 'alipay',
    amountCents: 100, paidAmountCents: 100, points: 200 });
  await db.completePaymentOrder({ order: offOrder, rawNotify: '{}' });
  assert.equal(await lookup(owner), 145);
  assert.equal(await lookup(off), 205);
  const campaign = await codes.createInviteCode(owner.id);
  const results = await Promise.allSettled(['one', 'two'].map(n => register(n, campaign.code)));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await referrals.rows("SELECT id FROM users WHERE name IN ('one','two')")).length, 1);
  const unverified = await register('unverified', code, false);
  assert.equal(await lookup(unverified), 5);
  const updated = await db.updateSystemConfig({ inviteSettings: { ...settings, inviteeBonusPoints: 0, inviterBonusPoints: 0 } });
  assert.equal(updated.inviteSettings.inviteeBonusPoints, 0);
  assert.equal(updated.inviteSettings.inviterBonusPoints, 0);
  await adapter.execute('UPDATE user_invite_codes SET enabled = 0 WHERE user_id = ?', [owner.id]);
  await assert.rejects(register('disabled', code), referrals.InviteError);
  await db.updateSystemConfig({ inviteSettings: { ...settings, policy: { ...policy, trigger: 'registration', dailyLimit: 0 } } });
  await adapter.execute('UPDATE user_invite_codes SET enabled = 1 WHERE user_id = ?', [owner.id]);
  await register('instant', code);
  assert.equal(await lookup(owner), 195);
  const legacy = await register('legacy');
  const conflict = await register('conflict');
  for (const [from, to] of [[a, legacy], [owner, conflict], [a, conflict]]) {
    const old = await codes.createInviteCode(from.id);
    await adapter.execute('UPDATE invite_codes SET used_by = ? WHERE id = ?', [to.id, old.id]);
  }
  await load('@/lib/invite-schema').installInvitations(adapter);
  const history = await reports.inviteReport(new URLSearchParams('status=legacy'));
  assert.equal(history.total, 1);
  assert.equal(history.entries[0].friend, legacy.email);
  assert.equal((await reports.overview()).conflicts[0].email, conflict.email);
  assert.equal(await lookup(legacy), 5);
  assert.equal(await lookup(a), 705);
  await db.updateSystemConfig({ inviteSettings });
}

test('landing attribution survives fast navigation, respects the first valid code and expires', async t => {
  const { rememberInvite } = load('@/lib/invite-browser');
  const memory = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  t.mock.method(globalThis, 'fetch', async url => {
    const q = new URL(url, 'https://example.test').searchParams;
    const code = [q.get('stored'), q.get('incoming')].find(item => ['0AAAAAAA', '0BBBBBBB'].includes(item));
    return { ok: true, json: async () => ({ code, days: 30 }) };
  });
  assert.equal((await rememberInvite('BAD')).invalid, true);
  const first = rememberInvite('0aaaaaaa');
  const registration = rememberInvite(null);
  await first;
  assert.equal((await registration).code, '0AAAAAAA');
  assert.equal((await rememberInvite('0BBBBBBB')).code, '0AAAAAAA');
  const old = JSON.parse(memory.get('miaotu.invite'));
  memory.set('miaotu.invite', JSON.stringify({ ...old, until: 1 }));
  assert.equal((await rememberInvite('0BBBBBBB')).code, '0BBBBBBB');
});

test('SQLite invitation lifecycle', async t => {
  const adapter = new adapters.SQLiteAdapter();
  Object.assign(adapters.databaseState, { adapter, version: undefined, codesVersion: undefined });
  t.after(() => adapter.close());
  await exercise(adapter);
});

if (process.env.TEST_INVITE_MYSQL === '1') {
  test('MySQL shared code registration, quota and credit reconciliation', async t => {
    const adapter = await require('./mysql-fixture.cjs').startMySql(t, adapters, 12);
    await codes.initializeCodesTables();
    const { inviteSettings } = await db.getSystemConfig();
    const policy = { ...inviteSettings.policy, trigger: 'registration', dailyLimit: 10, monthlyLimit: 7 };
    const settings = { ...inviteSettings, enabled: true, rewardEnabled: true, policy, inviterBonusPoints: 50, inviteeBonusPoints: 100 };
    const owner = await db.createUser('shared@example.test', 'fixture', 'shared', 'user', 5);
    const { code } = await referrals.personalCode(owner.id);
    const users = Array.from({ length: 24 }, (_, n) => ({
      id: 'fixture-' + n, email: 'friend-' + n + '@example.test', name: 'friend-' + n,
      role: 'user', balance: 5, password: 'fixture', createdAt: Date.now(),
    }));
    const attempts = await Promise.allSettled(users.map(user => referrals.registerAccount(user, code, true, settings)));
    const failed = attempts.filter(r => r.status === 'rejected');
    t.diagnostic('Registration errors: ' + JSON.stringify(failed.map(r => r.reason.code || r.reason.name)));
    const [summary] = await referrals.rows(`SELECT COUNT(*) AS links, COUNT(DISTINCT r.invitee_id) AS unique_links,
      SUM(u.balance) AS balances, COUNT(c.code) AS codes
      FROM invite_relations r JOIN users u ON u.id = r.invitee_id
      JOIN user_invite_codes c ON c.user_id = r.invitee_id WHERE r.inviter_id = ?`, [owner.id]);
    const [ledger] = await referrals.rows(`SELECT u.balance, c.day_count, c.month_count,
      (SELECT SUM(points) FROM invite_rewards WHERE recipient_id = u.id) AS earned
      FROM users u JOIN user_invite_codes c ON u.id = c.user_id WHERE u.id = ?`, [owner.id]);
    t.diagnostic(JSON.stringify({ summary, ledger }));
    assert.equal(failed.length, 0);
    assert.equal(Number(summary.links), 24);
    assert.equal(Number(summary.unique_links), 24);
    assert.equal(Number(summary.codes), 24);
    assert.equal(Number(summary.balances), 24 * 105);
    assert.equal(Number(ledger.balance), 355);
    assert.equal(Number(ledger.earned), 350);
    assert.equal(Number(ledger.day_count), 7);
    assert.equal(Number(ledger.month_count), 7);
  });

  test('MySQL invitation lifecycle', async t => {
    await exercise(await require('./mysql-fixture.cjs').startMySql(t, adapters, 6));
  });
}
