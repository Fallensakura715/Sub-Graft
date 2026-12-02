import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server/server.mjs';
import {newRule,CLIENTS} from '../src/shared/model.js';
import {createPreset} from '../src/server/presets.mjs';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {serviceError} from '../src/server/publications.mjs';
import {parseUpstream,compilePublished} from '../src/server/subscriptions.mjs';

const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port)));
const close=async(...servers)=>{for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
const post=(url,data,headers={})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});

test('static presets directory serves all client presets while legacy default-template API is removed',async()=>{
  const app=createServer({sqlitePath:':memory:',staticDir:path.resolve('public')}),url=await listen(app);
  try{
    assert.ok(!('surge' in CLIENTS));
    const legacy=await fetch(url+'/api/default-template?client=mihomo&mode=simple');
    assert.equal(legacy.status,404);
    for(const client of Object.keys(CLIENTS))for(const mode of ['routing','simple']){
      const response=await fetch(url+'/presets/'+client+'-'+mode+'.json');
      const data=await response.json();
      assert.equal(response.status,200,client+' '+mode);
      assert.equal(data.templateId,mode);
      assert.equal(data.templateName, mode === "routing" ? "完整分流+去广告" : "默认分流");
    }
  }finally{await close(app);}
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

test('compiling iOS presets emits native remote rule links without server-side outbound fetches',async()=>{
  const app=createServer({sqlitePath:':memory:'}),url=await listen(app);
  const originalFetch=globalThis.fetch;
  const externalFetches=[];
  globalThis.fetch=async(input,init)=>{
    const u=new URL(typeof input==='string'?input:input.url);
    if(u.origin!==url){externalFetches.push(u.toString());throw Error('Unexpected outbound fetch '+u);}
    return originalFetch(input,init);
  };
  try{
    for(const client of ['loon','quantumultx','shadowrocket'])for(const mode of ['simple','routing']){
      const response=await post(url+'/api/compile',{client,config:createPreset(client,mode),mode:'template'});
      const data=await response.json();
      assert.equal(response.status,200,client+' '+mode);
      assert.deepEqual(data.errors,[],client+' '+mode);
      if(client==='loon')assert.match(data.text,/\[Remote Rule\]/);
      else if(client==='quantumultx')assert.match(data.text,/\[filter_remote\]/);
      else assert.match(data.text,/RULE-SET,https:\/\//);
    }
    assert.deepEqual(externalFetches,[]);
  }finally{
    globalThis.fetch=originalFetch;
    await close(app);
  }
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

test('rule source allowlist cannot be bypassed via iosNative, encoded traversal, query strings, or malformed URLs',async()=>{
  const app=createServer({sqlitePath:':memory:'}),url=await listen(app);
  try{
    const cases=[
      ['quantumultx',{tag:'bypass',name:'bypass',path:'bypass.list',ext:'list',iosNative:true,url:'https://ddgksf2013.top/rule.list'},/仅允许已配置 GitHub 仓库/],
      ['quantumultx',{tag:'bypass2',name:'bypass2',path:'bypass2.list',ext:'list',iosNative:true,url:'https://raw.githubusercontent.com/attacker/repo/main/evil.list'},/不属于已配置仓库/],
      ['loon',{tag:'bypass3',name:'bypass3',path:'bypass3.list',ext:'list',iosNative:true,url:'https://ddgksf2013.top/rule.list'},/仅允许已配置 GitHub 仓库/],
      ['quantumultx',{tag:'trav',name:'trav',path:'trav.list',ext:'list',url:'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/%2e%2e/%2e%2e/attacker/repo/main/evil.list'},/不属于已配置仓库/],
      ['quantumultx',{tag:'trav2',name:'trav2',path:'trav2.list',ext:'list',url:'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/..%2f..%2fattacker/repo/main/evil.list'},/不属于已配置仓库/],
      ['quantumultx',{tag:'query',name:'query',path:'query.list',ext:'list',url:'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/google.list?bust=1'},/不支持查询参数/],
      ['quantumultx',{tag:'badurl',name:'badurl',path:'badurl.list',ext:'list',url:'not-a-valid-url'},/地址无效/],
    ];
    for(const [client,src,pattern] of cases){
      const config=createPreset(client,'simple');
      config.rules.push({...newRule(),type:'ruleset',name:'outside',policy:config.final,sources:[src]});
      const response=await post(url+'/api/compile',{client,config});
      const data=await response.json();
      assert.equal(response.status,400,src.tag);
      assert.match(data.error,pattern,src.tag);
    }
    const structuralConfig=createPreset('mihomo','simple');
    structuralConfig.rules.push({...newRule(),type:'ruleset',name:'outside',policy:structuralConfig.final,sources:[{tag:'s',name:'s',path:'s.mrs',ext:'mrs',iosNative:true,url:'https://ddgksf2013.top/rule.mrs'}]});
    const structural=await post(url+'/api/compile',{client:'mihomo',config:structuralConfig,structuralOnly:true});
    assert.equal(structural.status,400);
  }finally{await close(app);}
});

test('repository browser normalizes trailing slashes and rejects unsafe folder paths',async()=>{
  const {listRepository}=await import('../src/server/repositories.mjs');
  const original=globalThis.fetch;
  globalThis.fetch=async input=>{
    const u=new URL(input);let tree;
    if(u.pathname.endsWith('/git/trees/sing'))tree=[{path:'ACL4SSR',type:'tree',sha:'acl'}];
    else if(u.pathname.endsWith('/git/trees/acl'))tree=[{path:'sample.srs',type:'blob',size:10}];
    else throw Error('Unexpected API request '+u.pathname);
    return new Response(JSON.stringify({truncated:false,tree}),{status:200,headers:{'Content-Type':'application/json'}});
  };
  try{
    const result=await listRepository('karing','ACL4SSR/');
    assert.equal(result.folder,'ACL4SSR');
    assert.equal(result.files[0].path,'ACL4SSR/sample.srs');
    assert.ok(!result.files[0].url.includes('ACL4SSR//'));
    for(const bad of ['/ACL4SSR','ACL4SSR/../etc','ACL4SSR//sub','ACL4SSR\\sub']){
      await assert.rejects(()=>listRepository('karing',bad),/目录不在指定仓库范围内/);
    }
  }finally{globalThis.fetch=original;}
});

test('prototype keys are rejected as unknown clients across all endpoints and parsers',async()=>{
  const app=createServer({sqlitePath:':memory:'}),url=await listen(app);
  try{
    for(const client of ['toString','constructor','valueOf','__proto__']){


      for(const [route,payload] of [
        ['/api/validate-editor',{client,scope:'preview',text:'{}'}],
        ['/api/compile',{client,config:{groups:[],rules:[]}}],
        ['/api/compile-section',{client,section:'dns',config:{groups:[],rules:[]}}],
        ['/api/apply-section',{client,section:'dns',text:'{}',config:{groups:[],rules:[]}}],
        ['/api/parse-nodes',{client,text:'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#One'}],
      ]){
        const res=await post(url+route,payload);
        assert.equal(res.status,400,client+' '+route);
        assert.match((await res.json()).error,/未知客户端/);
      }
      await assert.rejects(()=>parseUpstream('ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#One',client),/未知客户端/);
      await assert.rejects(()=>compilePublished({client,sources:[],config:{groups:[],rules:[]}},{},()=>{},()=>{}),/未知客户端/);
    }
    for(const badBody of ['null','[]','"str"','{invalid']){
      const res=await fetch(url+'/api/compile',{method:'POST',headers:{'Content-Type':'application/json'},body:badBody});
      assert.equal(res.status,400,badBody);
    }
  }finally{await close(app);}
});

test('all high-cost endpoints invoke rate-limit protection while health remains exempt',async()=>{
  let charges=0;
  let block=false;
  const protection={
    async chargeApi(){
      charges++;
      if(block)throw serviceError(429,'请求过于频繁，请稍后重试');
    },
  };
  const app=createServer({sqlitePath:':memory:',protection}),url=await listen(app);
  const config=createPreset('mihomo','simple');
  try{
    const healthBefore=await fetch(url+'/api/health');
    assert.equal(healthBefore.status,200);
    assert.equal(charges,0);

    block=true;
    const healthBlocked=await fetch(url+'/api/health');
    assert.equal(healthBlocked.status,200);

    const endpoints=[
      ['GET','/api/rules?repo=meta'],
      ['POST','/api/validate-editor',{client:'mihomo',scope:'preview',text:'{}'}],
      ['POST','/api/compile',{client:'mihomo',config}],
      ['POST','/api/compile-section',{client:'mihomo',section:'dns',config}],
      ['POST','/api/apply-section',{client:'mihomo',section:'general',text:'log-level: info\n',config}],
      ['POST','/api/parse-nodes',{client:'mihomo',text:'proxies: []'}],
      ['POST','/api/preview',{client:'mihomo',config,sources:[]}],
      ['POST','/api/source',{client:'mihomo',sources:[]}],
      ['POST','/api/storage/test',{storage:{mode:'default'}}],
      ['POST','/api/publish',{client:'mihomo',config}],
      ['POST','/api/publish',{invalid:true},{'X-SubGraft-Management':'a'.repeat(32)}],
      ['POST','/api/publish/status',{},{'X-SubGraft-Management':'a'.repeat(32)}],
      ['GET','/s/'+'a'.repeat(32)],
    ];
    for(const [method,route,payload,extraHeaders={}] of endpoints){
      const before=charges;
      const res=method==='GET'
        ?await fetch(url+route,{headers:extraHeaders})
        :await post(url+route,payload,extraHeaders);
      assert.equal(res.status,429,method+' '+route);
      assert.equal(res.headers.get('retry-after'),'60',method+' '+route);
      assert.equal(charges,before+1,method+' '+route+' charged');
    }
  }finally{await close(app);}
});

test('static serving sets strict CSP allowing inline style attributes while blocking inline style/script elements',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'subgraft-static-'));
  await writeFile(path.join(dir,'index.html'),'<!doctype html><div style="transform:none">ok</div>');
  await mkdir(path.join(dir,'assets'));
  await writeFile(path.join(dir,'assets','app.js'),'console.log(1);');
  const app=createServer({sqlitePath:':memory:',staticDir:dir}),url=await listen(app);
  try{
    const res=await fetch(url+'/');
    assert.equal(res.status,200);
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');
    assert.equal(res.headers.get('referrer-policy'),'no-referrer');
    const csp=res.headers.get('content-security-policy')||'';
    const directives=Object.fromEntries(csp.split(';').map(part=>part.trim()).filter(Boolean).map(part=>{
      const [name,...rest]=part.split(/\s+/);
      return [name,rest.join(' ')];
    }));
    assert.equal(directives['default-src'],"'self'");
    assert.equal(directives['style-src'],"'self'");
    assert.equal(directives['style-src-attr'],"'unsafe-inline'");
    assert.ok(!directives['script-src'].includes("'unsafe-inline'"));
    assert.ok(!directives['script-src'].includes("'unsafe-eval'"));
    assert.equal(directives['object-src'],"'none'");
    assert.equal(directives['base-uri'],"'none'");
    assert.equal(directives['frame-ancestors'],"'none'");

    const asset=await fetch(url+'/assets/app.js');
    assert.equal(asset.status,200);
    assert.match(asset.headers.get('cache-control')||'',/immutable/);

    assert.equal((await fetch(url+'/assets/..%2f..%2fpackage.json')).status,403);
    assert.equal((await fetch(url+'/%E0%A4%A')).status,400);
    assert.equal((await fetch(url+'/assets')).status,404);
    assert.equal((await fetch(url+'/missing.txt')).status,404);
  }finally{
    await close(app);
    await rm(dir,{recursive:true,force:true});
  }
});
