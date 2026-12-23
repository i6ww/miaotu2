const assert = require('node:assert/strict');

async function seed(adapter) {
  const execute = sql => adapter.execute(sql);
  await execute('CREATE TABLE digits(n INT PRIMARY KEY)');
  await execute('INSERT INTO digits VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9)');
  const numbers = `(SELECT 1+a.n+10*b.n+100*c.n+1000*d.n+10000*e.n AS n
    FROM digits a CROSS JOIN digits b CROSS JOIN digits c CROSS JOIN digits d CROSS JOIN digits e) seq`;
  await execute(`INSERT INTO generations
    (id,user_id,type,prompt,params,client_request_id,cost,status,created_at,updated_at)
    SELECT LPAD(n,36,'0'), IF(n<=12529,'bench',CONCAT('u',n%428)),
    IF(n%20=0,'sora-video','gemini-image'), REPEAT('x',256),'{"modelId":"fixture"}',
    CONCAT('rq',n),10,IF(n%5003=0,'processing','completed'),1790000000000+n,1790000000000+n
    FROM ${numbers} WHERE n<=75303 ORDER BY n`);
  await execute(`INSERT INTO generation_jobs
    (id,generation_id,user_id,channel_id,model_id,payload,status,attempts,max_attempts,locked_until,created_at,updated_at)
    SELECT LPAD(n,36,'0'),LPAD(n,36,'0'),'bench','test','fixture','{}',IF(n<=9715,'failed','succeeded'),
    1,2,0,1790000000000+n,1790000000000+n FROM ${numbers} WHERE n<=78060 ORDER BY n`);
}

async function measure(t, adapter, stage, queryLibrary) {
  await adapter.execute('ANALYZE TABLE generations, generation_jobs');
  const queries = {
    list: "SELECT * FROM generations WHERE user_id='bench' AND type NOT LIKE '%video%' AND type <> 'character-card' ORDER BY created_at DESC LIMIT 48",
    active: "SELECT * FROM generations WHERE user_id='bench' AND status IN ('pending','processing') ORDER BY created_at DESC LIMIT 50",
    counts: "SELECT COUNT(CASE WHEN type LIKE '%-image' THEN 1 END),COUNT(CASE WHEN type LIKE '%-video' THEN 1 END) FROM generations WHERE status IN ('pending','processing')",
    daily: "SELECT COUNT(*) FROM generations WHERE user_id='bench' AND created_at>=1790000012000 AND status!='cancelled'",
    queue: "SELECT * FROM generation_jobs WHERE attempts<max_attempts AND (status='queued' OR (status='running' AND locked_until<1800000000000)) ORDER BY created_at LIMIT 16",
    expiry: "SELECT * FROM generation_jobs WHERE status='running' AND locked_until<1800000000000 AND attempts>=max_attempts ORDER BY locked_until,created_at LIMIT 16",
    history: null,
  };
  const values = {};
  for (const [key, sql] of Object.entries(queries)) {
    const [plan] = sql ? await adapter.execute('EXPLAIN ' + sql) : [[]];
    const samples = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      const result = sql ? (await adapter.execute(sql))[0]
        : await queryLibrary(adapter, 'bench', new URLSearchParams(), true);
      if (i) samples.push(performance.now() - start);
      values[key] = result;
    }
    samples.sort((a,b) => a-b);
    t.diagnostic([stage, key, 'p50', samples[9].toFixed(2), 'p95', samples[18].toFixed(2),
      'ms', plan.map(row => [row.key,row.rows,row.Extra].join('/')).join(' ')].join(' '));
  }
  assert.equal(values.list.length, 48);
  assert.equal(values.active.length, 2);
  assert.equal(values.history.total, 12529);
  assert.equal(values.history.keys.length, 24);
  return values;
}

async function checkChart(t) {
  const { getStatsReport, statsRange } = require('./load-project.cjs')('@/lib/admin-overview');
  const range = statsRange(null, 90, 1790000100000);
  const load = () => getStatsReport(range, { currentPointsOnly: true });
  const start = performance.now();
  const first = await load();
  const second = performance.now();
  const cached = await load();
  const end = performance.now();
  assert.equal(first.daily.at(-1).tasks, 75303);
  assert.equal(first.daily.at(-1).points, 753030);
  assert.deepEqual(cached, first);
  t.diagnostic(`90-day chart first ${(second - start).toFixed(2)} repeat ${(end - second).toFixed(2)} ms`);
}

async function checkSparseVideos(t, adapter, db) {
  // Keep the existing baseline intact. Reuse its rows for sparse and empty video feeds.
  await adapter.execute(`UPDATE generations SET
    user_id = CASE WHEN created_at <= 1790000001949 THEN 'sparse'
                   WHEN created_at <= 1790000029688 THEN 'empty' ELSE 'other' END,
    type = IF(created_at <= 1790000000050, 'sora-video', 'gemini-image')`);
  const options = { kind: 'video' };
  const expected = Array.from({ length: 50 }, (_, i) => String(50 - i).padStart(36, '0'));
  const first = await db.getUserGenerations('sparse', 36, 0, options);
  const rest = await db.getUserGenerations('sparse', 36, 36, options);
  assert.deepEqual(first.concat(rest).map(row => row.id), expected);
  assert.deepEqual(await db.getUserGenerations('empty', 36, 0, options), []);
  await adapter.execute("UPDATE generations SET status = 'failed', created_at = 1790000000051 WHERE user_id = 'sparse' AND type = 'sora-video'");
  const failed = { ...options, status: 'failed' };
  const page = await db.getUserGenerations('sparse', 36, 0, failed);
  const tail = await db.getUserGenerations('sparse', 36, 36, failed);
  assert.deepEqual(page.concat(tail).map(row => row.id), expected);
  assert.deepEqual(await db.getUserGenerations('sparse', 36, 0, { ...options, status: 'completed' }), []);
  for (const user of ['sparse', 'empty']) {
    const samples = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      const videos = await db.getUserGenerations(user, 36, 0, options);
      if (i) samples.push(performance.now() - start);
      assert.equal(videos.length, user === 'sparse' ? 36 : 0);
    }
    samples.sort((a, b) => a - b);
    t.diagnostic(`video ${user} p50 ${samples[9].toFixed(2)} p95 ${samples[18].toFixed(2)} ms`);
  }
}

async function benchmark(t, adapter, db, queryLibrary) {
  // Pause the isolated fixture after core schema creation to compare the same data and SQL.
  const lock = adapter.withMigrationLock.bind(adapter);
  let before;
  adapter.withMigrationLock = work => lock(async connection => {
    await work({ execute: async (sql, params) => {
      const result = await connection.execute(sql, params);
      if (/INSERT INTO studio_schema_migrations/.test(sql) && params[0] === 'core-001-schema') {
        await seed(connection);
        await connection.execute('CREATE UNIQUE INDEX idx_user_client_request_id ON generations (user_id,client_request_id)');
        before = await measure(t, connection, 'before', queryLibrary);
      }
      return result;
    } });
  });
  try { await db.initializeDatabase(); }
  finally { adapter.withMigrationLock = lock; }
  const after = await measure(t, adapter, 'after', queryLibrary);
  assert.deepEqual(after, before);
  const [[counts]] = await adapter.execute(`SELECT (SELECT COUNT(*) FROM generations) AS total_g,
    (SELECT COUNT(*) FROM generation_jobs) AS total_j`);
  assert.equal(Number(counts.total_g), 75303);
  assert.equal(Number(counts.total_j), 78060);
  const start = performance.now();
  const requests = Array.from({ length: 100 }, (_, index) => [
    () => db.getPendingGenerationCounts(),
    () => db.getUserGenerations('bench', 48, 0, { kind: 'image' }),
    () => db.getPendingGenerations('bench'),
    () => db.getRecentVideoStatuses('bench'),
    () => db.getUserDailyUsage('bench'),
  ][index % 5]);
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (requests.length) await requests.pop()();
  }));
  t.diagnostic('100 reads, concurrency 8: ' + Math.round(performance.now() - start) + ' ms');
  assert.equal(adapter.getPoolStats().waiting, 0);
  await checkChart(t);
  await checkSparseVideos(t, adapter, db);
}

module.exports = { benchmark };
