const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const timers = require('node:timers/promises');
const ts = require('typescript');
const undici = require('undici');

// Use the project's TypeScript compiler inside the isolated Node test process.
require.extensions['.ts'] = (mod, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  mod._compile(outputText, filename);
};

const { vividJob } = require('../lib/vividai');
const { pollGenerationTask } = require('../lib/generation-client');
const { shouldContinuePolling } = require('../lib/polling-utils');
const access = { baseUrl: 'https://example.invalid', apiKey: 'test' };
const minute = 60_000;
const jobId = 'job-1';
const result = 'https://example.invalid/video.mp4';

test('resume a dropped stream at minute five and complete after half an hour', async (t) => {
  let now = 0;
  const requests = [];
  const records = [];
  t.mock.method(Date, 'now', () => now);
  t.mock.method(timers, 'setTimeout', async (ms) => { now += ms; });
  t.mock.method(undici, 'fetch', async (_, init) => {
    requests.push(JSON.parse(init.body));
    if (requests.length === 1) {
      let first = true;
      return new Response(new ReadableStream({
        pull(controller) {
          if (first) {
            first = false;
            controller.enqueue(new TextEncoder().encode(JSON.stringify({ jobId }) + '\n'));
          } else {
            now = 5 * minute;
            controller.error(new TypeError('terminated'));
          }
        },
      }));
    }
    if (requests.length === 2) return new Response('Bad gateway', { status: 502 });
    now = 31 * minute;
    return Response.json({ jobId, status: 'succeeded', result });
  });
  const body = { model: 'test', prompt: 'test' };
  const output = await vividJob(access, body, async id => { records.push(id); }, 'video');
  assert.deepEqual(requests, [body, { jobId }, { jobId }]);
  assert.deepEqual(records, [jobId]);
  assert.deepEqual(output, { jobId, url: result });
  assert.equal(shouldContinuePolling(now, 'video'), true);
  assert.equal(shouldContinuePolling(now, 'image'), false);
  assert.equal(shouldContinuePolling(75 * minute, 'video'), false);
});

test('stop on explicit failure or an ambiguous submission without a job ID', async (t) => {
  const fetch = t.mock.method(undici, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(vividJob(access, {}, undefined, 'video'), /fetch failed/);
  fetch.mock.mockImplementation(async () => Response.json({ jobId, status: 'failed', error: 'rejected' }));
  await assert.rejects(vividJob(access, {}, undefined, 'video'), /rejected/);
  assert.equal(fetch.mock.callCount(), 2);
});

test('reconnections share one deadline and cannot extend the paid task', async (t) => {
  const controller = new AbortController();
  const timeout = t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  t.mock.method(timers, 'setTimeout', async () => {});
  const fetch = t.mock.method(undici, 'fetch', async (_, init) => {
    if (!JSON.parse(init.body).jobId) return Response.json({ jobId });
    controller.abort(new DOMException('expired', 'TimeoutError'));
    throw controller.signal.reason;
  });
  await assert.rejects(vividJob(access, {}, undefined, 'video'), { name: 'TimeoutError' });
  assert.deepEqual(timeout.mock.calls.map(call => call.arguments[0]), [60 * minute]);
  assert.equal(fetch.mock.callCount(), 2);
});

test('a disconnected browser resumes querying the same video and receives its result', async (t) => {
  let now = 0;
  let calls = 0;
  const events = [];
  t.mock.method(Date, 'now', () => now);
  t.mock.method(global, 'setTimeout', (callback, ms) => {
    now += ms;
    queueMicrotask(callback);
  });
  t.mock.method(global, 'fetch', async (url, init) => {
    if (init.method === 'HEAD') return new Response(null);
    assert.equal(url, '/api/generate/status/local');
    calls++;
    if (calls === 1) {
      now = 5 * minute;
      throw new TypeError('offline');
    }
    if (calls === 2) {
      now = 31 * minute;
      return Response.json({ data: { status: 'processing' } });
    }
    return Response.json({ data: { id: 'local', status: 'completed', url: result } });
  });
  await pollGenerationTask({
    taskType: 'video', taskId: 'local', taskPrompt: 'test',
    onProgress: data => events.push(data.status),
    onFailed: () => events.push('failed'),
    onTimeout: () => events.push('timeout'),
    onCompleted: data => events.push(data.resultUrl),
  });
  assert.deepEqual(events, ['processing', result]);
});
