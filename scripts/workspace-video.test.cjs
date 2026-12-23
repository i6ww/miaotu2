const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const base = path.join(root, 'app/(dashboard)/workspace/[id]');
function load(name, from = base) {
  const file = path.resolve(name.startsWith('@/') ? root : from, name.replace(/^@\//, '')) + '.ts';
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api = {};
  new Function('exports', 'require', js)(api, (id) => load(id, path.dirname(file)));
  return api;
}
const { connect, inputs, settings } = load('./graph');
const { references, remapNode, syncReferences, mediaIssue } = load('./video-references');
const node = (id, type) => ({ id, type, name: id, data: { prompt: '' } });
const first = node('a', 'image'),
  second = node('b', 'image'),
  clip = node('clip', 'video'),
  dest = node('target', 'video'),
  text = node('t', 'chat');
test('mixed workflow inputs survive replacement of the text edge and cannot form a cycle', () => {
  let graph = { nodes: [first, second, clip, dest, text], edges: [] };
  for (const source of [second, clip, first, text]) {
    graph = syncReferences(graph, connect(graph, source.id, dest.id));
  }
  assert.equal(inputs(graph, dest.id).length, 4);
  assert.deepEqual(
    graph.nodes[3].data.videoReferences.map((r) => r.sourceId),
    ['b', 'clip', 'a']
  );
  assert.throws(() => connect(graph, dest.id, clip.id));
  assert.throws(() => connect(graph, clip.id, first.id));
});
test('references retain identity through reorder, deletion and reload', () => {
  const before = references(dest, [first, second, clip]);
  const v = { ...dest, data: { prompt: '@image1 @video1' } };
  const next = remapNode(v, before, [before[1], before[0], before[2]]);
  assert.equal(next.data.prompt, '@image2 @video1');
  assert.throws(() => remapNode(v, before, before.slice(1)));
  assert.deepEqual(
    references(JSON.parse(JSON.stringify(next)), [first, second, clip]),
    next.data.videoReferences
  );
});
test('time, count, stale mentions and quality overrides use the target model', () => {
  const model = {
    id: 'v',
    channelType: 'vividai',
    features: {
      vividai: {
        qualities: ['HD'],
        durations: [10],
        refVideos: 2,
        refImages: 1,
        refAudios: 1,
        refVideoSeconds: 30,
        pricing: { HD: { perSecond: 5 } },
      },
    },
    durations: [{ value: '10s', cost: 1 }],
  };
  const ref = { kind: 'video', seconds: 15 };
  assert.equal(mediaIssue(model, [ref, ref], '@video2'), '');
  assert.ok(mediaIssue(model, [ref, { ...ref, seconds: 16 }], ''));
  assert.ok(mediaIssue(model, [ref], '@video2'));
  assert.ok(mediaIssue(model, [ref, ref, ref], ''));
  assert.equal(settings({ ...dest, data: { modelId: 'v' } }, { video: [model] }).price, 50);
});
test('H3 counts connected images together with uploads', () => {
  const model = {
    id: 'm',
    channelType: 'minimax-h3',
    features: { imageToVideo: true },
    durations: [{ value: '5s', cost: 15 }],
  };
  const target = { ...dest, data: { modelId: 'm', uploadedImages: Array(5).fill('img') } };
  assert.equal(settings(target, { video: [model] }, [first, second]).price, 35);
  assert.ok(mediaIssue(model, Array(10).fill({ kind: 'image' }), ''));
});
