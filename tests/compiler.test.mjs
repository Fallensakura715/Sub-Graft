import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPreset} from '../presets.mjs';
import {compile,deepMerge,sources} from '../compiler.mjs';
import {CLIENTS} from '../public/model.js';

const clients=['mihomo','singbox','loon','quantumultx','shadowrocket'];
const resolveRules=config=>Object.fromEntries(sources(config).map(file=>[file.url,'DOMAIN-SUFFIX,example.org']));

test('client catalog exposes independent FakeIP and RealIP templates without Surge',()=>{
  assert.deepEqual(Object.keys(CLIENTS),clients);
  for(const client of clients)for(const mode of ['fakeip','realip']){
    const config=createPreset(client,mode);
    assert.equal(config.templateId,mode);
    assert.ok(config.templateName.includes(mode==='fakeip'?'FakeIP':'RealIP'));
  }
});

test('all client templates compile with the provided default configurations',()=>{
  for(const client of clients)for(const mode of ['fakeip','realip']){
    const config=createPreset(client,mode);
    const result=compile(config,client,{mode:'template',resolvedRules:resolveRules(config)});
    assert.deepEqual(result.errors,[],client+' '+mode);
    assert.ok(result.text.length>100,client+' '+mode);
  }
});

test('sing-box 1.15 preserves native route and DNS rules and does not emit tun stack',async()=>{
  const config=createPreset('singbox','fakeip');
  const original=JSON.parse(await readFile(new URL('../public/defaults/singbox-1.15.json',import.meta.url),'utf8'));
  const result=compile(config,'singbox',{mode:'template'});
  assert.deepEqual(result.errors,[]);
  const output=JSON.parse(result.text);
  assert.equal(output.outbounds.length,original.outbounds.length);
  assert.equal(output.route.rule_set.length,original.route.rule_set.length);
  assert.ok(output.route.rules.some(rule=>rule.action==='sniff'));
  assert.ok(output.route.rules.some(rule=>rule.action==='resolve'));
  assert.equal(output.dns.rules.length,original.dns.rules.length);
  assert.ok(output.dns.servers.some(server=>server.type==='fakeip'));
  assert.ok(!('stack' in output.inbounds.find(inbound=>inbound.type==='tun')));
  assert.equal(config.nativeBase.experimental.clash_api.secret,'');
  assert.equal(config.panel.secret,'');
  assert.ok(!('clash_api' in output.experimental));

  const realip=JSON.parse(compile(createPreset('singbox','realip'),'singbox',{mode:'template'}).text);
  assert.ok(!realip.dns.servers.some(server=>server.type==='fakeip'));
});

test('sing-box panel fields use the panel editor and only emit the current token when enabled',()=>{
  const config=createPreset('singbox','realip');
  assert.ok(config.panel.listen);
  assert.ok(config.panel.ui);
  config.panel.enabled=true;
  config.panel.secret='qa-panel-token';
  const result=compile(config,'singbox',{mode:'template'});
  assert.deepEqual(result.errors,[]);
  assert.equal(JSON.parse(result.text).experimental.clash_api.secret,'qa-panel-token');
});

test('Mihomo conversion uses its own YAML fields and preserves default groups and rules',()=>{
  const config=createPreset('mihomo','fakeip');
  const result=compile(config,'mihomo',{mode:'template'});
  assert.deepEqual(result.errors,[]);
  assert.equal(result.extension,'yaml');
  assert.ok(result.config.dns['fake-ip-range']);
  assert.ok(result.config['proxy-groups'].length>=20);
  assert.ok(result.config.rules.some(rule=>rule.startsWith('RULE-SET,')));
  assert.ok(result.config.rules.some(rule=>rule==='MATCH,'+config.final));
});

test('native JSON/YAML extensions merge into the relevant client output',()=>{
  const mihomo=createPreset('mihomo','realip');
  mihomo.nativeExtensions.dns='dns:\n  nameserver:\n    - https://9.9.9.9/dns-query\nprofile:\n  store-selected: true';
  const yaml=compile(mihomo,'mihomo',{mode:'template'});
  assert.deepEqual(yaml.errors,[]);
  assert.deepEqual(yaml.config.dns.nameserver,['https://9.9.9.9/dns-query']);
  assert.equal(yaml.config.profile['store-selected'],true);

  const singbox=createPreset('singbox','realip');
  singbox.nativeExtensions.dns='{"dns":{"independent_cache":true}}';
  const json=compile(singbox,'singbox',{mode:'template'});
  assert.deepEqual(json.errors,[]);
  assert.equal(JSON.parse(json.text).dns.independent_cache,true);
});

test('deep merge rejects prototype-pollution keys',()=>{
  assert.throws(()=>deepMerge({},JSON.parse('{"constructor":{"prototype":{"polluted":true}}}')),/无效字段/);
});
