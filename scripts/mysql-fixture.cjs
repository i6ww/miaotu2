const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

async function startMySql(t, adapters, poolSize = 1) {
  const image = 'mysql:8.4';
  const password = randomBytes(20).toString('hex');
  const docker = (...args) => execFileSync('docker', args, {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, MYSQL_PASSWORD: password },
  }).trim();
  const id = docker('run', '--rm', '-d', '--tmpfs', '/var/lib/mysql', '-p', '127.0.0.1::3306',
    '-e', 'MYSQL_DATABASE=studio_fixture', '-e', 'MYSQL_USER=studio_fixture', '-e', 'MYSQL_PASSWORD',
    '-e', 'MYSQL_RANDOM_ROOT_PASSWORD=yes', image,
    '--character-set-server=utf8mb4', '--collation-server=utf8mb4_unicode_ci');
  assert.match(id, /^[a-f0-9]{64}$/);
  let adapter;
  t.after(async () => {
    try { await adapter?.close(); }
    finally { docker('stop', '--time', '5', id); }
  });
  const endpoint = docker('port', id, '3306/tcp');
  assert.match(endpoint, /^127\.0\.0\.1:[0-9]+$/);
  Object.assign(process.env, {
    DB_TYPE: 'mysql', MYSQL_HOST: '127.0.0.1', MYSQL_PORT: endpoint.split(':')[1], MYSQL_SSL: 'false',
    MYSQL_USER: 'studio_fixture', MYSQL_PASSWORD: password, MYSQL_DATABASE: 'studio_fixture',
    MYSQL_POOL_SIZE: String(poolSize), MYSQL_CHARSET: 'utf8mb4', MYSQL_CONNECT_TIMEOUT: '3000',
    ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: randomBytes(20).toString('hex'),
  });
  adapter = new adapters.MySQLAdapter();
  Object.assign(adapters.databaseState, { adapter, version: undefined, codesVersion: undefined });
  for (let retry = 0; ; retry++) {
    try { await adapter.execute('SELECT 1'); break; }
    catch (error) {
      if (retry >= 80 || docker('inspect', '-f', '{{.State.Running}}', id) !== 'true') throw error;
      await delay(1000);
    }
  }
  const [[{ version, db_collation: collation, db }]] = await adapter.execute(
    'SELECT VERSION() AS version, @@collation_database AS db_collation, DATABASE() AS db'
  );
  assert.match(version, /^8\.4\./);
  assert.equal(collation, 'utf8mb4_unicode_ci');
  assert.equal(db, 'studio_fixture');
  t.diagnostic('MySQL ' + version + ' ' + collation);
  return adapter;
}

module.exports = { startMySql };
