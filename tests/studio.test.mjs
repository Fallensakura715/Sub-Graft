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
