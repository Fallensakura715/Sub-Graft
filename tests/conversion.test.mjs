import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackendLink, buildImportUrl, sourceStats, sourceDates } from '../src/utils/conversion.js';
import { newProject, stripSecrets, validateProject } from '../src/shared/model.js';

test('backend default links encode multiple sources and change target without template parameters', () => {
  const project = newProject();
  project.backend = 'https://converter.example/prefix';
  project.subscriptions = [{url:'https://source.example/sub?a=1&token=secret'},{url:'https://second.example/节点'}];
  let link = new URL(buildBackendLink(project));
  assert.equal(link.pathname, '/prefix/sub');
  assert.equal(link.searchParams.get('url'), project.subscriptions.map(s=>s.url).join('|'));
  assert.equal(link.searchParams.get('target'), 'clash');
  assert.equal(link.searchParams.has('config'), false);
  project.client = 'singbox';
  assert.equal(new URL(buildBackendLink(project)).searchParams.get('target'), 'singbox');
  project.subscriptions = [];
  assert.equal(buildBackendLink(project), '');
});

test('import protocol can differ from generated config client', () => {
  const project = newProject();project.subscriptions=[{url:'https://source.example/sub'}];
  const link = buildBackendLink(project);
  assert.ok(buildImportUrl(link,'loon').startsWith('loon://'));
  assert.equal(new URL(link).searchParams.get('target'),'clash');
  assert.equal(project.client,'mihomo');
  assert.ok(buildImportUrl(link,'shadowrocket').startsWith('sub://'));
});

test('subscription stats distinguish missing metadata, remaining traffic, and expired plans', () => {
  assert.equal(sourceStats({}).traffic, '未提供流量信息');
  const now = Date.now(), total = 10 * 1024 ** 3;
  const stats = sourceStats({info:{total,upload:1024**3,download:1024**3,expire:(now+2*86400000)/1000}},now);
  assert.equal(stats.traffic,'8.0 GB / 10.0 GB');
  assert.equal(stats.percent,80);
  assert.equal(stats.expiry,'2 天后到期');
  assert.equal(sourceStats({info:{expire:(now-1000)/1000}},now).expiry,'已到期');
});

test('preferences survive reload and ordinary backups remove per-source nodes', () => {
  const project=newProject();
  project.preferences={defaultClient:'loon',defaultBackend:'https://backend.example',theme:'dark',backends:[{id:'test',name:'Private',url:'https://backend.example'}]};
  project.subscriptions=[{url:'https://secret.example',nodesByClient:{mihomo:[{password:'secret-node'}]}}];
  const backup=stripSecrets(project);
  assert.equal(backup.subscriptions[0].url,'');
  assert.deepEqual(backup.subscriptions[0].nodesByClient,{});
  assert.deepEqual(validateProject(backup).preferences,project.preferences);

  project.preferences.editorTheme='one-dark';
  assert.equal(validateProject(stripSecrets(project)).preferences.editorTheme,'one-dark');
  project.preferences.editorTheme='invalid-theme';
  assert.equal(validateProject(project).preferences.editorTheme,undefined);
  project.preferences.surfaceStyle='tray';
  assert.equal(validateProject(project).preferences.surfaceStyle,undefined);
});

test('subscription dates preserve distinct updated and expiry timestamps', () => {
  assert.deepEqual(sourceDates({ updatedAt: 'invalid', info: { expire: 0 } }), { updated: '尚未更新', expires: '未提供' });
  const dates = sourceDates({ updatedAt: '2026-11-19T12:00:00Z', info: { expire: Date.parse('2027-01-15T12:00:00Z') / 1000 } });
  assert.match(dates.updated, /2026\/11\/19/);
  assert.match(dates.expires, /2027\/01\/15/);
});
