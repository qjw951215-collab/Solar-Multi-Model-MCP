import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {loadProviderSettings,applyProviderChange,publicProviderStatus,providerDefinitions} from '../worker/provider-settings.mjs';
import {modelsStatus} from '../lib/gemini-mcp.mjs';
const fake='test-only-key-not-a-real-credential';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE solar_provider_settings(provider TEXT PRIMARY KEY,iv TEXT NOT NULL,ciphertext TEXT NOT NULL,updated_at INTEGER NOT NULL); CREATE TABLE route_health(route_id TEXT PRIMARY KEY,consecutive_failures INTEGER,last_status TEXT,last_error_code INTEGER,cooldown_until INTEGER,updated_at INTEGER)');
 const DB={prepare(sql){let args=[];const stmt=sqlite.prepare(sql);return {bind(...v){args=v;return this},async all(){return {results:stmt.all(...args)}},async first(){return stmt.get(...args)},async run(){return stmt.run(...args)}}}};
 const env={DB,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),GEMINI_API_KEY:fake+'-original',GEMINI_FREE_TIER_CONFIRMED:'true'};
 return {sqlite,env};
}
const form=(provider,options={})=>new URLSearchParams({provider,action:'save',confirmed:'yes',key:fake,...options});
test('all provider keys map to exactly their existing model groups; provider confirmations stay isolated',async()=>{
 const {sqlite,env}=fixture();
 try{
  for(const id of Object.keys(providerDefinitions)){
   const opts=['aihubmix','tacklekey'].includes(id)?{key:'sk-'+fake}:id==='siliconflow'?{key:'sk-'+fake,paid:'yes'}:id==='cloudflare'?{account:'a'.repeat(32)}:id==='openrouter'?{nvidia:'yes'}:id==='amd'?{key:'rc-'+fake}:id==='nim'?{key:'nvapi-'+fake}:{};
   assert.deepEqual(await applyProviderChange(env,form(id,opts)),{ok:true});
  }
  const state=await loadProviderSettings(env),status=modelsStatus(state.env),pub=publicProviderStatus(state);
  assert.equal(pub.length,12);assert.equal(pub.flatMap(x=>x.models).length,53);assert.equal(pub.flatMap(x=>x.models).filter(m=>m.ready).length,53);
  const visible=publicProviderStatus({...state,env:{...state.env,SOLAR_SF_PRIORITY:"paid"}});
  assert.equal(visible.flatMap(x=>x.models).length,44);assert.equal(visible.find(p=>p.id==="siliconflow").models.length,12);
  assert.ok(!JSON.stringify(pub).includes(fake));assert.equal(state.env.ARK_LIMIT_400000_CONFIRMED,'true');assert.equal(state.env.ARK_FREE_ONLY_CONFIRMED,'false');
  assert.equal(state.env.CLOUDFLARE_ACCOUNT_ID,'a'.repeat(32));assert.equal(status.doubao.ready,true);
  for(const row of sqlite.prepare('SELECT * FROM solar_provider_settings').all())assert.ok(!JSON.stringify(row).includes(fake));
  await applyProviderChange(env,form('openrouter',{key:'',nvidia:''}));const noNvidia=modelsStatus((await loadProviderSettings(env)).env);
  assert.ok(noNvidia.deepseek.ready&&!noNvidia.nemotron_lightning.ready&&noNvidia.qwen_38.ready&&noNvidia.nim_lightning.ready);
  await applyProviderChange(env,form('nim',{action:'disable'}));assert.equal(modelsStatus((await loadProviderSettings(env)).env).nim_bolt.ready,false);
  await applyProviderChange(env,form('groq',{action:'disable',key:'do-not-use'}));const disabled=modelsStatus((await loadProviderSettings(env)).env);
  assert.equal(disabled.qwen_38.ready,false);assert.equal(disabled.gemini.ready,true);
 }finally{sqlite.close()}
});
test('original env remains unchanged and missing or wrong encryption key fails closed if overrides exist',async()=>{
 const {sqlite,env}=fixture();
 try{
  assert.equal((await loadProviderSettings({...env,MCP_SETTINGS_ENCRYPTION_KEY:undefined})).env.GEMINI_FREE_TIER_CONFIRMED,'true');
  await applyProviderChange(env,form('gemini'));
  assert.equal(env.GEMINI_API_KEY,fake+'-original');
  assert.equal((await loadProviderSettings({...env,MCP_SETTINGS_ENCRYPTION_KEY:undefined})).env.GEMINI_FREE_TIER_CONFIRMED,'false');
  const wrong=await loadProviderSettings({...env,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex')});
  assert.equal(wrong.editable,false);assert.equal(modelsStatus(wrong.env).gemini.ready,false);
  const a=sqlite.prepare('SELECT iv,ciphertext FROM solar_provider_settings WHERE provider=?').get('gemini');
  sqlite.prepare('INSERT INTO solar_provider_settings VALUES (?,?,?,?)').run('ark',a.iv,a.ciphertext,Date.now());
  const partial=await loadProviderSettings(env);assert.equal(partial.error,'provider_corrupt');assert.equal(partial.editable,true);
  const statuses=modelsStatus(partial.env);assert.equal(statuses.gemini.ready,true);assert.equal(statuses.doubao.ready,false);
  assert.equal(publicProviderStatus(partial).find(p=>p.id==='ark').corrupt,true);
  assert.equal((await applyProviderChange(env,form('ark',{key:''}))).reason,'missing_key');
  await applyProviderChange(env,form('ark',{key:'replacement-test-only-key'}));
  assert.equal((await loadProviderSettings(env)).error,null);
  sqlite.prepare('UPDATE solar_provider_settings SET ciphertext=?').run('corrupt-all');
  const all=await loadProviderSettings(env);assert.equal(all.error,'storage_unavailable');assert.equal(all.editable,false);
  assert.equal(modelsStatus(all.env).gemini.ready,false);
 }finally{sqlite.close()}
});
test('invalid inputs, missing confirmations, malformed key or account cannot write provider settings',async()=>{
 const {sqlite,env}=fixture();
 try{
  for(const input of [form('no-such-provider'),form('__proto__'),form('gemini',{confirmed:''}),form('gemini',{key:'too-short'}),form('amd',{key:fake}),form('nim',{key:fake}),form('cloudflare',{account:'invalid'}),form('gemini',{account:'a'.repeat(32)}),form('gemini',{action:'restore',restore:''})])assert.equal((await applyProviderChange(env,input)).ok,false);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM solar_provider_settings').get().n,0);
 }finally{sqlite.close()}
});
test('current SiliconFlow key format survives encrypted storage, no paid opt-in by default',async()=>{
 const {sqlite,env}=fixture();
 try{
  const key='x'.repeat(51);
  for(const bad of ['x'.repeat(50),'x'.repeat(52),'x'.repeat(50)+'!'])assert.equal((await applyProviderChange(env,form('siliconflow',{key:bad}))).ok,false);
  assert.equal((await applyProviderChange(env,form('siliconflow',{key}))).ok,true);
  const current=await loadProviderSettings(env),models=modelsStatus(current.env);
  assert.equal(models.sf_qwen3_8b.ready,true);
  assert.equal(models.sf_kimi_26.ready,false);
  assert.ok(!JSON.stringify(publicProviderStatus(current)).includes(key));
 }finally{sqlite.close()}
});
test('AIHubMix saves no credentials in status, migrates only successful same-model tests, and old models survive failed tests',async()=>{
 const {sqlite,env}=fixture();
 try{
  await applyProviderChange(env,form('ark'));
  const {testHubModels}=await import('../worker/provider-settings.mjs');
  assert.deepEqual(await applyProviderChange(env,form('aihubmix',{key:'sk-'+fake})),{ok:true});
  let state=await loadProviderSettings(env);
  assert.equal(modelsStatus(state.env).gemini.provider,undefined);
  const result=await testHubModels(env,['gemini','doubao'],async(url,init)=>{
   const model=JSON.parse(init.body).model;
   assert.equal(url,'https://aihubmix.com/v1/chat/completions');
   return model==='gemini-3.5-flash-lite'?Response.json({model,choices:[{message:{content:'OK'}}]}):new Response('fail',{status:429});
  });
  assert.equal(result.ok,true);assert.deepEqual(result.verified,['gemini']);assert.deepEqual(result.results.map(x=>x.ok),[true,false]);
  state=await loadProviderSettings(env);
  assert.equal(modelsStatus(state.env).gemini.provider,'AIHubMix');
  assert.equal(modelsStatus(state.env).doubao.provider,'火山方舟');
  const pub=publicProviderStatus(state);
  assert.equal(pub.find(p=>p.id==='aihubmix').models.length,1);
  assert.equal(pub.find(p=>p.id==='gemini').models.length,3);
  assert.ok(!JSON.stringify(pub).includes(fake));
  // Key replacement resets the independently verified migration set.
  await applyProviderChange(env,form('aihubmix',{key:'sk-'+fake+'-2'}));
  assert.equal(modelsStatus((await loadProviderSettings(env)).env).gemini.provider,undefined);
 }finally{sqlite.close();}
});
test('TackleKey encrypted opt-in, strict exact model smoke test, migration and key rotation',async()=>{
 const {sqlite,env}=fixture();
 try{
  const {testTackleModels}=await import('../worker/provider-settings.mjs');
  const {tackleModels}=await import('../lib/tacklekey.mjs');
  const {routeStatuses}=await import('../lib/config-schema.mjs');
  assert.deepEqual(await applyProviderChange(env,form('tacklekey',{key:'sk-'+fake})),{ok:true});
  assert.equal(modelsStatus((await loadProviderSettings(env)).env).amd_qwen4.provider,'AMD Radeon Cloud');
  let calls=0;
  const result=await testTackleModels(env,['amd_qwen4','amd_mimo'],async(url,init)=>{
   calls++;assert.equal(url,'https://api.tacklekey.com/v1/chat/completions');
   assert.equal(init.redirect,'manual');
   const req=JSON.parse(init.body);assert.equal(req.max_tokens,128);
   return Response.json({model:req.model===tackleModels.amd_qwen4?req.model:'wrong/model',choices:[{message:{content:'OK.'}}]});
  });
  assert.equal(calls,2);assert.deepEqual(result.verified,['amd_qwen4']);
  const state=await loadProviderSettings(env);
  assert.equal(routeStatuses(state.env).amd_qwen4.provider_id,'tacklekey');
  assert.equal(routeStatuses(state.env).amd_mimo.provider_id,'amd');
  const pub=publicProviderStatus(state);
  assert.equal(pub.find(p=>p.id==='tacklekey').models.length,1);
  assert.equal(pub.find(p=>p.id==='amd').models.length,7);
  assert.ok(!JSON.stringify(pub).includes(fake));
  await applyProviderChange(env,form('tacklekey',{key:'sk-'+fake+'-2'}));
  assert.deepEqual((await loadProviderSettings(env)).env.TACKLEKEY_VERIFIED_IDS,[]);
 }finally{sqlite.close();}
});

test('paid diagnostics allow a bounded reasoning allowance and record failures only on the active provider',async()=>{
 const {sqlite,env}=fixture();
 try{
  env.SOLAR_PAID_ONLY='true';
  const {testTackleModels,testHubModels}=await import('../worker/provider-settings.mjs');
  await applyProviderChange(env,form('tacklekey',{key:'sk-'+fake}));
  await applyProviderChange(env,form('aihubmix',{key:'sk-'+fake}));
  const caps=[];
  const result=await testTackleModels(env,['glm_47_flash','claude_haiku_55'],async(url,init)=>{
   const body=JSON.parse(init.body);caps.push(body.max_tokens);
   return Response.json({model:body.model,choices:[{message:{content:'OK'},finish_reason:'stop'}]});
  });
  assert.deepEqual(caps,[1024,128]);assert.deepEqual(result.results.map(r=>r.ok),[true,true]);
  await testHubModels(env,['sf_qwen3_8b','claude_haiku_55'],async()=>new Response(null,{status:400}));
  const rows=sqlite.prepare('SELECT route_id,last_status,last_error_code FROM route_health').all();
  assert.equal(rows.find(r=>r.route_id==='sf_qwen3_8b').last_error_code,400);
  assert.equal(rows.find(r=>r.route_id==='claude_haiku_55').last_status,'ok');
 }finally{sqlite.close()}
});

test('owner Sonnet image smoke verifies content & exact route independently, does not leak answers or survive key changes',async()=>{
 const {sqlite,env}=fixture();env.SOLAR_PAID_ONLY='true';
 try{
  const {testAggregatorVision,testTackleModels,testHubModels}=await import('../worker/provider-settings.mjs');
  const {imageFixture}=await import('../worker/vision-fixture.mjs');
  const {sonnetVisionVerified}=await import('../lib/siri-media.mjs');
  for(const provider of ['tacklekey','aihubmix']){
   await applyProviderChange(env,form(provider,{key:'sk-'+fake+'-'+provider}));
   let calls=0;
   assert.equal((await testAggregatorVision(env,provider,async()=>{calls++;throw Error()})).reason,'text_verification_required');assert.equal(calls,0);
   const text=await (provider==='tacklekey'?testTackleModels:testHubModels)(env,['claude_sonnet_56'],async(url,init)=>{const b=JSON.parse(init.body);return Response.json({model:b.model,choices:[{message:{content:'OK'},finish_reason:'stop'}]})});
   assert.ok(text.results[0].ok);
   const before=await loadProviderSettings(env);assert.equal(sonnetVisionVerified(before.env,provider),false);
   const probe=async(value,wrong=false)=>testAggregatorVision(env,provider,async(url,init)=>{
    calls++;const b=JSON.parse(init.body);assert.equal(b.max_tokens,1024);assert.equal(b.messages[0].content[1].image_url.url,'data:image/png;base64,'+imageFixture.data);assert.equal(new URL(url).hostname,provider==='tacklekey'?'api.tacklekey.com':'aihubmix.com');
    return Response.json({model:wrong?'wrong/model':b.model,choices:[{message:{content:value},finish_reason:'stop'}]});
   });
   assert.equal((await probe('RED BLUE',true)).visionVerified,false);
   const wrong=await probe('private incorrect response');assert.equal(wrong.visionVerified,false);assert.ok(!JSON.stringify(wrong).includes('private incorrect response'));
   assert.equal((await probe('RED BLUE')).visionVerified,true);assert.equal(calls,3);
   assert.equal(sonnetVisionVerified((await loadProviderSettings(env)).env,provider),true);
   assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM solar_provider_settings').all()).includes(imageFixture.data));
   await applyProviderChange(env,form(provider,{key:'sk-'+fake+'-new-'+provider}));
   assert.equal(sonnetVisionVerified((await loadProviderSettings(env)).env,provider),false);
  }
 }finally{sqlite.close()}
});
