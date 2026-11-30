import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPreset} from '../src/server/presets.mjs';
import {compile,deepMerge,sources,validateConfigText,validateConf,parseIni,parseJsonc,extractConfigSection} from '../src/server/compiler.mjs';
import {CLIENTS,SUBSCRIPTION_ALL_ID,SUBSCRIPTION_MANUAL_ID,defaultClient,newProject,newRule,ruleTypeField,ruleTypeLabel,ruleTypesFor,validateProject,prepareMitmEntries,stripSecrets,activeClientConfig,entryStateKey} from '../src/shared/model.js';
import {normalizeList} from '../src/server/rule-adapter.mjs';

const clients=['mihomo','singbox','loon','quantumultx','shadowrocket'];
const resolveRules=config=>Object.fromEntries(sources(config).map(file=>[file.url,'DOMAIN-SUFFIX,example.org']));

test('entry switches omit disabled rules, groups, DNS entries, and native extensions from compiled output',()=>{
  const config=createPreset('singbox','realip'), rule=newRule(), group={...config.groups[0],id:'disabled-group',name:'Disabled group'},
    server={id:'disabled-server',tag:'disabled-server',type:'local'}, dnsRule={id:'disabled-dns-rule',type:'domain',values:'disabled.example',server:config.dns.final,action:'reject'},
    extension={id:'disabled-extension',name:'Disabled extension',values:'{"route":{"auto_detect_interface":false}}'};
  rule.name='Disabled route';rule.values='disabled-route.example';rule.policy='DIRECT';
  config.rules.push(rule);config.groups.push(group);config.dns.servers.push(server);config.dns.rules.push(dnsRule);config.nativeExtensionEntries.rules.push(extension);
  config.mitm={hostname:'disabled.example\nretained.example'};
  config.dns.nameservers='disabled.example\nretained.example';
  Object.assign(config.entryEnabled,{
    [entryStateKey('rules',rule)]:false,[entryStateKey('groups',group)]:false,
    [entryStateKey('dns.servers',server)]:false,[entryStateKey('dns.rules',dnsRule)]:false,
    [entryStateKey('extensions:rules',extension)]:false,[entryStateKey('mitm.hostnames','disabled.example',0)]:false,
    [entryStateKey('dns.textServers:dns.nameservers','disabled.example',0)]:false,
  });
  const active=activeClientConfig(config), result=compile(config,'singbox',{mode:'template'});
  assert.deepEqual(result.errors,[]);
  assert.ok(!active.rules.some(item=>item.id===rule.id));
  assert.ok(!active.groups.some(item=>item.id===group.id));
  assert.ok(!active.dns.servers.some(item=>item.id===server.id));
  assert.ok(!active.dns.rules.some(item=>item.id===dnsRule.id));
  assert.ok(!active.nativeExtensionEntries.rules.some(item=>item.id===extension.id));
  assert.ok(!active.mitm.hostname.includes('disabled.example'));
  assert.equal(active.dns.nameservers,'retained.example');
  assert.ok(!JSON.stringify(result.config).includes('disabled-route.example'));
  assert.ok(!result.config.outbounds.some(item=>item.tag==='Disabled group'));
  assert.ok(!result.config.dns.servers.some(item=>item.tag==='disabled-server'));
  assert.ok(!result.config.dns.rules.some(item=>item.domain?.includes('disabled.example')));
  assert.equal(result.config.route.auto_detect_interface,true);
  assert.ok(config.rules.some(item=>item.id===rule.id));
});

test('MITM category switches remove prepared rewrite and script entries by section',()=>{
  const config=createPreset('loon','realip');
  config.mitm.rewrite='^https://example.com/old url 302 https://example.com/new';
  config.mitm.script='http-request ^https://example.com/ script-path=example.js';
  prepareMitmEntries(config,'loon');
  config.entryEnabled={
    [entryStateKey('mitm.entries','rewrite')]:false,
    [entryStateKey('mitm.entries','script')]:false,
  };
  const active=activeClientConfig(config), result=compile(config,'loon',{mode:'template',resolvedRules:resolveRules(config)});
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(active.nativeExtensionEntries.mitm,[]);
  assert.doesNotMatch(result.text,/example\.com|\[Rewrite\]|\[Script\]/);
});

test('client catalog exposes independent FakeIP and RealIP templates without Surge',()=>{
  assert.deepEqual(Object.keys(CLIENTS),['mihomo','singbox','xray','loon','quantumultx','shadowrocket']);
  for(const client of clients)for(const mode of ['fakeip','realip']){
    const config=createPreset(client,mode);
    assert.equal(config.templateId,mode);
    assert.ok(config.templateName.includes(mode==='fakeip'?'FakeIP':'RealIP'));
  }
});

test('section drag order persists per client and rejects unknown entries',()=>{
  const project=newProject();
  project.uiOrder.mihomo.inboundEntries=['tun','mixed','other'];
  project.uiOrder.loon.mitmEntries=['script','https'];
  const restored=validateProject(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(restored.uiOrder.mihomo.inboundEntries,['tun','mixed']);
  assert.deepEqual(restored.uiOrder.loon.mitmEntries,['script','https','rewrite']);
  assert.deepEqual(restored.uiOrder.singbox.inboundEntries,['mixed','tun']);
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

test('sing-box combines rule_set and scalar clash_mode in route and DNS rules', () => {
  const config = createPreset('singbox', 'fakeip');
  const route = config.rules.find((rule) => rule.type === 'ruleset');
  route.nativeRule.clash_mode = 'rule';
  const dns = config.dns.rules.find((rule) => rule.type === 'rule_set');
  dns.nativeRule.clash_mode = 'global';
  const compiled = compile(config, 'singbox');
  assert.deepEqual(compiled.errors, []);
  assert.ok(compiled.config.route.rules.some((rule) => rule.rule_set && rule.clash_mode === 'rule'));
  assert.ok(compiled.config.dns.rules.some((rule) => rule.rule_set && rule.clash_mode === 'global'));
  assert.ok(compiled.config.dns.rules.some((rule) => rule.clash_mode === 'direct'));
  route.nativeRule.clash_mode = '';
  assert.ok(!compile(config, 'singbox').config.route.rules.some(
    (rule) => rule.rule_set && rule.clash_mode === 'rule',
  ));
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

test('Quantumult X remote HOST aliases compile to native Loon and Shadowrocket rules',()=>{
  const remote='HOST,exact.example.org,old-policy\nhost-suffix,example.com,old-policy\nHOST-KEYWORD,video,old-policy\nIP6-CIDR,2001:db8::/32,old-policy,no-resolve\nDEST-PORT,443,old-policy';
  for(const client of ['loon','shadowrocket']){
    const config=createPreset(client,'realip');
    const resolvedRules=Object.fromEntries(sources(config).map(file=>[file.url,remote]));
    const result=compile(config,client,{resolvedRules});
    assert.deepEqual(result.errors,[],client);
    for(const prefix of ['DOMAIN,exact.example.org,','DOMAIN-SUFFIX,example.com,','DOMAIN-KEYWORD,video,','IP-CIDR6,2001:db8::/32,','DST-PORT,443,']) assert.ok(result.text.includes(prefix),client+' '+prefix);
    assert.ok(!result.text.includes('old-policy'));
  }
  assert.throws(()=>normalizeList('HOST-WILDCARD,*.example.com'),/无法无损转换/);
});

test('large inline rule sets compile without exceeding the argument limit',()=>{
  const count=150000;
  const values=Array.from({length:count},(_,index)=>'DOMAIN,rule-'+index+'.example.com').join('\n');
  const url='https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/large.list';
  for(const client of ['loon','quantumultx','shadowrocket']){
    const config=defaultClient(client);config.templateId='custom';
    config.rules=[{...newRule(),type:'ruleset',policy:'DIRECT',sources:[{name:'large',path:'large.list',ext:'list',url}]}];
    const result=compile(config,client,{resolvedRules:{[url]:values}});
    assert.deepEqual(result.errors,[],client);
    assert.ok(result.text.includes('rule-0.example.com'),client);
    assert.ok(result.text.includes('rule-'+(count-1)+'.example.com'),client);
    assert.equal(result.text.split('\n').filter(line=>/rule-\d+\.example\.com/.test(line)).length,count,client);
  }
});

test('custom rules retain their position, native syntax, and disabled state for every client',()=>{
  for(const client of clients){
    const config=defaultClient(client);config.templateId='custom';
    const json=client==='singbox';
    const first={...newRule(),type:'domain',values:'before.example',policy:'DIRECT'};
    const last={...newRule(),type:'domain',values:'after.example',policy:'DIRECT'};
    const values=json?'[{"domain":["custom.example"],"action":"reject"},{"domain":["second.example"],"action":"route","outbound":"DIRECT"}]':client==='mihomo'?'- DOMAIN,custom.example,REJECT\n- DOMAIN,second.example,DIRECT':(client==='quantumultx'?'host':'DOMAIN')+',custom.example,REJECT\n'+(client==='quantumultx'?'host':'DOMAIN')+',second.example,DIRECT';
    config.rules=[first,{...newRule(),type:'custom',name:'手写规则',values},last,{...newRule(),type:'custom',enabled:false,values:'invalid'}];
    const result=compile(config,client);
    assert.deepEqual(result.errors,[],client);
    assert.ok(result.text.indexOf('before.example')<result.text.indexOf('custom.example'));
    assert.ok(result.text.indexOf('custom.example')<result.text.indexOf('second.example'));
    assert.ok(result.text.indexOf('second.example')<result.text.indexOf('after.example'));
    assert.match(result.text,json?/\/\/\s*invalid/:/#\s*(?:-\s*)?invalid/);
    if(json)assert.equal(parseJsonc(result.text).route.rules.find(r=>r.domain?.includes('custom.example')).action,'reject');
  }
});

test('Mihomo custom rules accept unprefixed multiline native rules',()=>{
  const config=defaultClient('mihomo');config.templateId='custom';
  config.rules=[{...newRule(),type:'custom',values:'DOMAIN,one.example,DIRECT\nDOMAIN,two.example,REJECT'}];
  const result=compile(config,'mihomo');
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.config.rules.slice(0,2),['DOMAIN,one.example,DIRECT','DOMAIN,two.example,REJECT']);
});

test('custom DNS JSON inserts objects in order and reports malformed fragments',()=>{
  const config=defaultClient('singbox');config.templateId='custom';
  config.dns.rules=[{id:'one',type:'custom',name:'手写 DNS',values:'[{"domain_suffix":["example.com"],"action":"route","server":"dns-local"},{"query_type":["AAAA"],"action":"reject"}]'}];
  const result=compile(config,'singbox');
  assert.deepEqual(result.errors,[]);
  assert.equal(parseJsonc(result.text).dns.rules.length,2);
  assert.equal(parseJsonc(result.text).dns.rules[1].action,'reject');
  config.dns.rules[0].values='{invalid';
  assert.ok(compile(config,'singbox').errors.some(e=>e.includes('手写 DNS')));
  config.dns.rules=[];
  config.rules=[{...newRule(),type:'custom',name:'手写分流',values:'{"route":{"rules":[]}}'}];
  config.rules[0].values='[]';
  assert.ok(compile(config,'singbox').errors.length);
});

test('rule choices show supported client field names without a custom rule option',()=>{
  for(const client of clients){
    const types=ruleTypesFor(client);
    assert.ok(!types.some(([type])=>type==='custom'));
    const domain=types.find(([type])=>type==='domain')[1];
    const field=client==='singbox'?'domain':client==='quantumultx'?'host':'DOMAIN';
    assert.match(domain,new RegExp('^'+field+'（[^）]+）$'));
    if(!['mihomo','singbox'].includes(client))assert.ok(!types.some(([type])=>type==='process_name'));
  }
});

test('multiple native YAML, JSON, and CONF fragments are validated and compiled in order',()=>{
  const mihomo=createPreset('mihomo','realip');
  mihomo.nativeExtensionEntries.dns=[
    {id:'first',name:'上游',values:'dns:\n  nameserver:\n    - https://9.9.9.9/dns-query'},
    {id:'second',name:'缓存',values:'profile:\n  store-selected: true'},
  ];
  const yaml=compile(mihomo,'mihomo');
  assert.deepEqual(yaml.errors,[]);
  assert.deepEqual(yaml.config.dns.nameserver,['https://9.9.9.9/dns-query']);
  assert.equal(yaml.config.profile['store-selected'],true);

  const singbox=createPreset('singbox','realip');
  singbox.nativeExtensionEntries.dns=[{id:'first',name:'DNS',values:'{"dns":{"independent_cache":true}}'}];
  const json=compile(singbox,'singbox');
  assert.deepEqual(json.errors,[]);
  assert.equal(JSON.parse(json.text).dns.independent_cache,true);

  const loon=createPreset('loon','realip');
  loon.nativeExtensionEntries.mitm=[{id:'first',name:'Rewrite',values:'[Rewrite]\n^https://example.com/old url 302 https://example.com/new'}];
  const conf=compile(loon,'loon',{resolvedRules:resolveRules(loon)});
  assert.deepEqual(conf.errors,[]);
  assert.match(conf.text,/\[Rewrite\][\s\S]*https:\/\/example\.com\/new/);
});

test('editable client configurations and native fragments reject malformed formats',()=>{
  assert.deepEqual(validateConfigText('mihomo','dns:\n  enable: true').errors,[]);
  assert.ok(validateConfigText('mihomo','dns: [').errors.length);
  assert.deepEqual(validateConfigText('singbox','{"dns":{"rules":[]}}').errors,[]);
  assert.ok(validateConfigText('singbox','{"dns": [}').errors.length);
  assert.deepEqual(validateConfigText('loon','[Rewrite]\n^https://example.com/old 302').errors,[]);
  assert.ok(validateConfigText('loon','rewrite_local =').errors.length);
  assert.deepEqual(validateConf('[MITM]\nhostname = example.com')['MITM'],['hostname = example.com']);
});

test('section extraction keeps native INI groups while excluding unrelated sections',()=>{
  const config=createPreset('loon','realip');
  const compiled=compile(config,'loon',{mode:'template',resolvedRules:resolveRules(config)});
  const dns=extractConfigSection(compiled,'loon','dns');
  const groups=extractConfigSection(compiled,'loon','groups');
  assert.match(dns.text,/\[General\]/);
  assert.match(dns.text,/dns-server =/);
  assert.doesNotMatch(dns.text,/\[Proxy Group\]/);
  assert.match(groups.text,/\[Proxy Group\]/);
  assert.doesNotMatch(groups.text,/\[General\]/);
  const singbox=createPreset('singbox','realip');
  const mitm=extractConfigSection(compile(singbox,'singbox',{mode:'template',resolvedRules:resolveRules(singbox)}),'singbox','mitm');
  assert.equal(mitm.text,'');
});

test('section previews expose only native sections for every supported client',()=>{
  for(const client of clients){
    const config=createPreset(client,'realip');
    const compiled=compile(config,client,{mode:'template',resolvedRules:resolveRules(config)});
    assert.deepEqual(compiled.errors,[],client);
    const dns=extractConfigSection(compiled,client,'dns');
    const rules=extractConfigSection(compiled,client,'rules');
    assert.deepEqual(dns.errors,[],client+' DNS');
    assert.deepEqual(rules.errors,[],client+' rules');
    assert.ok(dns.text.length>0,client+' DNS output');
    assert.ok(rules.text.length>0,client+' rules output');
    if(compiled.config){
      assert.ok(Object.keys(JSON.parse(JSON.stringify(dns.config || {}))).length>0,client+' DNS keys');
      assert.ok(Object.keys(rules.config || {}).length>0,client+' rule keys');
      assert.equal(extractConfigSection(compiled,client,'mitm').text,'',client+' unsupported MITM');
    }else{
      const sections=Object.keys(parseIni(dns.text)).map(name=>name.toLowerCase());
      assert.ok(sections.every(name=>['dns','general','host'].includes(name)),client+' DNS isolation');
      const ruleSections=Object.keys(parseIni(rules.text)).map(name=>name.toLowerCase());
      assert.ok(ruleSections.every(name=>['rule','remote rule','filter_local','filter_remote'].includes(name)),client+' rule isolation');
    }
  }
});

test('saved section edits replace their native section in generated output and stay out of automatic storage',()=>{
  for(const client of ['singbox','mihomo','loon']){
    const config=createPreset(client,'realip');
    config.sectionOverrides={dns:client==='singbox'?' {"dns":{"servers":[],"final":"custom-dns"}}':client==='mihomo'?'dns:\n  enable: false\n  nameserver: [9.9.9.9]':'[General]\ndns-server = 9.9.9.9'};
    const result=compile(config,client,{mode:'template',resolvedRules:resolveRules(config)});
    assert.deepEqual(result.errors,[],client);
    if(client==='singbox'){
      assert.deepEqual(result.config.dns,{servers:[],final:'custom-dns'});
      assert.ok(result.config.route.rules.length);
    }else if(client==='mihomo'){
      assert.deepEqual(result.config.dns,{enable:false,nameserver:['9.9.9.9']});
      assert.ok(result.config.rules.length);
    }else{
      assert.deepEqual(parseIni(result.text).General,['dns-server = 9.9.9.9']);
      assert.ok(parseIni(result.text).Rule.length);
    }
    assert.deepEqual(stripSecrets({clients:{[client]:config}}).clients[client].sectionOverrides,{});
  }
});

test('adjacent Quantumult X static-resource rules share one ordered editable rule',()=>{
  const config=createPreset('quantumultx','realip');
  const matches=config.rules.filter(rule=>rule.policy==='漫画静态资源'&&rule.type==='domain_suffix');
  const [comics]=matches;
  assert.ok(comics);
  assert.equal(comics.name,'');
  assert.ok(comics.values.includes('twmanga.com'));
  assert.ok(comics.values.includes('manhuagui.com'));
  assert.equal(matches.length,1);
  const result=compile(config,'quantumultx');
  assert.deepEqual(result.errors,[]);
  assert.ok(result.text.includes('host-suffix,twmanga.com,漫画静态资源'));
  assert.ok(result.text.includes('host-suffix,manhuagui.com,漫画静态资源'));
});

test('remote rewrite sources become independent ordered fragments without duplicate or deleted sources',async()=>{
  const original=parseIni(await readFile(new URL('../public/defaults/ios-default.conf',import.meta.url),'utf8')).rewrite_remote;
  const config=createPreset('quantumultx','realip');
  assert.equal(config.nativeExtensionEntries.mitm.length,original.length);
  assert.ok(!parseIni(config.nativeIni).rewrite_remote);
  const first=compile(config,'quantumultx');
  assert.deepEqual(first.errors,[]);
  assert.deepEqual(parseIni(first.text).rewrite_remote,original);
  const [removed]=config.nativeExtensionEntries.mitm.splice(1,1);
  config.nativeExtensionEntries.mitm.reverse();
  const second=compile(config,'quantumultx');
  assert.deepEqual(second.errors,[]);
  assert.deepEqual(parseIni(second.text).rewrite_remote,original.filter((_,index)=>index!==1).reverse());
  assert.ok(!second.text.includes(removed.values.split('\n')[1]));
});

test('legacy local rewrite and custom fragments migrate once and preserve separate sources with URL queries',()=>{
  const project=newProject(),config=project.clients.quantumultx;
  config.templateId='custom';
  config.nativeIni='[rewrite_remote]\nhttps://example.com/rewrite?source=first, tag=one\nhttps://example.com/rewrite?source=second, tag=two';
  config.mitm.rewrite='^https://example.com/old url 302 https://example.com/new';
  config.nativeExtensions.mitm='[mitm]\nhostname = example.com';
  const migrated=validateProject(project).clients.quantumultx;
  assert.equal(migrated.nativeExtensionEntries.mitm.length,4);
  prepareMitmEntries(migrated,'quantumultx');
  assert.equal(migrated.nativeExtensionEntries.mitm.length,4);
  const result=compile(migrated,'quantumultx');
  assert.deepEqual(result.errors,[]);
  assert.equal(parseIni(result.text).rewrite_remote.length,2);
  assert.deepEqual(parseIni(result.text).rewrite_local,[config.mitm.rewrite]);
  assert.throws(()=>validateConf('[Rewrite]\n^example url reject\n[Malformed'),/第 3 行/);
  migrated.nativeExtensionEntries.mitm.push({id:'secret',name:'证书',values:'[mitm]\np12 = certificate'});
  const saved=stripSecrets({clients:{quantumultx:migrated},subscriptions:[]});
  assert.equal(saved.clients.quantumultx.nativeExtensionEntries.mitm.at(-1).values,'');
  assert.equal(saved.clients.quantumultx.nativeExtensionEntries.mitm[0].values,migrated.nativeExtensionEntries.mitm[0].values);
});

test('sing-box 1.15 omits removed block/dns outbounds, compiles ad blocking via action reject, and reports structured error sections',()=>{
  for(const mode of ['fakeip','realip']){
    const config=createPreset('singbox',mode);
    const result=compile(config,'singbox',{mode:'template'});
    assert.deepEqual(result.errors,[]);
    const out=result.config;
    assert.ok(!out.outbounds.some(o=>o.type==='block'||o.type==='dns'),`no block/dns outbound in ${mode}`);
    assert.ok(!out.outbounds.some(o=>(o.outbounds||[]).includes('🔴 REJECT')),`no REJECT inside selector in ${mode}`);
    const adsRule=out.route.rules.find(r=>r.rule_set==='Category-Ads-All'||(Array.isArray(r.rule_set)&&r.rule_set.includes('Category-Ads-All')));
    assert.ok(adsRule,'Category-Ads-All route rule should exist');
    assert.equal(adsRule.action,'reject');
    assert.equal(adsRule.outbound,undefined);
  }

  // Putting REJECT in a sing-box selector produces structured groups error
  const badGroup=createPreset('singbox','realip');
  badGroup.groups[0].members.push('REJECT');
  const groupRes=compile(badGroup,'singbox',{mode:'template'});
  assert.ok(groupRes.errors.length>0);
  assert.ok(groupRes.errorDetails.some(d=>d.section==='groups'&&d.message.includes('block')));

  // Injecting a block outbound via advanced JSON is also rejected with section: groups
  const badAdv=createPreset('singbox','realip');
  badAdv.advanced='{"outbounds":[{"type":"block","tag":"blk"}]}';
  const advRes=compile(badAdv,'singbox',{mode:'template'});
  assert.ok(advRes.errors.length>0);
  assert.equal(advRes.errorDetails[0].section,'groups');

  // Verify structured errorDetails across multiple sections without regex guessing
  const broken=defaultClient('singbox');
  broken.templateId=null;
  broken.final='MISSING_GROUP';
  broken.dns.final='MISSING_DNS';
  broken.inbounds[0].port=99999;
  const brokenRes=compile(broken,'singbox',{mode:'full'});
  const sections=new Set(brokenRes.errorDetails.map(d=>d.section));
  assert.ok(sections.has('convert'));
  assert.ok(sections.has('rules'));
  assert.ok(sections.has('dns'));
  assert.ok(sections.has('inbounds'));
});

test('rule type labels drop redundant English/Chinese duplicates and section previews scope warnings to the active section',()=>{
  assert.equal(ruleTypeLabel('ip_cidr','mihomo'),'IP-CIDR');
  assert.equal(ruleTypeLabel('ip_cidr','singbox'),'ip_cidr');
  assert.equal(ruleTypeLabel('ip_cidr','quantumultx'),'ip-cidr / ip6-cidr');
  assert.equal(ruleTypeLabel('user_agent','loon'),'USER-AGENT');
  assert.equal(ruleTypeField('ruleset','mihomo'),'RULE-SET');
  assert.equal(ruleTypeField('ruleset','singbox'),'rule_set');

  const config=createPreset('mihomo','fakeip');
  config.panel.enabled=true;
  config.panel.secret='';
  const fullCompiled=compile(config,'mihomo',{mode:'template'});
  assert.ok(fullCompiled.warnings.some(w=>w.includes('面板 token 为空')));
  assert.ok(fullCompiled.warnings.some(w=>w.includes('无订阅节点的基础模板')));

  const dnsSection=extractConfigSection(fullCompiled,'mihomo','dns');
  assert.deepEqual(dnsSection.warnings,[]);

  const panelSection=extractConfigSection(fullCompiled,'mihomo','panel');
  assert.equal(panelSection.warnings.length,1);
  assert.match(panelSection.warnings[0],/面板 token 为空/);
});

test('sing-box 1.15 route and DNS rules compile explicit action fields and action-specific options',()=>{
  const config=defaultClient('singbox');
  config.templateId='custom';
  config.rules=[
    {...newRule(),type:'all',action:'sniff',sniffer:'tls\nhttp',actionTimeout:'300ms'},
    {...newRule(),type:'protocol',values:'dns',action:'hijack-dns'},
    {...newRule(),type:'domain_suffix',values:'ads.example',action:'reject',rejectMethod:'drop',noDrop:true},
    {...newRule(),type:'domain_suffix',values:'resolve.example',action:'resolve',resolveServer:'dns-local',resolveStrategy:'prefer_ipv4'},
    {...newRule(),type:'domain_suffix',values:'bypass.example',action:'bypass',policy:'DIRECT'},
    {...newRule(),type:'domain_suffix',values:'opt.example',action:'route-options'},
  ];
  config.dns.rules=[
    {id:'dr1',type:'domain_suffix',values:'block.example',action:'reject',rejectMethod:'drop',noDrop:true},
    {id:'dr2',type:'domain_suffix',values:'opt.example',action:'route-options',disableCache:true},
    {id:'dr3',type:'domain',values:'fixed.example',action:'predefined',rcode:'NOERROR',answer:'fixed.example. IN A 127.0.0.1'},
  ];
  const result=compile(config,'singbox',{mode:'template'});
  assert.deepEqual(result.errors,[]);
  const rules=result.config.route.rules;
  assert.deepEqual(rules[0],{action:'sniff',sniffer:['tls','http'],timeout:'300ms'});
  assert.deepEqual(rules[1],{protocol:['dns'],action:'hijack-dns'});
  assert.deepEqual(rules[2],{domain_suffix:['ads.example'],action:'reject',method:'drop',no_drop:true});
  assert.deepEqual(rules[3],{domain_suffix:['resolve.example'],action:'resolve',server:'dns-local',strategy:'prefer_ipv4'});
  assert.deepEqual(rules[4],{domain_suffix:['bypass.example'],action:'bypass',outbound:'DIRECT'});
  assert.deepEqual(rules[5],{domain_suffix:['opt.example'],action:'route-options'});

  const dnsRules=result.config.dns.rules;
  assert.equal(dnsRules[0].action,'reject');
  assert.equal(dnsRules[0].method,'drop');
  assert.equal(dnsRules[0].no_drop,true);
  assert.equal(dnsRules[0].server,undefined);
  assert.equal(dnsRules[1].action,'route-options');
  assert.equal(dnsRules[1].disable_cache,true);
  assert.equal(dnsRules[1].server,undefined);
  assert.equal(dnsRules[2].action,'predefined');
  assert.equal(dnsRules[2].rcode,'NOERROR');
  assert.deepEqual(dnsRules[2].answer,['fixed.example. IN A 127.0.0.1']);

  // Invalid resolve server is caught with structured rules section
  config.rules[3].resolveServer='missing-dns';
  const bad=compile(config,'singbox',{mode:'template'});
  assert.ok(bad.errors.length>0);
  assert.equal(bad.errorDetails[0].section,'rules');
});

test('sing-box blank action omits action key, full outbounds compile cleanly with dial fields and secret stripping',()=>{
  const config=defaultClient('singbox');
  config.templateId='custom';
  config.rules=[
    {...newRule(),type:'domain_suffix',values:'plain.example',action:'',policy:'PROXY'},
  ];
  config.dns.rules=[
    {id:'dr-blank',type:'domain_suffix',values:'dns-plain.example',action:'',server:'dns-local'},
  ];
  config.groups=[
    {id:'g-sel',name:'PROXY',type:'select',includeSubscriptions:[],members:['DIRECT','direct-custom','socks-out'],defaultMember:'direct-custom',interruptExistConnections:false,nativeObject:{type:'selector',tag:'PROXY',interrupt_exist_connections:true,url:'stale'}},
    {id:'g-ut',name:'AUTO',type:'url-test',includeSubscriptions:[],members:['DIRECT'],url:'https://cp.cloudflare.com',interval:'5m0s',tolerance:80,idleTimeout:'30m',interruptExistConnections:true,nativeObject:{type:'selector',default:'stale'}},
    {id:'g-dir',name:'direct-custom',type:'direct',bindInterface:'eth0',routingMark:'255',tcpFastOpen:true,domainResolver:'dns-local',networkStrategy:'prefer_ipv4'},
    {id:'g-socks',name:'socks-out',type:'socks',server:'127.0.0.1',serverPort:1080,username:'alice',password:'top-secret',detour:'direct-custom',values:'{"version":"5"}'},
  ];
  const result=compile(config,'singbox',{mode:'template'});
  assert.deepEqual(result.errors,[]);
  const routeRule=result.config.route.rules[0];
  assert.equal('action' in routeRule,false);
  assert.equal(routeRule.outbound,'PROXY');
  const dnsRule=result.config.dns.rules[0];
  assert.equal('action' in dnsRule,false);
  assert.equal(dnsRule.server,'dns-local');

  const sel=result.config.outbounds.find(o=>o.tag==='PROXY');
  assert.equal(sel.type,'selector');
  assert.equal(sel.default,'direct-custom');
  assert.equal('interrupt_exist_connections' in sel,false);
  assert.equal('url' in sel,false);

  const ut=result.config.outbounds.find(o=>o.tag==='AUTO');
  assert.equal(ut.type,'urltest');
  assert.equal(ut.interval,'5m0s');
  assert.equal(ut.tolerance,80);
  assert.equal(ut.idle_timeout,'30m');
  assert.equal(ut.interrupt_exist_connections,true);
  assert.equal('default' in ut,false);

  const dir=result.config.outbounds.find(o=>o.tag==='direct-custom');
  assert.equal(dir.type,'direct');
  assert.equal(dir.bind_interface,'eth0');
  assert.equal(dir.routing_mark,255);
  assert.equal(dir.tcp_fast_open,true);
  assert.equal(dir.domain_resolver,'dns-local');

  const socks=result.config.outbounds.find(o=>o.tag==='socks-out');
  assert.equal(socks.type,'socks');
  assert.equal(socks.server,'127.0.0.1');
  assert.equal(socks.server_port,1080);
  assert.equal(socks.version,'5');
  assert.equal(socks.detour,'direct-custom');

  // Secrets on protocol outbounds are stripped while keeping direct/selector intact
  const stripped=stripSecrets({clients:{singbox:config},subscriptions:[]}).clients.singbox;
  const strippedSocks=stripped.groups.find(g=>g.id==='g-socks');
  assert.equal(strippedSocks.password,'');
  assert.equal(strippedSocks.username,'');
  assert.equal(stripped.groups.find(g=>g.id==='g-dir').bindInterface,'eth0');
});

test('policy groups filter nodes by selected subscriptions and regex while stripping internal _subIds',()=>{
  const config=defaultClient('singbox');
  config.templateId='custom';
  config.nodes=[
    {type:'socks',tag:'HK-01',server:'1.1.1.1',server_port:1080,_subIds:['sub-a']},
    {type:'socks',tag:'US-Expire',server:'1.1.1.2',server_port:1080,_subIds:['sub-a']},
    {type:'socks',tag:'JP-01',server:'1.1.1.3',server_port:1080,_subIds:['sub-b']},
    {type:'socks',tag:'Manual-HK',server:'1.1.1.4',server_port:1080,_subIds:[SUBSCRIPTION_MANUAL_ID]},
  ];
  config.groups=[
    {id:'g1',name:'SubA-HK',type:'select',includeSubscriptions:['sub-a'],filter:'(?i)hk|us',excludeFilter:'(?i)expire',members:['DIRECT']},
    {id:'g2',name:'All-NoExpire',type:'select',includeSubscriptions:[SUBSCRIPTION_ALL_ID],filter:'',excludeFilter:'Expire',members:[]},
    {id:'g3',name:'ManualOnly',type:'select',includeSubscriptions:[SUBSCRIPTION_MANUAL_ID],filter:'',excludeFilter:'',members:[]},
  ];
  config.final='SubA-HK';
  config.ruleDownload='SubA-HK';
  const result=compile(config,'singbox',{mode:'full'});
  assert.deepEqual(result.errors,[]);
  const g1=result.config.outbounds.find(o=>o.tag==='SubA-HK');
  assert.deepEqual(g1.outbounds,['HK-01','DIRECT']);
  const g2=result.config.outbounds.find(o=>o.tag==='All-NoExpire');
  assert.deepEqual(g2.outbounds,['HK-01','JP-01','Manual-HK']);
  const g3=result.config.outbounds.find(o=>o.tag==='ManualOnly');
  assert.deepEqual(g3.outbounds,['Manual-HK']);
  // Internal _subIds must never leak into compiled outbounds
  for(const o of result.config.outbounds){
    assert.equal('_subIds' in o,false);
    assert.equal('_subId' in o,false);
  }
});

test('disabled entries are emitted as comments in YAML, JSONC, and CONF while excluded from active config',()=>{
  const sb=defaultClient('singbox');
  sb.templateId='custom';
  sb.rules=[
    {...newRule(),type:'domain',values:'active.example',policy:'DIRECT'},
    {...newRule(),type:'domain',values:'muted.example',policy:'DIRECT',enabled:false},
  ];
  const sbRes=compile(sb,'singbox');
  assert.deepEqual(sbRes.errors,[]);
  assert.match(sbRes.text,/\/\/.*muted\.example/);
  assert.deepEqual(parseJsonc(sbRes.text),sbRes.config);
  assert.equal(sbRes.config.route.rules.length,1);
  assert.match(extractConfigSection(sbRes,'singbox','rules').text,/\/\/.*muted\.example/);

  const mh=defaultClient('mihomo');
  mh.templateId='custom';
  mh.rules=[
    {...newRule(),type:'domain',values:'active.example',policy:'DIRECT'},
    {...newRule(),type:'domain',values:'muted.example',policy:'DIRECT',enabled:false},
  ];
  const mhRes=compile(mh,'mihomo');
  assert.deepEqual(mhRes.errors,[]);
  assert.match(mhRes.text,/#\s*-\s*DOMAIN,muted\.example,DIRECT/);
  assert.equal(mhRes.config.rules.some(r=>r.includes('muted.example')),false);

  const loon=defaultClient('loon');
  loon.templateId='custom';
  loon.rules=[
    {...newRule(),type:'domain',values:'active.example',policy:'DIRECT'},
    {...newRule(),type:'domain',values:'muted.example',policy:'DIRECT',enabled:false},
  ];
  const loonRes=compile(loon,'loon');
  assert.deepEqual(loonRes.errors,[]);
  assert.match(loonRes.text,/#\s*DOMAIN,muted\.example,DIRECT/);
  assert.equal(parseIni(loonRes.text).Rule.some(r=>r.includes('muted.example')),false);
  assert.match(extractConfigSection(loonRes,'loon','rules').text,/#\s*DOMAIN,muted\.example,DIRECT/);
});

test('Quantumult X DNS flags, server lines, general fields, and MITM toggle do not duplicate or leak stale nativeIni lines',()=>{
  const qx=createPreset('quantumultx','realip');
  // Enabled: no-system & no-ipv6 appear exactly ONCE, and all server/policy lines survive intact
  qx.dns.noSystem=true;
  qx.dns.noIpv6=true;
  const onRes=compile(qx,'quantumultx',{mode:'template'});
  assert.deepEqual(onRes.errors,[]);
  const onDns=parseIni(onRes.text).dns;
  assert.equal(onDns.filter(l=>l==='no-system').length,1);
  assert.equal(onDns.filter(l=>l==='no-ipv6').length,1);
  assert.ok(onDns.includes('server = 223.5.5.5'));
  assert.ok(onDns.includes('server = 119.29.29.29'));
  assert.ok(onDns.includes('server = 114.114.114.114'));

  // Disabled: no-system & no-ipv6 are completely absent, edited servers replace base servers cleanly
  qx.dns.noSystem=false;
  qx.dns.noIpv6=false;
  qx.dns.servers='9.9.9.9';
  qx.dns.doh='';
  qx.general.udpDropList='';
  qx.mitm.enabled=false;
  const offRes=compile(qx,'quantumultx',{mode:'template'});
  assert.deepEqual(offRes.errors,[]);
  const offIni=parseIni(offRes.text);
  assert.equal(offIni.dns.filter(l=>l==='no-system').length,0);
  assert.equal(offIni.dns.filter(l=>l==='no-ipv6').length,0);
  assert.ok(offIni.dns.includes('server = 9.9.9.9'));
  assert.ok(!offIni.dns.some(l=>/^server\s*=\s*223\.5\.5\.5/.test(l)));
  assert.ok(!offIni.dns.some(l=>/^doh-server\s*=/.test(l)));
  assert.ok(!offIni.general.some(l=>/^udp_drop_list\s*=/.test(l)));
  assert.equal('mitm' in offIni,false);
});

test('sing-box clears stale nativeBase fields on edit/type-switch and full mode compiles with 0 nodes across all 6 clients',()=>{
  const sb=createPreset('singbox','fakeip');
  sb.panel.enabled=true;
  sb.panel.ui='';
  sb.panel.url='';
  sb.panel.downloadDetour='';
  sb.panel.defaultMode='';
  sb.panel.corsOrigins='';
  sb.panel.corsPrivateNetwork=false;
  const fakeipSrv=sb.dns.servers.find(s=>s.type==='fakeip');
  fakeipSrv.type='udp';
  fakeipSrv.server='223.5.5.5';
  const tunInb=sb.inbounds.find(i=>i.type==='tun');
  tunInb.type='socks';
  tunInb.listen='127.0.0.1';
  tunInb.port=1088;
  const sbRes=compile(sb,'singbox',{mode:'template'});
  assert.deepEqual(sbRes.errors,[]);
  const api=sbRes.config.experimental.clash_api;
  assert.equal('external_ui' in api,false);
  assert.equal('external_ui_download_url' in api,false);
  assert.equal('access_control_allow_origin' in api,false);
  const switchedDns=sbRes.config.dns.servers.find(s=>s.tag===fakeipSrv.tag);
  assert.equal('inet4_range' in switchedDns,false);
  assert.equal('inet6_range' in switchedDns,false);
  const switchedInb=sbRes.config.inbounds.find(i=>i.tag===tunInb.tag);
  assert.equal(switchedInb.type,'socks');
  assert.equal('mtu' in switchedInb,false);
  assert.equal('auto_route' in switchedInb,false);

  // Full mode compiles cleanly with 0 nodes and surfaces a warning instead of an error for all 6 clients
  for(const client of Object.keys(CLIENTS)){
    const cfg=createPreset(client,'realip');
    const res=compile(cfg,client,{mode:'full',resolvedRules:resolveRules(cfg)});
    assert.deepEqual(res.errors,[],client+' full mode with 0 nodes should not error');
    assert.ok(res.warnings.length>0,client+' full mode with 0 nodes should warn');
    assert.ok(res.text.length>100,client+' full mode with 0 nodes should emit config text');
  }
});




