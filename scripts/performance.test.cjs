const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-project.cjs');
const { modules } = load;

process.env.DB_TYPE = 'sqlite';
process.env.SQLITE_PATH = ':memory:';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = 'isolated-fixture';
const adapters = load('@/lib/db-adapter');
const { migrate, ensureIndexes, ensureColumns, extendEnum } = load('@/lib/db-migrations');
const db = load('@/lib/db');
const codes = load('@/lib/db-codes');

function memory(t) {
  const adapter = new adapters.SQLiteAdapter();
  Object.assign(adapters.databaseState, { adapter, version: undefined, codesVersion: undefined });
  t.after(() => adapter.close());
  return adapter;
}

test('legacy upgrade preserves data and repeated startup only reads migration versions', async t => {
  const adapter = memory(t);
  const raw = adapter.db;
  raw.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,name TEXT,role TEXT,balance INTEGER,created_at INTEGER,updated_at INTEGER);
    INSERT INTO users VALUES('a','admin@example.test','existing','Admin','admin',91,1,1);
    CREATE TABLE system_config(id INTEGER PRIMARY KEY, site_name TEXT, alipay_config TEXT);
    INSERT INTO system_config VALUES(1,'Example','unchanged');
    CREATE TABLE generations(id TEXT PRIMARY KEY, user_id TEXT, type TEXT, status TEXT, params TEXT, created_at INTEGER, client_request_id TEXT);
    INSERT INTO generations VALUES
      ('g1','a','sora-image','completed','{}',123,'same'),
      ('g2','a','sora-image','failed','{}',124,'same'),
      ('g3','b','sora-video','processing','{"clientRequestId":"same"}',125,'');
    CREATE TABLE redemption_codes(id TEXT PRIMARY KEY,code TEXT,points INTEGER,used_by TEXT,used_at INTEGER,batch_id TEXT);
    INSERT INTO redemption_codes VALUES('rc','test-code',19,'a',100,NULL);
  `);
  let locks = 0;
  const lock = adapter.withMigrationLock.bind(adapter);
  adapter.withMigrationLock = step => { locks++; return lock(step); };
  await Promise.all(Array.from({ length: 20 }, () => codes.initializeCodesTables()));
  assert.equal(locks, 2);
  assert.deepEqual(raw.prepare('SELECT password,balance FROM users').all(), [{ password: 'existing', balance: 91 }]);
  assert.deepEqual(raw.prepare('SELECT site_name,alipay_config FROM system_config').get(),
    { site_name: 'Example', alipay_config: 'unchanged' });
  assert.deepEqual(raw.prepare('SELECT status,updated_at,client_request_id FROM generations ORDER BY id').raw().all(),
    [['completed',123,null], ['failed',124,'same'], ['processing',125,'same']]);
  assert.equal(raw.prepare('SELECT count(*) FROM payment_orders').pluck().get(), 1);
  const queries = [];
  const execute = adapter.execute.bind(adapter);
  adapter.execute = (sql, params) => { queries.push(sql.trim()); return execute(sql, params); };
  adapters.databaseState.version = undefined;
  adapters.databaseState.codesVersion = undefined;
  await codes.initializeCodesTables();
  await db.getImageChannels();
  await db.getVideoChannels();
  assert.equal(locks, 2);
  assert.equal(queries.filter(sql => /studio_schema_migrations/.test(sql)).length, 2);
  assert.ok(queries.every(sql => /^SELECT/.test(sql)));
  modules.delete('@/lib/db-adapter');
  assert.equal(load('@/lib/db-adapter').getDatabaseAdapter(), adapter);
});

test('failed migration rolls back and retries, conflicting indexes are never silently accepted', async t => {
  const adapter = memory(t);
  let failed = true;
  const steps = [{ version: 'trial', apply: async connection => {
    await connection.execute('CREATE TABLE trial (id TEXT)');
    if (failed) throw Error('interrupted');
  } }];
  await assert.rejects(migrate(adapter, steps), /interrupted/);
  assert.equal(adapter.db.inTransaction, false);
  failed = false;
  await migrate(adapter, steps);
  await migrate(adapter, steps);
  await adapter.execute('CREATE INDEX custom ON trial(id)');
  await assert.rejects(ensureIndexes(adapter, false, 'trial',
    [{ name: 'custom', columns: 'id', unique: true }]), /Incompatible/);
});

test('new database uses indexes, aggregates daily usage and isolates video snapshots', async t => {
  const adapter = memory(t);
  await db.initializeDatabase();
  const raw = adapter.db;
  const plan = sql => raw.prepare('EXPLAIN QUERY PLAN ' + sql).all().map(row => row.detail).join(' ');
  assert.match(plan("SELECT * FROM generations WHERE user_id='a' ORDER BY created_at DESC LIMIT 20"), /idx_gen_user_date/);
  assert.match(plan("SELECT * FROM generations WHERE user_id='a' AND status IN ('pending','processing') ORDER BY created_at DESC"), /idx_gen_active_user_date/);
  assert.match(plan("SELECT * FROM generation_jobs WHERE status='running' AND locked_until<2 ORDER BY locked_until,created_at"), /idx_job_state_expiry_date/);
  const insert = raw.prepare('INSERT INTO generations(id,user_id,type,status,created_at,updated_at,params) VALUES(?,?,?,?,?,?,?)');
  const now = Date.now();
  for (let i = 0; i < 6; i++) insert.run('v' + i, i < 5 ? 'a' : 'b', 'sora-video', 'completed', now+i, now+i+10, 'bad-json');
  insert.run('i1', 'a', 'gemini-image', 'failed', now, now, '{}');
  insert.run('i2', 'a', 'gemini-image', 'cancelled', now, now, '{}');
  assert.deepEqual(await db.getUserDailyUsage('a'), { imageCount: 1, videoCount: 5, characterCardCount: 0 });
  const { getVideoStatus } = load('@/lib/status-poller');
  const [a, same, b, site] = await Promise.all([getVideoStatus('a'), getVideoStatus('a'), getVideoStatus('b'), getVideoStatus()]);
  assert.equal(same, a);
  assert.deepEqual(a.tasks.map(item => item.id), ['v4','v3','v2']);
  assert.equal(a.tasks[0].durationMs, 10);
  assert.deepEqual(b.tasks.map(item => item.id), ['v5']);
  assert.equal(site.tasks.length, 3);
});

test('redemption failure rolls back usage and credit, concurrent attempts credit once', async t => {
  const adapter = memory(t);
  await codes.initializeCodesTables();
  const raw = adapter.db;
  const { id, balance } = raw.prepare('SELECT id, balance FROM users').get();
  raw.exec(`INSERT INTO redemption_codes(id,code,points,created_at) VALUES ('r1','TEST-CODE',25,1);
    CREATE TRIGGER fail_order BEFORE INSERT ON payment_orders BEGIN SELECT RAISE(ABORT,'order failed'); END;`);
  await assert.rejects(codes.redeemCode('TEST-CODE', id), /order failed/);
  assert.equal(raw.prepare('SELECT used_by FROM redemption_codes').get().used_by, null);
  assert.equal(raw.prepare('SELECT balance FROM users').get().balance, balance);
  raw.exec('DROP TRIGGER fail_order');
  const results = await Promise.all([codes.redeemCode('TEST-CODE', id), codes.redeemCode('TEST-CODE', id)]);
  assert.equal(results.filter(result => result.success).length, 1);
  assert.equal(raw.prepare('SELECT balance FROM users').get().balance, balance + 25);
  assert.equal(raw.prepare('SELECT COUNT(*) FROM payment_orders').pluck().get(), 1);
});

test('MySQL migrations pin one connection, extend enums and only add missing indexes and columns', async () => {
  const events = [];
  const connection = {
    async query(sql) { events.push(sql); return [[{ acquired: 1 }]]; },
    async execute(sql) {
      events.push(sql);
      if (sql.includes('information_schema.COLUMNS')) return [[{ name: 'id', kind: 'int' }]];
      if (sql.includes('information_schema.STATISTICS')) return [[{ name: 'legacy', cols: 'id,created_at', non_unique: 1 }]];
      return [[]];
    },
    release() { events.push('release'); },
    destroy() { events.push('destroy'); },
  };
  const adapter = Object.create(adapters.MySQLAdapter.prototype);
  adapter.pool = { getConnection: async () => connection };
  await adapter.withMigrationLock(async conn => {
    await ensureColumns(conn, true, 'items', ['id INT', 'title TEXT', 'note TEXT']);
    await extendEnum(conn, 'items', 'kind', "enum('custom','image')", ['image','video'], 'NOT NULL');
    await ensureIndexes(conn, true, 'items', [{ name: 'covered', columns: 'id' }, { name: 'fresh', columns: 'kind,id' }]);
  });
  assert.match(events[0], /GET_LOCK/);
  assert.deepEqual(events.filter(sql => sql.startsWith('ALTER')), [
    'ALTER TABLE items ADD COLUMN title TEXT, ADD COLUMN note TEXT',
    "ALTER TABLE items MODIFY COLUMN kind enum('custom','image','video') NOT NULL",
    'ALTER TABLE items ADD INDEX fresh (kind,id), ALGORITHM=INPLACE, LOCK=NONE',
  ]);
  assert.match(events.at(-2), /RELEASE_LOCK/);
  assert.equal(events.at(-1), 'release');
  await assert.rejects(adapter.withMigrationLock(async () => { throw Error('failure'); }), /failure/);
  assert.match(events.at(-2), /RELEASE_LOCK/);
  assert.equal(events.at(-1), 'destroy');
});

test('idle queue backs off, coalesces wakeups and never overlaps claims', async t => {
  const timers = new Set();
  const previous = modules.get('@/lib/db');
  let claims = 0;
  let unblock;
  const gate = new Promise(resolve => { unblock = resolve; });
  modules.set('@/lib/db', {
    getSystemConfig: async () => ({ generationQueue: { enabled: true, imageConcurrency: 2, lockTimeoutSeconds: 90 } }),
    sweepExpiredGenerationJobs: async () => [],
    claimGenerationJobs: async () => { claims++; await gate; return []; },
  });
  for (const name of ['image-generator','media-storage','reference-image']) modules.set('@/lib/' + name, {});
  t.after(() => { modules.set('@/lib/db', previous); delete globalThis.__sanhubGenerationQueue; });
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    const timer = { fn, ms };
    timers.add(timer);
    return timer;
  });
  t.mock.method(globalThis, 'clearTimeout', timer => timers.delete(timer));
  const { startGenerationQueueWorker } = load('@/lib/generation-queue');
  startGenerationQueueWorker();
  await new Promise(resolve => setImmediate(resolve));
  startGenerationQueueWorker(true);
  startGenerationQueueWorker(true);
  assert.equal(claims, 1);
  assert.equal(timers.size, 0);
  unblock();
  await new Promise(resolve => setImmediate(resolve));
  async function next(ms) {
    assert.equal(timers.size, 1);
    const [timer] = timers;
    assert.equal(timer.ms, ms);
    timers.delete(timer);
    await timer.fn();
  }
  await next(0);
  for (const delay of [4000,8000,15000,15000]) await next(delay);
  startGenerationQueueWorker(true);
  await next(0);
});

test('only admins share counts, all balances come from the requesting session', async t => {
  let calls = 0;
  let user;
  const previous = modules.get('@/lib/db');
  modules.set('@/lib/db', {
    getPendingGenerationCounts: async () => { calls++; return { count: 3, imageCount: 1, videoCount: 2 }; },
  });
  modules.set('next-auth', { getServerSession: async () => ({ user }) });
  modules.set('@/lib/auth', {});
  t.after(() => {
    modules.set('@/lib/db', previous);
    modules.delete('next-auth');
    modules.delete('@/lib/auth');
  });
  const { GET } = load('@/app/api/status/pending/route');
  const read = async () => (await (await GET()).json()).data;
  user = { id: 'guest', role: 'user', balance: 17 };
  assert.deepEqual(await read(), { balance: 17 });
  assert.equal(calls, 0);
  user = { id: 'admin-a', role: 'admin', balance: 23 };
  assert.equal((await read()).count, 3);
  user = { id: 'admin-b', role: 'admin', balance: 35 };
  assert.deepEqual(await read(), { balance: 35, count: 3, imageCount: 1, videoCount: 2 });
  assert.equal(calls, 1);
  user = { id: 'mod', role: 'moderator', balance: 12 };
  assert.deepEqual(await read(), { balance: 12 });
});

test('overlapping media previews share a scan, but cleanup always sees new references', async t => {
  const route = '@/app/api/admin/media/cleanup/route';
  let count = 0;
  let role = 'moderator';
  const mocks = new Map([
    ['next-auth', { getServerSession: async () => ({ user: { role } }) }],
    ['@/lib/auth', {}],
    ['@/lib/db', { getReferencedLocalMediaFilenames: async () => new Set([++count]) }],
    ['@/lib/media-storage', { cleanupLocalMediaFiles: async (refs, opts) =>
      ({ scan: [...refs][0], removed: !!opts?.deleteOrphans }) }],
  ]);
  const saved = new Map(modules);
  t.after(() => {
    for (const name of [...mocks.keys(), route]) {
      if (saved.has(name)) modules.set(name, saved.get(name));
      else modules.delete(name);
    }
  });
  for (const [name, value] of mocks) modules.set(name, value);
  const { GET, POST } = load(route);
  assert.equal((await GET()).status, 403);
  assert.equal((await POST()).status, 403);
  assert.equal(count, 0);
  role = 'admin';
  const read = async fn => (await (await fn()).json()).data;
  const [a, b, cleanup] = await Promise.all([read(GET), read(GET), read(POST)]);
  assert.deepEqual(a, { scan: 1, removed: false });
  assert.deepEqual(b, a);
  assert.deepEqual(cleanup, { scan: 2, removed: true });
  assert.deepEqual(await read(GET), { scan: 3, removed: false });
});

async function checkAdminMedia(adapter) {
  const image = 'https://cdn.example.test/studio/fixture-image.png';
  const video = 'https://cdn.example.test/clip.mp4?expires=123&signature=abc%2Bdef';
  const cases = [
    ['image', 'gemini-image', image, image],
    ['clip', 'sora-video', video, video],
    ['local', 'gemini-image', 'file:example.png', '/api/media/local'],
    ['inline', 'gemini-image', 'data:image/png;base64,' + 'A'.repeat(16384), '/api/media/inline'],
    ['upstream', 'sora-video', 'https://api.example.test/v1/videos/demo/content?raw=1', '/api/media/upstream'],
    ['empty', 'gemini-image', '', ''],
    ['missing', 'sora-video', null, ''],
  ];
  for (const [id, type, url] of cases) {
    await adapter.execute(`INSERT INTO generations
      (id,user_id,type,status,created_at,updated_at,params,result_url)
      VALUES (?,'media',?,'completed',1,2,'{}',?)`, [id, type, url]);
  }
  const { generations } = await codes.getAllGenerations({ userId: 'media' });
  assert.deepEqual(Object.fromEntries(generations.map(row => [row.id, row.resultUrl])),
    Object.fromEntries(cases.map(([id, , , expected]) => [id, expected])));
}

async function checkOverview(adapter) {
  const { getAdminOverview, overviewRange } = load('@/lib/admin-overview');
  const start = Date.parse('2025-01-01T16:00:00Z');
  const range = overviewRange(null, 1, start);
  assert.equal(range.start, start);
  assert.equal(overviewRange('2025-02-30', 1), null);
  assert.equal(overviewRange(null, 365), null);
  await db.initializeDatabase();
  await adapter.execute("INSERT INTO video_channels(id, name, type, created_at, updated_at) VALUES ('vid','Video','sora',1,1)");
  for (const [id, type, status, at, params] of [
    ['a','sora-video','completed', start, '{"videoChannelId":"vid"}'],
    ['b','sora-video','failed', start + 10, 'bad-json'],
    ['c','sora-image','pending', start - 1, '{}'],
    ['d','sora-image','processing', range.end, '{}'],
  ]) {
    await adapter.execute('INSERT INTO generations(id,user_id,type,status,created_at,updated_at,params) VALUES (?,?,?,?,?,?,?)',
      [id,'u',type,status,at,at + 500,params]);
  }
  for (const provider of ['easypay','alipay','manual','redemption']) {
    await adapter.execute(`INSERT INTO payment_orders
      (id,user_id,out_trade_no,provider,payment_type,amount_cents,paid_amount_cents,points,status,created_at,paid_at,updated_at)
      VALUES (?,'u',?,?,'alipay',200,150,100,'succeeded',?,?,?)`, [provider,provider,provider,start-1,start,start]);
  }
  const report = await getAdminOverview(range, true);
  assert.equal(report.daily.at(-1).cents, 300);
  assert.equal(report.orders.length, 2);
  assert.equal(report.daily.at(-1).videos, 2);
  assert.equal(report.daily.at(-1).failed, 1);
  assert.equal(report.daily.at(-1).images, 0);
  assert.equal(report.daily.at(-2).images, 1);
  assert.equal(report.channels[0].average, 500);
  assert.equal(report.channels[0].rate, 1);
  assert.equal(report.live.imageCount, 2);
  const metrics = await load('@/lib/admin-overview').generationMetrics(start);
  assert.deepEqual(metrics.days.at(-1), { total: 2, completed: 1, failed: 1 });
  assert.equal(metrics.imageCount, 2);
  await adapter.execute("UPDATE generations SET cost=20, balance_precharged=1 WHERE id='b'");
  const filter = { startTime: start, endTime: range.end - 1, limit: 1 };
  const records = await codes.getAllGenerations(filter);
  assert.deepEqual(records.summary, { total: 2, images: 0, videos: 2, failed: 1, review: 1 });
  assert.equal(records.generations.length, 1);
  assert.equal(records.generations[0].id, 'b');
  assert.deepEqual(records.generations[0].params, {});
  assert.equal((await codes.getAllGenerations({ ...filter, tab: 'review' })).total, 1);
  assert.equal((await codes.getAllGenerations({ ...filter, channelType: 'sora' })).total, 1);
  assert.equal((await codes.getGenerationFailureSummary({ ...filter, kind: 'image' })).total, 0);
  assert.equal((await codes.getGenerationFailureSummary({ ...filter, tab: 'videos' })).total, 1);
  await adapter.execute("UPDATE generations SET balance_refunded=1 WHERE id='b'");
  assert.equal((await codes.getAllGenerations({ tab: 'review' })).total, 0);
  const limited = await getAdminOverview(range, false);
  assert.equal(limited.live, null);
  assert.deepEqual(limited.channels, []);
  const { getStatsReport, statsRange } = load('@/lib/admin-overview');
  assert.equal(statsRange(null, 91), null);
  assert.equal(statsRange(null, 1.5), null);
  assert.equal(statsRange('2025-02-29', 30, start), null);
  assert.equal(statsRange(null, 90, start).start, range.end - 90 * 86400000);
  const period = statsRange(null, 7, start);
  for (const [id, status, timestamp] of [
    ['yesterday', 'succeeded', start - 1], ['older', 'succeeded', period.start - 1],
    ['outside', 'succeeded', range.end], ['waiting', 'pending', start + 10], ['error', 'failed', start + 11],
  ]) {
    await adapter.execute(`INSERT INTO payment_orders
      (id,user_id,out_trade_no,provider,payment_type,amount_cents,paid_amount_cents,points,status,created_at,paid_at,updated_at)
      VALUES (?,'u',?,'easypay','wxpay',100,90,100,?,?,?,?)`,
      [id, id, status, timestamp, status === 'succeeded' ? timestamp : 0, timestamp]);
  }
  const stats = await getStatsReport(period);
  assert.equal(stats.daily.length, 14);
  assert.equal(stats.daily.at(-1).tasks, 2);
  assert.equal(stats.daily.at(-1).cents, 300);
  assert.equal(stats.daily.at(-1).payers, 1);
  assert.equal(stats.daily.at(-2).cents, 90);
  assert.equal(stats.daily.at(-8).cents, 90);
  assert.equal(stats.payers, 1);
  assert.equal(stats.previousPayers, 1);
  assert.equal(stats.channels.reduce((sum, c) => sum + c.cents, 0), 390);
  assert.equal(stats.channels.reduce((sum, c) => sum + c.total, 0), 3);
  const quarter = statsRange(null, 90, start);
  await adapter.execute(`INSERT INTO generations
    (id,user_id,type,status,created_at,updated_at,cost)
    VALUES ('comparison','u','sora-image','completed',?,?,17)`, [quarter.start - 1, quarter.start]);
  const full = await getStatsReport(quarter);
  const queryChart = () => getStatsReport(quarter, { currentPointsOnly: true });
  const [chart, concurrent] = await Promise.all([queryChart(), queryChart()]);
  assert.deepEqual(concurrent, chart);
  assert.equal(chart.daily.length, 180);
  assert.equal(full.daily[89].points, 17);
  assert.equal(chart.daily[89].tasks, 1);
  assert.equal(chart.daily[179].points, 20);
  assert.deepEqual(chart, {
    ...full,
    daily: full.daily.map((row, i) => i < 90 ? { ...row, points: null } : row),
  });
  if (process.env.DB_TYPE === 'mysql') {
    await adapter.execute("UPDATE generations SET cost=25 WHERE id='b'");
    await adapter.execute("UPDATE payment_orders SET paid_amount_cents=160 WHERE id='alipay'");
    const cached = await queryChart();
    assert.equal(cached.daily.at(-1).points, 20);
    assert.equal(cached.daily.at(-1).cents, 310);
    assert.equal((await getStatsReport(quarter)).daily.at(-1).points, 25);
    assert.equal((await getStatsReport(period, { currentPointsOnly: true })).daily.at(-1).points, 25);
    load('@/lib/cache').cache.deleteByPrefix('admin:chart:generations:');
    assert.equal((await queryChart()).daily.at(-1).points, 25);
  }
  const orders = { startTime: period.start, endTime: period.end - 1 };
  const cash = await db.getPaymentOrdersForAdmin({ ...orders, provider: 'cash', limit: 2 });
  assert.equal(cash.total, 5);
  assert.deepEqual(cash.orders.map(order => order.id), ['error', 'waiting']);
  const byMethod = await db.getPaymentOrdersForAdmin({
    ...orders, provider: 'easypay', paymentType: 'wxpay', status: 'succeeded', search: 'yester',
  });
  assert.deepEqual(byMethod.orders.map(o => o.id), ['yesterday']);
  for (const provider of ['redemption', 'manual']) {
    assert.equal((await db.getPaymentOrdersForAdmin({ ...orders, provider })).total, 1);
  }
  await checkAdminMedia(adapter);
}

test('admin overview respects day boundaries, cash sources and roles', t => checkOverview(memory(t)));

// Opt in only on a Docker host. No application database URL or credentials are used.
if (process.env.STUDIO_TEST_MYSQL === '1') {
  test('MySQL admin overview uses the same reporting rules', async t => {
    await checkOverview(await require('./mysql-fixture.cjs').startMySql(t, adapters));
  });
  test('MySQL 8.4 upgrades a legacy database with a one-connection pool', async t => {
    const adapter = await require('./mysql-fixture.cjs').startMySql(t, adapters);
    await adapter.execute(`CREATE TABLE generations (
      id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL,
      type ENUM('custom','sora-video') NOT NULL, status ENUM('completed') DEFAULT 'completed',
      created_at BIGINT, prompt TEXT, params TEXT, result_url LONGTEXT, cost INT DEFAULT 0
    ) ENGINE=InnoDB`);
    await adapter.execute("INSERT INTO generations VALUES ('a','u','sora-video','completed',12,'demo','{}','',0)");
    await adapter.execute(`INSERT INTO generations VALUES
      ('b','v','custom','completed',13,'legacy','{"clientRequestId":"shared"}','file:old',12),
      ('c','v','custom','completed',14,'legacy','{"clientRequestId":"shared"}','file:new',14)`);
    await adapter.execute('CREATE TABLE system_config(id INT PRIMARY KEY, site_name VARCHAR(100), alipay_config LONGTEXT)');
    await adapter.execute("INSERT INTO system_config VALUES(1,'Fixture','opaque')");
    await adapter.execute(`CREATE TABLE users(id VARCHAR(36) PRIMARY KEY, email VARCHAR(191) UNIQUE,
      name VARCHAR(100), role ENUM('user','admin'), password VARCHAR(255), balance INT, created_at BIGINT, updated_at BIGINT)`);
    await adapter.execute("INSERT INTO users VALUES ('a','admin@example.test','admin','admin','existing',88,1,1)");
    await adapter.execute(`CREATE TABLE redemption_codes(id VARCHAR(36) PRIMARY KEY, code VARCHAR(32),
      points INT, used_by VARCHAR(36), used_at BIGINT)`);
    await adapter.execute("INSERT INTO redemption_codes VALUES('r','TEST-CODE',44,'a',123)");
    await codes.initializeCodesTables();
    const [rows] = await adapter.execute("SELECT id,updated_at FROM generations WHERE id='a'");
    const [legacy] = await adapter.execute("SELECT type,client_request_id,result_url FROM generations WHERE user_id='v' ORDER BY id");
    assert.deepEqual(legacy.map(row => [row.type, row.result_url]), [['custom','file:old'],['custom','file:new']]);
    assert.equal(legacy.filter(row => row.client_request_id === 'shared').length, 1);
    assert.deepEqual((await adapter.execute('SELECT site_name,alipay_config FROM system_config'))[0],
      [{ site_name: 'Fixture', alipay_config: 'opaque' }]);
    assert.deepEqual((await adapter.execute('SELECT password,balance FROM users'))[0], [{ password: 'existing', balance: 88 }]);
    assert.equal(rows[0].id, 'a');
    assert.equal(Number(rows[0].updated_at), 12);
    assert.equal((await db.getHistoryLibrary('u', new URLSearchParams())).total, 1);
    assert.equal((await db.getRecentVideoStatuses('u')).length, 1);
    const [indexes] = await adapter.execute('SHOW INDEX FROM generations');
    assert.ok(indexes.some(index => index.Key_name === 'idx_gen_user_date'));
    adapters.databaseState.version = undefined;
    adapters.databaseState.codesVersion = undefined;
    await codes.initializeCodesTables();
    assert.equal((await adapter.execute('SELECT version FROM studio_schema_migrations'))[0].length, 6);
    const [orders] = await adapter.execute('SELECT provider,points FROM payment_orders');
    assert.deepEqual(orders, [{ provider: 'redemption', points: 44 }]);
  });

  test('MySQL contenders serialize migrations, recover partial DDL and settle each job once', async t => {
    const adapter = await require('./mysql-fixture.cjs').startMySql(t, adapters, 6);
    const peer = new adapters.MySQLAdapter();
    try {
      let attempts = 0;
      const steps = [{ version: 'fixture-retry', apply: async connection => {
        attempts++;
        await connection.execute('CREATE TABLE IF NOT EXISTS fixture_events (id INT PRIMARY KEY)');
        if (attempts === 1) throw Error('interrupted after DDL');
        await connection.execute('INSERT INTO fixture_events VALUES (1)');
      } }];
      await assert.rejects(migrate(adapter, steps), /interrupted after DDL/);
      await Promise.all([migrate(adapter, steps), migrate(peer, steps), migrate(adapter, steps)]);
      assert.equal(attempts, 2);
      assert.equal((await peer.execute('SELECT id FROM fixture_events'))[0].length, 1);
    } finally {
      await peer.close();
    }
    await Promise.all(Array.from({ length: 16 }, () => codes.initializeCodesTables()));
    const user = await db.createUser('worker@example.test', 'fixture-password', 'Worker', 'user', 100);
    const balance = async () => (await db.getUserById(user.id)).balance;
    const run = fn => Promise.all(Array.from({ length: 8 }, (_, index) => fn(index)));
    await adapter.execute("INSERT INTO redemption_codes (id,code,points,created_at) VALUES ('r','CODE-TEST',25,1)");
    await assert.rejects(codes.redeemCode('CODE-TEST', 'missing'), /Redemption user not found/);
    assert.equal((await run(() => codes.redeemCode('CODE-TEST', user.id))).filter(x => x.success).length, 1);
    assert.equal(await balance(), 125);
    assert.equal((await adapter.execute("SELECT id FROM payment_orders WHERE provider='redemption'"))[0].length, 1);

    const input = {
      userId: user.id, type: 'gemini-image', prompt: 'test', status: 'pending',
      resultUrl: '', params: { clientRequestId: 'job-one' }, cost: 10, balancePrecharged: true,
    };
    await db.updateUserBalance(user.id, -10);
    const generation = await db.saveGeneration(input);
    await assert.rejects(db.saveGeneration(input), { code: 'ER_DUP_ENTRY' });
    const job = await db.createGenerationJob({
      generationId: generation.id, userId: user.id, type: 'image', channelId: 'channel',
      modelId: 'model', payload: { prompt: 'test' }, maxAttempts: 2,
    });
    const claims = (await run(i => db.claimGenerationJobs('worker-' + i, 1, 60_000))).flat();
    assert.equal(claims.length, 1);
    const worker = claims[0].lockedBy;
    assert.equal(await db.renewGenerationJobLock(job.id, worker, 90_000), true);
    assert.equal(await db.completeGenerationJob(job.id, 'other', generation.id, {}), false);
    assert.equal(await db.failGenerationJob(job.id, worker, generation.id, 'retry', true), true);
    const [retry] = await db.claimGenerationJobs('retry', 1, 60_000);
    assert.equal(retry.attempts, 2);
    assert.equal(await db.completeGenerationJob(job.id, 'retry', generation.id, { resultUrl: 'file:demo' }), true);
    assert.equal((await db.getGeneration(generation.id)).status, 'completed');
    assert.equal((await db.claimGenerationJobs('late', 1, 60_000)).length, 0);

    const expired = await db.saveGeneration({ ...input, params: {} });
    await db.updateUserBalance(user.id, -10);
    const stale = await db.createGenerationJob({
      generationId: expired.id, userId: user.id, type: 'image', channelId: 'channel',
      modelId: 'model', payload: {}, maxAttempts: 1,
    });
    await db.claimGenerationJobs('stale', 1, 60_000);
    await adapter.execute('UPDATE generation_jobs SET locked_until = 1 WHERE id = ?', [stale.id]);
    assert.equal((await run(() => db.sweepExpiredGenerationJobs(1))).flat().length, 1);
    assert.equal((await run(() => db.refundGenerationBalance(expired.id, user.id, 10))).filter(Boolean).length, 1);
    assert.equal(await balance(), 115);
    await db.updateGeneration(expired.id, { status: 'failed' });

    const video = await db.saveGeneration({ ...input, type: 'sora-video', params: { vividJobId: 'test-video' } });
    await db.updateUserBalance(user.id, -10);
    await db.settleVividVideoSave(video, { status: 'failed', errorMessage: 'storage offline' });
    assert.equal(await balance(), 115);
    const failed = await db.getGeneration(video.id);
    const saves = await Promise.allSettled([1, 2].map(() =>
      db.settleVividVideoSave(failed, { status: 'completed', resultUrl: 'file:clip' })));
    assert.equal(saves.filter(x => x.status === 'fulfilled').length, 1);
    assert.equal(await balance(), 105);
    assert.deepEqual(await db.getPendingGenerationCounts(), { count: 0, imageCount: 0, videoCount: 0 });
    assert.deepEqual(await db.getUserDailyUsage(user.id), { imageCount: 2, videoCount: 1, characterCardCount: 0 });
    assert.equal((await db.getHistoryLibrary(user.id, new URLSearchParams('q=test'))).total, 3);
    assert.equal((await db.getHistoryLibrary(user.id, new URLSearchParams('status=failed'))).total, 1);
    assert.equal((await db.getUserGenerations(user.id, 10, 0, { kind: 'video' })).length, 1);
  });

  if (process.env.STUDIO_TEST_BENCH === '1') {
    test('MySQL query plans on 75303 generations and 78060 jobs', async t => {
      const adapter = await require('./mysql-fixture.cjs').startMySql(t, adapters, 8);
      await require('./mysql-benchmark.cjs').benchmark(t, adapter, db, load('@/lib/history-query').queryLibrary);
    });
  }

  if (process.env.STUDIO_TEST_STANDALONE) {
    test('MySQL standalone login, role-specific pages, legacy links and status refresh', async t => {
      const adapter = await require('./mysql-fixture.cjs').startMySql(t, adapters, 4);
      await require('./mysql-standalone.cjs').testServer(t, adapter, db, process.env.STUDIO_TEST_STANDALONE);
    });
  }
}
