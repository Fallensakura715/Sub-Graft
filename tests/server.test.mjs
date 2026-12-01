import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server/server.mjs';
import {newRule,CLIENTS} from '../src/shared/model.js';
import {createPreset} from '../src/server/presets.mjs';
import {normalizeList,inlineList} from '../src/server/rule-adapter.mjs';

const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port)));
const close=async(...servers)=>{for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
const post=(url,data,headers={})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});

test('normalizes domain-only and CIDR lists with explicit unsupported-pattern errors',()=>{
  assert.equal(normalizeList('+.example.com\nexact.example.org\n192.0.2.0/24'),'DOMAIN-SUFFIX,example.com\nDOMAIN,exact.example.org\nIP-CIDR,192.0.2.0/24,no-resolve');
  assert.deepEqual(inlineList('+.example.com','PROXY'),['DOMAIN-SUFFIX,example.com,PROXY']);
  assert.throws(()=>normalizeList('prefix*.example.com'));
});

test('repository browser descends into indexed folders without retrieving rule contents',async()=>{
  const {listRepository}=await import('../src/server/repositories.mjs');
  const original=globalThis.fetch,seen=[];
  globalThis.fetch=async input=>{
    const url=new URL(input);seen.push(url.toString());let tree;
    if(url.pathname.endsWith('/git/trees/meta'))tree=[{path:'geo',type:'tree',sha:'geo'},{path:'asn',type:'tree',sha:'asn'}];
    else if(url.pathname.endsWith('/git/trees/geo'))tree=[{path:'geosite',type:'tree',sha:'geosite'},{path:'geoip',type:'tree',sha:'geoip'}];
    else if(url.pathname.endsWith('/git/trees/geosite'))tree=[{path:'google.mrs',type:'blob',size:12},{path:'youtube.list',type:'blob',size:18}];
    else throw Error('Unexpected API request '+url.pathname);
    return new Response(JSON.stringify({truncated:false,tree}),{status:200,headers:{'Content-Type':'application/json'}});
  };
  try{
    const result=await listRepository('meta','geo/geosite');
    assert.equal(result.files.length,2);
    assert.equal(result.files[0].ext,'mrs');
    assert.ok(result.files[0].url.includes('geo/geosite/google.mrs'));
    assert.ok(seen.every(url=>url.includes('/git/trees/')));
  }finally{globalThis.fetch=original;}
});

test('default-template API serves routing and simple presets for every supported client',async()=>{
  const app=createServer(),url=await listen(app);
  try{
    assert.ok(!('surge' in CLIENTS));
    for(const client of Object.keys(CLIENTS))for(const mode of ['routing','simple']){
      const response=await fetch(url+'/api/default-template?client='+client+'&mode='+mode);
      const data=await response.json();
      assert.equal(response.status,200);
      assert.equal(data.config.templateId,mode);
      assert.equal(data.config.templateName, mode === "routing" ? "完整分流+去广告" : "默认分流");
    }
  }finally{await close(app);}
});

test('section preview compiles the full template then returns only the selected native section',async()=>{
  const app=createServer(),url=await listen(app),singbox=createPreset('singbox','routing'),mihomo=createPreset('mihomo','routing');
  try{
    const dns=await (await post(url+'/api/compile-section',{client:'singbox',config:singbox,section:'dns'})).json();
    const rules=await (await post(url+'/api/compile-section',{client:'singbox',config:singbox,section:'rules'})).json();
    const groups=await (await post(url+'/api/compile-section',{client:'mihomo',config:mihomo,section:'groups'})).json();
    assert.deepEqual(dns.errors,[]);
    assert.ok(JSON.parse(dns.text).dns.servers.length>0);
    assert.equal('route' in JSON.parse(dns.text),false);
    assert.deepEqual(rules.errors,[]);
    assert.ok(JSON.parse(rules.text).route.rules.length>0);
    assert.deepEqual(groups.errors,[]);
    assert.match(groups.text,/proxy-groups:/);
    assert.doesNotMatch(groups.text,/^dns:/m);
    singbox.nodes=[{type:'shadowsocks',tag:'section-node',server:'192.0.2.8',server_port:443,method:'aes-128-gcm',password:'fixture'}];
    const outbounds=await (await post(url+'/api/compile-section',{client:'singbox',config:singbox,section:'groups'})).json();
    assert.ok(JSON.parse(outbounds.text).outbounds.some(item=>item.tag==='section-node'));
    for(const [text,valid] of [['{"dns":{"servers":[]}}',true],['{"dns": [}',false],['{"route":{}}',false]]){
      const checked=await (await post(url+'/api/validate-editor',{client:'singbox',scope:'section-preview',section:'dns',text})).json();
      assert.equal(checked.errors.length===0,valid);
    }
    singbox.sectionOverrides={dns:'{"dns":{"servers":[],"final":"section-dns"}}'};
    const saved=await (await post(url+'/api/compile',{client:'singbox',config:singbox,mode:'full'})).json();
    assert.equal(JSON.parse(saved.text).dns.final,'section-dns');
  }finally{await close(app);}
});

test('rule source fetching rejects unconfigured external repositories',async()=>{
  const app=createServer(),url=await listen(app),config=createPreset('quantumultx','routing');
  config.rules.push({...newRule(),type:'ruleset',name:'outside',policy:config.final,sources:[{tag:'outside',name:'outside',path:'outside.list',ext:'list',url:'https://example.com/outside.list'}]});
  try{
    const response=await post(url+'/api/compile',{client:'quantumultx',config});
    const data=await response.json();
    assert.equal(response.status,400);
    assert.ok(data.error.includes('仅允许已配置 GitHub 仓库'));
  }finally{await close(app);}
});

test('editor validation checks client formats and supports explicit preview text',async()=>{
  const app=createServer({sqlitePath:':memory:'}),url=await listen(app);
  try{
    const cases=[
      ['mihomo','fragment','dns:\n  enable: true',true],
      ['mihomo','fragment','dns: [',false],
      ['singbox','fragment','{"dns":{"independent_cache":true}}',true],
      ['singbox','dns-rule','[{"domain":["example.com"],"action":"reject"}]',true],
      ['singbox','preview','{"dns": {}}',true],
      ['singbox','preview','{"dns": [}',false],
      ['quantumultx','fragment','[Rewrite]\n^https://example.com/old 302',true],
      ['quantumultx','fragment','rewrite_local = invalid',false],
    ];
    for(const [client,scope,text,valid] of cases){
      const response=await post(url+'/api/validate-editor',{client,scope,text});
      const result=await response.json();
      assert.equal(result.errors.length===0,valid,client+' '+scope);
    }
    const config=createPreset('singbox','routing');
    config.nodes=[{type:'shadowsocks',tag:'editor-node',server:'192.0.2.8',server_port:443,method:'aes-128-gcm',password:'fixture'}];
    const edited='{"route":{"final":"DIRECT"}}\n';
    const result=await (await post(url+'/api/compile',{client:'singbox',config,mode:'full',configText:edited})).json();
    assert.deepEqual(result.errors,[]);
    assert.equal(result.text,edited);
    assert.equal(JSON.parse(result.text).route.final,'DIRECT');
  }finally{await close(app);}
});

test('HTTPS reverse-proxy same-host Origin is allowed while cross-origin and cross-site remain rejected',async()=>{
  const app=createServer(),url=await listen(app);
  const host=new URL(url).host;
  try{
    const httpsSameHost=await post(url+'/api/validate-editor',{client:'singbox',scope:'preview',text:'{}'},{Origin:'https://'+host});
    assert.equal(httpsSameHost.status,200);
    assert.deepEqual((await httpsSameHost.json()).errors,[]);

    const foreignOrigin=await post(url+'/api/validate-editor',{client:'singbox',scope:'preview',text:'{}'},{Origin:'https://evil.example'});
    assert.equal(foreignOrigin.status,403);

    const crossSite=await post(url+'/api/validate-editor',{client:'singbox',scope:'preview',text:'{}'},{'Sec-Fetch-Site':'cross-site'});
    assert.equal(crossSite.status,403);
  }finally{await close(app);}
});

test('apply-section syncs edited section code back into UI config state across clients',async()=>{
  const app=createServer(),url=await listen(app);
  try{
    const mihomo=createPreset('mihomo','routing');
    const mGeneral=await (await post(url+'/api/compile-section',{client:'mihomo',config:mihomo,section:'general'})).json();
    const mEdited=mGeneral.text.replace(/log-level:\s*\S+/,'log-level: debug').replace(/mode:\s*\S+/,'mode: global');
    const mSynced=await (await post(url+'/api/apply-section',{client:'mihomo',section:'general',text:mEdited,config:mihomo})).json();
    assert.deepEqual(mSynced.errors,[]);
    assert.equal(mSynced.config.logLevel,'debug');
    assert.equal(mSynced.config.general.mode,'global');
    assert.equal(mSynced.exactMatch,true);

    const sb=createPreset('singbox','routing');
    const sbDns=await (await post(url+'/api/compile-section',{client:'singbox',config:sb,section:'dns'})).json();
    const sbObj=JSON.parse(sbDns.text);
    sbObj.dns.disable_cache=true;
    sbObj.dns.optimistic=true;
    const sbSynced=await (await post(url+'/api/apply-section',{client:'singbox',section:'dns',text:JSON.stringify(sbObj,null,2),config:sb})).json();
    assert.deepEqual(sbSynced.errors,[]);
    assert.equal(sbSynced.config.dns.cache,false);
    assert.equal(sbSynced.config.dns.optimistic,true);

    const loon=createPreset('loon','routing');
    const loonMitm=await (await post(url+'/api/apply-section',{
      client:'loon',
      section:'mitm',
      text:'[MitM]\nenable = true\nh2 = true\nhostname = *.example.com, api.test\n',
      config:loon,
    })).json();
    assert.deepEqual(loonMitm.errors,[]);
    assert.equal(loonMitm.config.mitm.enabled,true);
    assert.equal(loonMitm.config.mitm.h2,true);
    assert.equal(loonMitm.config.mitm.hostname,'*.example.com\napi.test');

    const bad=await (await post(url+'/api/apply-section',{client:'singbox',section:'dns',text:'{"route":{}}',config:sb})).json();
    assert.ok(bad.errors.length>0);
  }finally{await close(app);}
});

