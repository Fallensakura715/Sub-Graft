import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server/server.mjs';
import {newRule,CLIENTS} from '../src/shared/model.js';
import {compile,compileSection,validateEditor} from '../src/shared/compiler.js';
import {syncSectionToConfig} from '../src/shared/section-sync.js';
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

test('frontend-migrated compile, section-sync, validate-editor, and preview endpoints are removed from server',async()=>{
  const app=createServer({sqlitePath:':memory:'}),url=await listen(app);
  const config=createPreset('mihomo','simple');
  try{
    for(const [route,payload] of [
      ['/api/compile',{client:'mihomo',config}],
      ['/api/compile-section',{client:'mihomo',section:'dns',config}],
      ['/api/apply-section',{client:'mihomo',section:'general',text:'log-level: info\n',config}],
      ['/api/validate-editor',{client:'mihomo',scope:'preview',text:'{}'}],
      ['/api/preview',{client:'mihomo',config,sources:[]}],
    ]){
      const res=await post(url+route,payload);
      assert.equal(res.status,404,route);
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
    const result=await listRepository('meta');
    assert.equal(result.folder,'geo/geosite');
    assert.equal(result.files[0].ext,'mrs');
    assert.ok(result.files[0].url.includes('geo/geosite/google.mrs'));
    assert.ok(seen.every(url=>url.includes('/git/trees/')));
  }finally{globalThis.fetch=original;}
});

test('HTTPS reverse-proxy same-host Origin is allowed while cross-origin and cross-site remain rejected',async()=>{
  const app=createServer({sqlitePath:':memory:'}),url=await listen(app);
  const host=new URL(url).host;
  try{
    const httpsSameHost=await post(url+'/api/parse-nodes',{client:'mihomo',text:'proxies:\n  - {name: One, type: ss, server: 198.51.100.1, port: 443, cipher: aes-128-gcm, password: pw}'},{Origin:'https://'+host});
    assert.equal(httpsSameHost.status,200);
    assert.equal((await httpsSameHost.json()).nodes.length,1);

    const foreignOrigin=await post(url+'/api/parse-nodes',{client:'mihomo',text:'proxies: []'},{Origin:'https://evil.example'});
    assert.equal(foreignOrigin.status,403);

    const crossSite=await post(url+'/api/parse-nodes',{client:'mihomo',text:'proxies: []'},{'Sec-Fetch-Site':'cross-site'});
    assert.equal(crossSite.status,403);
  }finally{await close(app);}
});

test('rule source allowlist cannot be bypassed on server publish via iosNative, encoded traversal, query strings, or malformed URLs',async()=>{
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
      ['singbox',{tag:'sb_outside',name:'sb_outside',path:'outside.srs',ext:'srs',url:'https://example.com/outside.srs'},/仅允许已配置 GitHub 仓库/],
    ];
    for(const [client,src,pattern] of cases){
      const config=createPreset(client,'simple');
      config.rules.push({...newRule(),type:'ruleset',name:'outside',policy:config.final,sources:[src]});
      const response=await post(url+'/api/publish',{client,config});
      const data=await response.json();
      assert.equal(response.status,400,src.tag);
      assert.match(data.error,pattern,src.tag);
    }
    const inlineMihomo=createPreset('mihomo','simple');
    inlineMihomo.inlineNodes=true;
    inlineMihomo.rules.push({...newRule(),type:'ruleset',name:'outside',policy:inlineMihomo.final,sources:[{tag:'s',name:'s',path:'s.mrs',ext:'mrs',iosNative:true,url:'https://ddgksf2013.top/rule.mrs'}]});
    const inlineResp=await post(url+'/api/publish',{client:'mihomo',config:inlineMihomo});
    assert.equal(inlineResp.status,400);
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
        ['/api/parse-nodes',{client,text:'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#One'}],
        ['/api/source',{client,sources:[]}],
        ['/api/publish',{client,config:{groups:[],rules:[]}}],
      ]){
        const res=await post(url+route,payload);
        assert.equal(res.status,400,client+' '+route);
        assert.match((await res.json()).error,/未知客户端|缺少有效的客户端配置/);
      }
      assert.throws(()=>compile({groups:[],rules:[]},client),/未知客户端/);
      assert.throws(()=>compileSection({groups:[],rules:[]},client,'dns'),/未知客户端/);
      assert.throws(()=>validateEditor({client,scope:'preview',text:'{}'}),/未知客户端/);
      await assert.rejects(()=>parseUpstream('ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#One',client),/未知客户端/);
      await assert.rejects(()=>compilePublished({client,sources:[],config:{groups:[],rules:[]}},{},()=>{},()=>{}),/未知客户端/);
    }
    for(const badBody of ['null','[]','"str"','{invalid']){
      const res=await fetch(url+'/api/parse-nodes',{method:'POST',headers:{'Content-Type':'application/json'},body:badBody});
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
      ['POST','/api/parse-nodes',{client:'mihomo',text:'proxies: []'}],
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

test('local shared section-sync and compileSection round-trip full preview and individual sections cleanly', async () => {
  const mh = createPreset('mihomo', 'routing');
  const sources = [{ id: 's1', name: '机场A', url: 'https://example.com/sub' }];
  const compiled = compile(mh, 'mihomo', { mode: 'full', remoteSubscriptions: sources });
  assert.deepEqual(compiled.errors, []);
  const edited = compiled.text
    .replace('log-level: info', 'log-level: debug')
    .replace('MATCH,🟣 Default', 'MATCH,DIRECT');
  const synced = syncSectionToConfig('mihomo', 'preview', edited, mh, sources, {
    baselineText: compiled.text,
    mode: 'full',
  });
  assert.deepEqual(synced.errors, []);
  assert.equal(synced.exactMatch, true);
  assert.equal(synced.config.logLevel, 'debug');
  assert.equal(synced.config.final, 'DIRECT');

  const sb = createPreset('singbox', 'routing');
  const sbDns = compileSection(sb, 'singbox', 'dns');
  const sbObj = JSON.parse(sbDns.text);
  sbObj.dns.disable_cache = true;
  sbObj.dns.optimistic = true;
  const sbSynced = syncSectionToConfig('singbox', 'dns', JSON.stringify(sbObj, null, 2), sb);
  assert.deepEqual(sbSynced.errors, []);
  assert.equal(sbSynced.config.dns.cache, false);
  assert.equal(sbSynced.config.dns.optimistic, true);
});

test("vercel.mjs defines static string literal header values for Vercel CI/CD validation", async () => {
  const { readFile } = await import("node:fs/promises");
  const [{ config }, source] = await Promise.all([
    import("../vercel.mjs"),
    readFile(new URL("../vercel.mjs", import.meta.url), "utf8"),
  ]);
  assert.ok(Array.isArray(config.headers) && config.headers.length > 0);
  for (const rule of config.headers) {
    assert.equal(typeof rule.source, "string");
    for (const h of rule.headers) {
      assert.equal(typeof h.key, "string");
      assert.equal(typeof h.value, "string");
      assert.ok(h.value.length > 0);
    }
  }
  const cspHeader = config.headers[0].headers.find((h) => h.key === "Content-Security-Policy");
  assert.ok(cspHeader);
  assert.match(cspHeader.value, /style-src 'self'/);
  assert.match(cspHeader.value, /style-src-attr 'unsafe-inline'/);
  assert.match(cspHeader.value, /object-src 'none'/);
  // Ensure header values in vercel.mjs are literal strings, not variable references
  assert.match(source, /"key":\s*"Content-Security-Policy",[\s\S]*?"value":\s*"default-src /);
});
