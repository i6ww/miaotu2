const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function compile(name, env, dependency) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'lib', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const api = {};
  new Function('exports', 'require', 'process', outputText)(
    api, (key) => key === './campaign' ? dependency : require(key), { env }
  );
  return api;
}

const api = compile('campaign', {});

test('popup validates optional content and destinations and excludes admin routes', () => {
  const popup = { ...api.defaultPopup, enabled: true, title: '', text: '' };
  assert.equal(api.parsePopup(popup).image, popup.image);
  assert.throws(() => api.parsePopup({ ...popup, image: '' }));
  assert.throws(() => api.parsePopup({ ...popup, href: '' }));
  assert.throws(() => api.parsePopup({ ...popup, image: '//example.org' }));
  assert.throws(() => api.parsePopup({ ...popup, href: 'javascript:alert(1)' }));
  assert.equal(api.parsePopup({ ...popup, image: '', text: '  text  ', button: '', href: '' }).text, 'text');
  for (const path of ['/admin', '/admin/', '/admin/site']) assert.equal(api.isAdminPage(path), true);
  for (const path of ['/', '/image', '/login', '/admin-guide']) assert.equal(api.isAdminPage(path), false);
});

test('popup and banner persist independently, disabled drafts stay private', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'popup-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storage = compile('campaign-storage', { DATA_DIR: dir }, api);
  assert.equal(await storage.publicPopup(), null);
  const banner = api.defaultCampaign();
  await storage.writeCampaign(banner);
  const popup = { ...api.defaultPopup, enabled: true, image: await storage.saveBackground(Buffer.from('sample')) };
  await storage.writePopup(popup);
  assert.deepEqual(await storage.publicPopup(), popup);
  await storage.writePopup({ ...popup, enabled: false });
  assert.equal(await storage.publicPopup(), null);
  assert.equal((await storage.readPopup()).image, popup.image);
  assert.deepEqual(await storage.readCampaign(), banner);
});

test('campaign expires exactly at the deadline; evergreen has no clock', () => {
  assert.equal(api.remainingSeconds(null, 123), null);
  assert.equal(api.remainingSeconds(12001, 11000), 2);
  assert.equal(api.remainingSeconds(12001, 12000), 1);
  assert.equal(api.remainingSeconds(12001, 12001), 0);
  assert.equal(api.remainingSeconds(12001, 13000), 0);
});

test('campaign accepts public paths and HTTPS but rejects unsafe destinations', () => {
  const base = api.defaultCampaign();
  for (const href of ['//example.org', 'javascript:alert(1)', '/\\example.org', 'data:text/html,test']) {
    assert.throws(() => api.parseCampaign({ ...base, href }));
    assert.throws(() => api.parseCampaign({ ...base, image: href }));
  }
  assert.throws(() => api.parseCampaign({ ...base, deadline: 'invalid' }));
  assert.throws(() => api.parseCampaign({ ...base, color: 'red' }));
  assert.equal(api.parseCampaign({ ...base, href: 'https://example.com' }).text, base.text);
});

test('saved values override the legacy deadline after a restart and preserve the uploaded asset', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { DATA_DIR: dir, LANDING_CAMPAIGN_END: '2027-01-01T12:00:00+08:00' };
  const storage = compile('campaign-storage', env, api);
  assert.equal((await storage.readCampaign()).deadline, Date.parse(env.LANDING_CAMPAIGN_END));
  const bytes = Buffer.from('fixture');
  const image = await storage.saveBackground(bytes);
  const draft = { ...api.defaultCampaign(), image, enabled: false };
  await storage.writeCampaign(draft);
  const next = compile('campaign-storage', env, api);
  assert.deepEqual(await next.readCampaign(), draft);
  assert.deepEqual(await next.readBackground(image.split('=')[1]), bytes);
  await next.writeCampaign({ ...draft, enabled: true });
  assert.equal((await next.readCampaign()).enabled, true);
});
