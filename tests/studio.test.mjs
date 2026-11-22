import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioState} from '../src/studio/state.js';
import {encryptedBackup,decryptBackup} from '../src/studio/backup.js';

test('studio instances keep project and editor state independent',()=>{
  const first=createStudioState(),second=createStudioState();
  first.project.name='First workspace';
  first.expandedEntries.add('entry');
  first.viewMarkup.value='<p>First</p>';
  assert.notEqual(second.project.name,first.project.name);
  assert.equal(second.expandedEntries.size,0);
  assert.equal(second.viewMarkup.value,'');
  assert.equal(first.repoId,first.project.client==='singbox'?'sing':'meta');
});

test('extracted backups round-trip project data and reject an incorrect password',async()=>{
  const project={name:'Backup fixture',nodes:[{password:'fixture-secret'}]};
  const password='fixture-passphrase';
  const encrypted=await encryptedBackup(project,password);
  assert.ok(!encrypted.includes('fixture-secret'));
  assert.deepEqual(await decryptBackup(JSON.parse(encrypted),password),project);
  await assert.rejects(decryptBackup(JSON.parse(encrypted),'wrong-passphrase'),/解密失败/);
});

test('template installation updates the requested client when client changes while loading',async()=>{
  const {createSession}=await import('../src/studio/session.js');
  const state=createStudioState(),original=state.project.clients.mihomo;
  original.nodes=[{name:'Retained node'}];
  let resolveResponse;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=()=>new Promise(resolve=>resolveResponse=resolve);
  const session=createSession({state,forms:{cfg:()=>state.project.clients[state.project.client]},preview:{},layout:{}});
  try{
    const pending=session.installTemplate('fakeip');
    state.project.client='loon';
    resolveResponse(new Response(JSON.stringify({config:{templateId:'fakeip',templateName:'FakeIP'}}),{status:200}));
    await pending;
    assert.equal(state.project.clients.mihomo.templateId,'fakeip');
    assert.deepEqual(state.project.clients.mihomo.nodes,original.nodes);
    assert.equal(state.project.clients.loon.templateId,null);
  }finally{globalThis.fetch=originalFetch;}
});

test('restoring the selected template preserves project sources and nodes, and invalidates edited previews', async (t) => {
  const { createSession } = await import('../src/studio/session.js');
  const { createPreset } = await import('../src/server/presets.mjs');
  const { selectedTemplate } = await import('../src/shared/model.js');
  const state = createStudioState();
  const cfg = () => state.project.clients[state.project.client];
  Object.assign(cfg(), { templateId:'realip', backendDefault:false, rules:[], nodes:[{ name:'Retained node' }] });
  state.project.subscriptions = [{ url:'https://example.test/sub' }];
  state.project.clients.loon.rules = [{ name:'Unrelated rule' }];
  Object.assign(state, { committedPreview:{ text:'old output' }, previewEdited:true, previewDraft:'old output' });
  t.mock.method(globalThis, 'fetch', async (path) => {
    assert.equal(path, '/api/default-template?client=mihomo&mode=realip');
    return Response.json({ config:createPreset('mihomo', 'realip') });
  });
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{ setItem() {} } });
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  });
  const session = createSession({ state, forms:{ cfg }, preview:{}, layout:{} });
  await session.resetTemplate(selectedTemplate(state.project).id);
  assert.ok(cfg().rules.length > 0);
  assert.deepEqual(cfg().nodes, [{ name:'Retained node' }]);
  assert.equal(cfg().backendDefault, false);
  assert.deepEqual(state.project.subscriptions, [{ url:'https://example.test/sub' }]);
  assert.deepEqual(state.project.clients.loon.rules, [{ name:'Unrelated rule' }]);
  assert.equal(state.committedPreview, undefined);
  assert.equal(state.previewDraft, '');
  assert.equal(state.previewEdited, false);
});

test('edit history groups typing and separately undoes a removed item', async () => {
  const { createEditHistory } = await import('../src/studio/history.js');
  const history = createEditHistory();
  const project = { client:'mihomo', rules:[{ id:'rule', values:'initial' }] };
  const input = {};
  history.record({ project });
  project.rules[0].values = 'new';
  history.record({ project }, input);
  project.rules[0].values = 'new value';
  history.record({ project }, input);
  history.endGroup();
  project.rules.pop();
  history.record({ project });
  assert.equal(history.undo().project.rules[0].values, 'new value');
  assert.equal(history.undo().project.rules[0].values, 'initial');
  assert.equal(history.undo(), undefined);
});

test('switching clients alone does not create a project undo step', async () => {
  const { createEditHistory } = await import('../src/studio/history.js');
  const history = createEditHistory(1);
  history.record({ project:{ client:'mihomo', subscriptions:[] } });
  history.record({ project:{ client:'singbox', subscriptions:[] } });
  assert.equal(history.undo(),undefined);
  history.record({ project:{ client:'singbox', subscriptions:[{ name:'Test' }] } });
  assert.deepEqual(history.undo().project,{ client:'singbox', subscriptions:[] });
});

test('remote classification preserves native local rewrites and blank named remote drafts', async () => {
  const { isRemoteFragment } = await import('../src/studio/remote.js');
  const { newProject, validateProject } = await import('../src/shared/model.js');
  const project = newProject();
  project.clients.quantumultx.nativeExtensionEntries.mitm = [{ id:'draft', name:'', values:'', remote:true }];
  const [draft] = validateProject(project).clients.quantumultx.nativeExtensionEntries.mitm;
  assert.equal(draft.name,'');
  assert.equal(isRemoteFragment(draft,'mitm'),true);
  assert.equal(isRemoteFragment({values:'[rewrite_remote]\nhttps://example.test/list'},'mitm'),true);
  assert.equal(isRemoteFragment({values:'[rewrite_local]\nexample url https://example.test/next'},'mitm'),false);
  assert.equal(isRemoteFragment({values:'[server_remote]\nhttps://example.test/list'},'groups'),true);
});

test('unnamed rules display real fields without assigning a name', async () => {
  const { createForms } = await import('../src/studio/forms.js');
  const { newRule } = await import('../src/shared/model.js');
  const forms = createForms({ state:createStudioState(), session:{} });
  const rule = { ...newRule(), values:'example.test\nsecond.example' };
  assert.equal(forms.ruleDisplayName(rule), 'example.test');
  assert.equal(rule.name, '');
  assert.equal(forms.ruleDisplayName({ ...rule, name:'Manual title' }), 'Manual title');
  assert.equal(forms.ruleDisplayName({ ...rule, type:'ruleset', sources:[{ tag:'geosite-test' }] }), 'geosite-test');
});
