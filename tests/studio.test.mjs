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

test('field labels strip middle dots before English keys and general nav tab comes first for every client', async () => {
  const { createForms } = await import('../src/studio/forms.js');
  const { availableNavItems } = await import('../src/studio/helpers.js');
  const { CLIENTS, newProject } = await import('../src/shared/model.js');
  const forms = createForms({ state:createStudioState(), session:{} });
  assert.equal(forms.formatLabel('日志级别 · log-level'), '日志级别 <span class="label-key">log-level</span>');
  assert.equal(forms.formatLabel('匹配出站前缀 · selector（每行一个）'), '匹配出站前缀（每行一个） <span class="label-key">selector</span>');
  assert.equal(forms.formatLabel('TCP Fast Open · tcp_fast_open'), 'TCP Fast Open <span class="label-key">tcp_fast_open</span>');
  assert.equal(forms.formatLabel('域名匹配 · 每行一个'), '域名匹配 · 每行一个');
  assert.equal(forms.formatLabel('DoH · HTTPS'), 'DoH · HTTPS');
  assert.equal(forms.plainLabel('启用 IPv6 · ipv6'), '启用 IPv6 ipv6');

  const project = newProject();
  for (const client of Object.keys(CLIENTS)) {
    project.client = client;
    const configNav = availableNavItems(project).filter(([id]) => id !== 'preview');
    assert.equal(configNav[0][0], 'general', `${client} should place general tab first`);
    assert.equal(configNav.some(([id]) => ['templates', 'settings'].includes(id)), false);
  }
});

test('validationSection routes convert and general errors accurately and jumpToValidationSection switches view', async () => {
  const { createLayout } = await import('../src/studio/layout.js');
  const state = createStudioState();
  state.appView = 'config';
  state.page = 'rules';
  let rendered = 0;
  const layout = createLayout({
    forms: { cfg: () => state.project.clients[state.project.client] },
    state,
    app: { shell: () => { rendered++; return ''; } },
  });
  assert.equal(layout.validationSection('完整配置需要先获取或导入节点。'), 'convert');
  assert.equal(layout.validationSection('请先选择现成模板或创建自定义模板。'), 'convert');
  assert.equal(layout.validationSection('日志级别无效'), 'general');
  assert.equal(layout.validationSection('NTP 服务器地址无效'), 'general');
  assert.equal(layout.validationSection('DNS 默认服务器不存在'), 'dns');
  assert.equal(layout.validationSection('策略组循环引用：PROXY'), 'groups');

  const prevGlobal = { doc: globalThis.document, win: globalThis.window, raf: globalThis.requestAnimationFrame };
  globalThis.document = { querySelector: () => null };
  globalThis.window = { scrollY: 0 };
  globalThis.requestAnimationFrame = () => 0;
  try {
    layout.jumpToValidationSection('convert');
    assert.equal(state.appView, 'convert');
    assert.equal(rendered, 1);

    layout.jumpToValidationSection('general');
    assert.equal(state.appView, 'config');
    assert.equal(state.page, 'general');
    assert.equal(rendered, 2);
  } finally {
    globalThis.document = prevGlobal.doc;
    globalThis.window = prevGlobal.win;
    globalThis.requestAnimationFrame = prevGlobal.raf;
  }
});

test('saving a custom template stays on the current config page and Mihomo resolver count updates live', async () => {
  const { createTemplatesActions } = await import('../src/studio/actions/templates.js');
  const { createFields } = await import('../src/studio/fields.js');
  const { createForms } = await import('../src/studio/forms.js');
  const state = createStudioState();
  state.appView = 'config';
  state.page = 'dns';
  let saved = 0, rendered = 0, closed = false, toasted = '';
  const forms = createForms({ state, session: { setPath(obj, p, v) { const ks = p.split('.'); let cur = obj; for (const k of ks.slice(0, -1)) cur = cur[k]; cur[ks.at(-1)] = v; } } });
  const prevDoc = globalThis.document;
  globalThis.document = {
    querySelector(sel) {
      if (sel === '#template-name') return { value: '我的分流模板' };
      if (sel === '#modal') return { close() { closed = true; } };
      return null;
    },
  };
  try {
    const actions = createTemplatesActions({
      state,
      forms,
      layout: { render() { rendered++; } },
      session: { save() { saved++; }, toast(msg) { toasted = msg; } },
    });
    await actions['save-template-confirm']('save-template-confirm', {}, forms.cfg());
    assert.equal(closed, true);
    assert.equal(saved, 1);
    assert.equal(rendered, 1);
    assert.equal(state.appView, 'config');
    assert.equal(state.page, 'dns');
    assert.equal(state.project.customTemplates.length, 1);
    assert.match(toasted, /我的分流模板/);

    // Verify Mihomo resolver counter updates immediately on change
    const counter = { textContent: '1' };
    const fakeInput = {
      value: 'https://8.8.8.8/dns-query',
      dataset: { dnsTextServerIndex: '0', dnsPath: 'dns.nameservers' },
      hasAttribute: (attr) => attr === 'data-dns-text-server-index',
      closest(sel) {
        if (sel === '.resolver-group') return { querySelector: (s) => (s === '.resolver-count' ? counter : null) };
        if (sel === '.entry-card') return { querySelector: () => null, setAttribute() {} };
        return null;
      },
    };
    state.pendingDnsServer = { client: 'mihomo', path: 'dns.nameservers', index: 0 };
    const fields = createFields({
      state,
      forms,
      session: { save() { saved++; }, setPath() {} },
      layout: { render() { rendered++; } },
      app: { change: () => false },
    });
    fields.handleChange({ target: fakeInput });
    assert.equal(counter.textContent, '2');

    // Verify data-rerender switch renders synchronously without setTimeout
    let rerenderedSync = false;
    const switchEl = {
      type: 'checkbox',
      checked: true,
      dataset: { bind: 'ipv6' },
      getAttribute: (attr) => (attr === 'role' ? 'switch' : null),
      hasAttribute: (attr) => attr === 'data-rerender',
      closest: () => null,
    };
    const fields2 = createFields({
      state,
      forms,
      session: { save() {}, setPath(obj, p, v) { obj[p] = v; } },
      layout: { render() { rerenderedSync = true; } },
      app: { change: () => false },
    });
    fields2.handleChange({ target: switchEl });
    assert.equal(rerenderedSync, true);
    assert.equal(forms.cfg().ipv6, true);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('sidebar displays counts for both groups and rules including Xray outbound count', async () => {
  const { createApp } = await import('../src/studio/app.js');
  const { createForms } = await import('../src/studio/forms.js');
  const state = createStudioState();
  state.appView = 'config';
  state.page = 'groups';
  state.project.client = 'singbox';
  state.project.clients.singbox.groups.push({
    ...state.project.clients.singbox.groups[0],
    id: 'g2',
    name: 'AUTO',
  });
  state.project.clients.singbox.rules.push({ id: 'r1', name: 'R1', enabled: true, type: 'domain', values: 'example.com', sources: [], policy: 'PROXY' });
  const prevDoc = globalThis.document;
  const prevMM = globalThis.matchMedia;
  globalThis.document = { documentElement: { dataset: {}, style: {} } };
  globalThis.matchMedia = () => ({ matches: false });
  try {
    const forms = createForms({ state, session: {} });
    const app = createApp({ state, forms, layout: { render() {} }, session: { save() {} }, fields: {} });
    const html = app.shell(() => '');
    assert.match(html, /data-page="groups"[\s\S]*?<span class="nav-count">2<\/span>/);
    assert.match(html, /data-page="rules"[\s\S]*?<span class="nav-count">1<\/span>/);

    state.project.client = 'xray';
    state.project.clients.xray.nodes = [{ tag: 'n1', protocol: 'vless' }, { tag: 'n2', protocol: 'trojan' }, { tag: 'n3', protocol: 'vmess' }];
    const xrayHtml = app.shell(() => '');
    assert.match(xrayHtml, /data-page="groups"[\s\S]*?代理出站[\s\S]*?<span class="nav-count">3<\/span>/);
    assert.match(xrayHtml, /<footer class="app-footer">© 2026 Subscription Studio<\/footer>/);
  } finally {
    globalThis.document = prevDoc;
    globalThis.matchMedia = prevMM;
  }
});

test('omitValue stores empty string for official defaults, invert toggles disable_cache, and config peek preserves backendDefault', async () => {
  const { createFields } = await import('../src/studio/fields.js');
  const { createForms } = await import('../src/studio/forms.js');
  const { createApp } = await import('../src/studio/app.js');
  const { createDnsViews } = await import('../src/studio/views/dns.js');
  const state = createStudioState();
  state.project.client = 'singbox';
  const forms = createForms({
    state,
    session: {
      setPath(obj, p, v) {
        const ks = p.split('.');
        let cur = obj;
        for (const k of ks.slice(0, -1)) cur = cur[k];
        cur[ks.at(-1)] = v;
      },
    },
  });
  const fields = createFields({
    state,
    forms,
    session: {
      setPath(obj, p, v) {
        const ks = p.split('.');
        let cur = obj;
        for (const k of ks.slice(0, -1)) cur = cur[k];
        cur[ks.at(-1)] = v;
      },
      save() {},
      markConfigCustom() {},
    },
    layout: { render() {} },
    app: { change: () => false },
  });

  // 1. omitValue writes "" when official default is picked and real value otherwise
  fields.bindValue({ type: 'radio', value: 'system', dataset: { bind: 'general.certStore', omitValue: 'system' } });
  assert.equal(forms.cfg().general.certStore, '');
  fields.bindValue({ type: 'radio', value: 'mozilla', dataset: { bind: 'general.certStore', omitValue: 'system' } });
  assert.equal(forms.cfg().general.certStore, 'mozilla');

  // 2. invert checkbox maps disable_cache switch to dns.cache boolean
  forms.cfg().dns.cache = true;
  fields.bindValue({
    type: 'checkbox',
    checked: true,
    dataset: { bind: 'dns.cache' },
    hasAttribute: (attr) => attr === 'data-invert',
  });
  assert.equal(forms.cfg().dns.cache, false);

  // 3. sing-box DNS puts 默认设置 first and renders disable_cache with .label-key
  const dnsViews = createDnsViews({
    forms,
    state,
    layout: { heading: () => '', withInspector: (x) => x },
  });
  const dnsHtml = dnsViews.dnsView();
  assert.match(dnsHtml, /data-tab="general"[\s\S]*?默认设置[\s\S]*?data-tab="servers"[\s\S]*?data-tab="rules"/);
  assert.match(dnsHtml, /禁用 DNS 缓存 <span class="label-key">disable_cache<\/span>/);
  assert.doesNotMatch(dnsHtml, /控制运行时内存缓存/);

  // 4. Peeking at config view does not overwrite backendDefault, and previewEditMode blocks view switching
  const prevDoc = globalThis.document;
  const prevMM = globalThis.matchMedia;
  globalThis.document = { documentElement: { dataset: {}, style: {} } };
  globalThis.matchMedia = () => ({ matches: false });
  try {
    state.project.client = 'mihomo';
    state.project.clients.mihomo.templateId = null;
    state.project.clients.mihomo.backendDefault = true;
    const app = createApp({ state, forms, layout: { render() {} }, session: { save() {} }, fields });
    await app.click({ target: { closest: (sel) => (sel === '[data-app-view]' ? { dataset: { appView: 'config' } } : null) } });
    assert.equal(state.appView, 'config');
    assert.equal(state.project.clients.mihomo.backendDefault, true);
    assert.equal(state.project.clients.mihomo.templateId, null);

    state.previewEditMode = true;
    await assert.rejects(
      () => app.click({ target: { closest: (sel) => (sel === '[data-app-view]' ? { dataset: { appView: 'convert' } } : null) } }),
      /完整配置编辑/,
    );
  } finally {
    globalThis.document = prevDoc;
    globalThis.matchMedia = prevMM;
  }
});

