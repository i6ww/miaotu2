const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const Database = require('better-sqlite3');

const source = fs.readFileSync(require.resolve('../lib/history-query.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
const api = {};
new Function('exports', compiled.outputText)(api);

test('library filters across pages, scopes both sources and uses completion time', async () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE generations(id TEXT,user_id TEXT,type TEXT,prompt TEXT,params TEXT,status TEXT,created_at INTEGER,updated_at INTEGER);
    CREATE TABLE image_models(id TEXT,name TEXT);
    CREATE TABLE video_models(id TEXT,name TEXT);
    CREATE TABLE character_cards(id TEXT,user_id TEXT,character_name TEXT,status TEXT,created_at INTEGER,updated_at INTEGER);
    INSERT INTO image_models VALUES ('m','Studio Test');
    INSERT INTO generations VALUES ('late','u','sora-image','test','{"modelId":"m"}','completed',1,99);
    INSERT INTO generations VALUES ('other','x','sora-image','secret','{}','completed',1,100);
    INSERT INTO generations VALUES ('old','u','sora-video','old clip','not json','failed',2,120);
    INSERT INTO character_cards VALUES ('card','u','First','processing',3,110);
    INSERT INTO character_cards VALUES ('another','x','secret','processing',4,101);
  `);
  const stmt = db.prepare("INSERT INTO generations VALUES (?, 'u','sora-image',?,'{}','completed',?,?)");
  for (let i = 5; i < 35; i++) stmt.run('job' + i, 'prompt' + i, i, i);
  const adapter = { execute: (sql, values) => [db.prepare(sql).all(...values)] };
  const query = search => api.queryLibrary(adapter, 'u', new URLSearchParams(search), false);
  try {
    const first = await query('');
    assert.equal(first.total, 33);
    assert.equal(first.active, 1);
    assert.equal(first.failed, 1);
    assert.equal(first.keys[0].id, 'late');
    assert.equal(first.keys[0].model_name, 'Studio Test');
    assert.equal(first.keys.length, 24);
    assert.equal((await query('page=2')).keys.length, 9);
    assert.equal((await query('q=studio')).keys[0].id, 'late');
    assert.equal((await query('kind=video&status=failed&q=clip')).keys[0].id, 'old');
    assert.equal((await query('kind=character')).total, 1);
    assert.equal((await query('q=secret')).total, 0);
    assert.equal((await query('sort=oldest')).keys[0].id, 'old');
    assert.equal((await query('since=3&before=6')).total, 2);
    assert.equal((await query('q=prompt5')).total, 1);
  } finally {
    db.close();
  }
});
