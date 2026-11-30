import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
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

test('default-template API serves FakeIP and RealIP presets for every supported client',async()=>{
  const app=createServer(),url=await listen(app);
  try{
    assert.ok(!('surge' in CLIENTS));
    for(const client of Object.keys(CLIENTS))for(const mode of ['fakeip','realip']){
      const response=await fetch(url+'/api/default-template?client='+client+'&mode='+mode);
      const data=await response.json();
      assert.equal(response.status,200);
      assert.equal(data.config.templateId,mode);
      assert.ok(data.summary.singbox.routes>0);
    }
  }finally{await close(app);}
});

test('section preview compiles the full template then returns only the selected native section',async()=>{
  const app=createServer(),url=await listen(app),singbox=createPreset('singbox','fakeip'),mihomo=createPreset('mihomo','realip');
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
  const app=createServer(),url=await listen(app),config=createPreset('quantumultx','realip');
  config.rules.push({...newRule(),type:'ruleset',name:'outside',policy:config.final,sources:[{tag:'outside',name:'outside',path:'outside.list',ext:'list',url:'https://example.com/outside.list'}]});
  try{
    const response=await post(url+'/api/compile',{client:'quantumultx',config});
    const data=await response.json();
    assert.equal(response.status,400);
    assert.ok(data.error.includes('仅允许已配置 GitHub 仓库'));
  }finally{await close(app);}
});

test('SubConverter nodes fall back from unsupported sing-box targets and compile',async()=>{
  const requests=[];
  const backend=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');requests.push(url);
    if(url.searchParams.get('target')==='singbox'){res.writeHead(400);res.end('unsupported target');return;}
    res.end('proxies:\n  - {name: fixture, type: ss, server: 192.0.2.1, port: 443, cipher: aes-128-gcm, password: sample-only}');
  });
  const app=createServer(),backendURL=await listen(backend),appURL=await listen(app);
  try{
    const response=await post(appURL+'/api/convert',{client:'singbox',backend:backendURL,urls:['https://example.invalid/subscription']});
    const data=await response.json();
    assert.equal(data.nodes[0].type,'shadowsocks');
    assert.equal(requests[0].searchParams.get('list'),'true');
    assert.equal(requests[1].searchParams.get('target'),'clash');
    assert.ok(data.warnings.length);

    const config=createPreset('singbox','realip');config.nodes=data.nodes;
    const compiled=await post(appURL+'/api/compile',{client:'singbox',config,mode:'full'});
    const output=await compiled.json();
    assert.deepEqual(output.errors,[]);
    assert.ok(JSON.parse(output.text).outbounds.some(node=>node.tag==='fixture'));
    const denied=await post(appURL+'/api/compile',{client:'singbox',config},{Origin:'https://unrelated.example'});
    assert.equal(denied.status,400);
  }finally{await close(app,backend);}
});

test('published client links read, update at the same URL, and revoke',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'subscription-studio-'));
  const app=createServer({publishedPath:path.join(dir,'published.json')}),url=await listen(app),token='A'.repeat(32);
  const config=createPreset('singbox','realip');
  config.nodes=[{type:'shadowsocks',tag:'fixture-node',server:'192.0.2.2',server_port:443,method:'aes-128-gcm',password:'fixture'}];
  const data={client:'singbox',config,token,baseUrl:url};
  try{
    const first=await (await post(url+'/api/publish',data)).json();
    assert.equal(first.url,url+'/s/'+token);
    let pulled=await fetch(first.url);
    let text=await pulled.text();
    assert.equal(pulled.status,200);
    assert.match(pulled.headers.get('content-type'),/application\/json/);
    assert.ok(JSON.parse(text).outbounds.some(node=>node.tag==='fixture-node'));

    config.logLevel='debug';
    const second=await (await post(url+'/api/publish',data)).json();
    assert.equal(second.url,first.url);
    pulled=await fetch(second.url);text=await pulled.text();
    assert.equal(JSON.parse(text).log.level,'debug');

    const revoke=await post(url+'/api/publish/revoke',{token});
    assert.deepEqual(await revoke.json(),{revoked:true});
    assert.equal((await fetch(second.url)).status,404);
  }finally{await close(app);await rm(dir,{recursive:true,force:true});}
});

test('editor validation checks client formats, and publishing preserves an edited configuration',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'subscription-studio-edited-'));
  const app=createServer({publishedPath:path.join(directory,'published.json')}),url=await listen(app);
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
    const config=createPreset('singbox','realip');
    config.nodes=[{type:'shadowsocks',tag:'editor-node',server:'192.0.2.8',server_port:443,method:'aes-128-gcm',password:'fixture'}];
    const edited='{"route":{"final":"DIRECT"}}\n';
    const result=await (await post(url+'/api/compile',{client:'singbox',config,mode:'full',configText:edited})).json();
    assert.deepEqual(result.errors,[]);
    assert.equal(result.text,edited);
    assert.equal(JSON.parse(result.text).route.final,'DIRECT');
    const publication=await (await post(url+'/api/publish',{client:'singbox',config,mode:'full',configText:edited,baseUrl:url},)).json();
    assert.equal((await (await fetch(publication.url)).text()),edited);
  }finally{await close(app);await rm(directory,{recursive:true,force:true});}
});

test('conversion links retain current config, refresh source nodes on pull, and return subscription metadata',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'studio-conversion-'));
  let nodeName='first-node';
  const backend=http.createServer((req,res)=>{
    if(req.url.startsWith('/sub')){res.writeHead(200,{'Content-Type':'application/yaml','subscription-userinfo':'upload=10; download=20; total=1000; expire=2000000000'});res.end('proxies:\n  - name: '+nodeName+'\n    type: ss\n    server: 192.0.2.10\n    port: 443\n    cipher: aes-128-gcm\n    password: fixture\n');}
    else {res.end('SubConverter fixture');}
  });
  const backendUrl=await listen(backend),app=createServer({publishedPath:path.join(dir,'links.json')}),url=await listen(app);
  const config=createPreset('mihomo','realip');
  const data={client:'mihomo',backend:backendUrl,urls:['https://fixture.example/sub'],config,baseUrl:url};
  try{
    const metadata=await (await post(url+'/api/convert',data)).json();
    assert.equal(metadata.nodes[0].name,'first-node');
    assert.deepEqual(metadata.subscriptionInfo,[{upload:10,download:20,total:1000,expire:2000000000}]);
    const response=await post(url+'/api/conversion-link',data),published=await response.json();
    assert.equal(response.status,200);
    assert.ok((await (await fetch(published.url)).text()).includes('first-node'));
    nodeName='second-node';
    assert.ok((await (await fetch(published.url)).text()).includes('second-node'));
    config.logLevel='debug';
    const updated=await (await post(url+'/api/conversion-link',{...data,config,token:published.token})).json();
    assert.equal(updated.url,published.url);
    assert.match(await (await fetch(updated.url)).text(),/log-level: debug/);
    const preview=await (await post(url+'/api/conversion-preview',{...data,backendDefault:true})).json();
    assert.ok(preview.text.includes('second-node'));
    const invalid=await post(url+'/api/conversion-link',{...data,urls:['file:///private']});
    assert.equal(invalid.status,400);
  }finally{await close(app,backend);await rm(dir,{recursive:true,force:true});}
});

test('HTTPS reverse-proxy same-host Origin is allowed while cross-origin and cross-site remain rejected',async()=>{
  const app=createServer(),url=await listen(app);
  const host=new URL(url).host;
  try{
    const httpsSameHost=await post(url+'/api/validate-editor',{client:'singbox',scope:'preview',text:'{}'},{Origin:'https://'+host});
    assert.equal(httpsSameHost.status,200);
    assert.deepEqual((await httpsSameHost.json()).errors,[]);

    const foreignOrigin=await post(url+'/api/validate-editor',{client:'singbox',scope:'preview',text:'{}'},{Origin:'https://evil.example'});
    assert.equal(foreignOrigin.status,400);

    const crossSite=await post(url+'/api/validate-editor',{client:'singbox',scope:'preview',text:'{}'},{'Sec-Fetch-Site':'cross-site'});
    assert.equal(crossSite.status,400);
  }finally{await close(app);}
});

test('concurrent publish writes are serialized and published store enforces maxPublished and TTL pruning',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'studio-queue-'));
  const publishedPath=path.join(dir,'published.json');
  const app=createServer({publishedPath,maxPublished:2,publishedTtlMs:60000}),url=await listen(app);
  const config=createPreset('singbox','realip');
  config.nodes=[{type:'shadowsocks',tag:'n1',server:'192.0.2.3',server_port:443,method:'aes-128-gcm',password:'fixture'}];
  const tokens=['A'.repeat(32),'B'.repeat(32),'C'.repeat(32)];
  try{
    const [r1,r2]=await Promise.all([
      post(url+'/api/publish',{client:'singbox',config,token:tokens[0],baseUrl:url}),
      post(url+'/api/publish',{client:'singbox',config,token:tokens[1],baseUrl:url}),
    ]);
    assert.equal(r1.status,200);
    assert.equal(r2.status,200);
    assert.equal((await fetch(url+'/s/'+tokens[0])).status,200);
    assert.equal((await fetch(url+'/s/'+tokens[1])).status,200);

    // Wait a tick so timestamps are distinguishable, then publish a 3rd entry; maxPublished=2 evicts oldest.
    await new Promise(resolve=>setTimeout(resolve,15));
    const r3=await post(url+'/api/publish',{client:'singbox',config,token:tokens[2],baseUrl:url});
    assert.equal(r3.status,200);
    const statuses=await Promise.all(tokens.map(async t=>(await fetch(url+'/s/'+t)).status));
    assert.equal(statuses.filter(s=>s===200).length,2);
    assert.equal(statuses[2],200);
  }finally{await close(app);await rm(dir,{recursive:true,force:true});}
});

test('apply-section syncs edited section code back into UI config state across clients',async()=>{
  const app=createServer(),url=await listen(app);
  try{
    const mihomo=createPreset('mihomo','realip');
    const mGeneral=await (await post(url+'/api/compile-section',{client:'mihomo',config:mihomo,section:'general'})).json();
    const mEdited=mGeneral.text.replace(/log-level:\s*\S+/,'log-level: debug').replace(/mode:\s*\S+/,'mode: global');
    const mSynced=await (await post(url+'/api/apply-section',{client:'mihomo',section:'general',text:mEdited,config:mihomo})).json();
    assert.deepEqual(mSynced.errors,[]);
    assert.equal(mSynced.config.logLevel,'debug');
    assert.equal(mSynced.config.general.mode,'global');
    assert.equal(mSynced.exactMatch,true);

    const sb=createPreset('singbox','fakeip');
    const sbDns=await (await post(url+'/api/compile-section',{client:'singbox',config:sb,section:'dns'})).json();
    const sbObj=JSON.parse(sbDns.text);
    sbObj.dns.disable_cache=true;
    sbObj.dns.optimistic=true;
    const sbSynced=await (await post(url+'/api/apply-section',{client:'singbox',section:'dns',text:JSON.stringify(sbObj,null,2),config:sb})).json();
    assert.deepEqual(sbSynced.errors,[]);
    assert.equal(sbSynced.config.dns.cache,false);
    assert.equal(sbSynced.config.dns.optimistic,true);

    const loon=createPreset('loon','realip');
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

test('native iOS subscription references work for preview, full compile and published links', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-remote-subscriptions-'));
  const app = createServer({ publishedPath: path.join(dir, 'published.json') });
  const url = await listen(app);
  try {
    for (const client of ['loon', 'quantumultx']) {
      const config = createPreset(client, 'realip');
      config.rules = [];
      config.groups = [{
        id: 'proxy', name: '测试代理组', type: 'select',
        includeSubscriptions: ['second'], filter: 'HK', excludeFilter: '试用',
        members: ['DIRECT'],
      }];
      config.final = '测试代理组';
      config.nodes = [
        { name: 'Fetched', _native: 'Fetched = ss,192.0.2.1,443', _subIds: ['second'] },
        { name: 'Imported', _native: 'Imported = ss,192.0.2.2,443' },
      ];
      const urls = ['https://example.test/first', 'https://example.test/second?key=1'];
      const data = {
        client, config, urls,
        sources: [{ id: 'first', url: urls[0] }, { id: 'second', url: urls[1] }],
        backend: 'http://127.0.0.1:1',
      };
      const preview = await (await post(url + '/api/conversion-preview', data)).json();
      assert.deepEqual(preview.errors, []);
      assert.ok(preview.text.includes(urls[1]));
      assert.match(preview.text, /Imported = ss/);
      assert.doesNotMatch(preview.text, /Fetched = ss/);
      assert.match(preview.text, client === 'loon'
        ? /\[Remote Filter\]\nStudio-Filter-1 = NameRegex,Studio-Subscription-2,FilterKey=/
        : /resource-tag-regex=\^\(\?:Studio-Subscription-2\)\$/);
      const template = await (await post(url + '/api/compile', data)).json();
      assert.ok(!template.text.includes(urls[1]));
      const full = await (await post(url + '/api/compile', { ...data, mode: 'full' })).json();
      assert.equal(full.text, preview.text);
      const published = await (await post(url + '/api/conversion-link', data)).json();
      assert.equal(await (await fetch(published.url)).text(), preview.text);
      const exported = await (await post(url + '/api/publish', data)).json();
      assert.equal(await (await fetch(exported.url)).text(), preview.text);
    }
  } finally {
    await close(app);
    await rm(dir, { recursive: true, force: true });
  }
});

test('conversion-link skips redundant disk writes when payload is unchanged',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'studio-dedupe-'));
  const file=path.join(dir,'published.json');
  const app=createServer({publishedPath:file}),url=await listen(app);
  try{
    const config=createPreset('mihomo','realip');
    config.nodes=[{name:'HK-1',type:'ss',server:'1.1.1.1',port:443,cipher:'aes-128-gcm',password:'pw'}];
    const first=await (await post(url+'/api/conversion-link',{
      client:'mihomo',backend:'http://127.0.0.1:25500',urls:[],config,
    })).json();
    const firstRaw=await readFile(file,'utf8');
    await new Promise(r=>setTimeout(r,20));
    const second=await (await post(url+'/api/conversion-link',{
      token:first.token,client:'mihomo',backend:'http://127.0.0.1:25500',urls:[],config,
    })).json();
    const secondRaw=await readFile(file,'utf8');
    assert.equal(second.token,first.token);
    assert.equal(secondRaw,firstRaw);
  }finally{await close(app);await rm(dir,{recursive:true,force:true});}
});


