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

test('paid diagnostics allow a bounded reasoning allowance and record actual provider outcomes independently',async()=>{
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
  assert.equal(rows.find(r=>r.route_id==='sf_qwen3_8b@aihubmix').last_error_code,400);
  assert.equal(rows.find(r=>r.route_id==='claude_haiku_55@tacklekey').last_status,'ok');
  assert.equal(rows.find(r=>r.route_id==='claude_haiku_55@aihubmix').last_error_code,400);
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

test('quota-off targeted model verification uses native policy, one exact request, no false success from truncation or unknown',async()=>{
 const {sqlite,env}=fixture();Object.assign(env,{SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off'});
 try{
  const {testTackleModels,testHubModels}=await import('../worker/provider-settings.mjs');
  const {nativeClaudeMax,nativeGeminiMax}=await import('../lib/output-policy.mjs');
  const {tackleModels}=await import('../lib/tacklekey.mjs');
  const {hubModels}=await import('../lib/aihubmix.mjs');
  await applyProviderChange(env,form('tacklekey',{key:'sk-'+fake}));
  await applyProviderChange(env,form('aihubmix',{key:'sk-'+fake}));
  const ids=['glm_47_flash','amd_muse','nim_inkling_mini','nemotron_super_vl'],sent=[];
  const result=await testTackleModels(env,ids,async(url,init)=>{
   assert.equal(url,'https://api.tacklekey.com/v1/chat/completions');const body=JSON.parse(init.body),idx=sent.length;
   assert.equal(body.model,tackleModels[ids[idx]]);assert.deepEqual(body.messages,[{role:'user',content:'Reply exactly OK.'}]);assert.equal(body.max_tokens,undefined);assert.equal(body.stream,false);
   sent.push(body.model);
   if(idx===2)throw Object.assign(Error('private raw network detail'),{name:'TimeoutError'});
   return Response.json({model:idx===3?'wrong/private-model':body.model,choices:[{message:{content:'OK'},finish_reason:idx===1?'length':'stop'}],usage:{prompt_tokens:5,completion_tokens:2,total_tokens:7}});
  });
  assert.deepEqual(sent,ids.map(id=>tackleModels[id]));
  assert.deepEqual(result.results.map(r=>r.outcome),['verified','truncated','unknown','failed']);
  assert.deepEqual(result.verified,['glm_47_flash']);
  assert.equal(result.results[1].ok,false);assert.match(result.results[1].error,/截断/);
  assert.equal(result.results[2].ok,false);assert.match(result.results[2].error,/未知/);
  assert.doesNotMatch(JSON.stringify(result),/private raw|wrong\/private-model/);
  const rows=sqlite.prepare('SELECT route_id,last_status FROM route_health').all();
  assert.equal(rows.find(r=>r.route_id==='glm_47_flash@tacklekey')?.last_status,'ok');
  assert.equal(rows.find(r=>r.route_id==='amd_muse@tacklekey'),undefined);
  assert.equal(rows.find(r=>r.route_id==='nim_inkling_mini@tacklekey'),undefined);
  const previous=await testTackleModels(env,['glm_47_flash'],async(url,init)=>{
   const body=JSON.parse(init.body);assert.equal(body.model,tackleModels.glm_47_flash);throw Object.assign(Error('private'),{name:'AbortError'});
  });
  assert.deepEqual(previous.verified,['glm_47_flash']);assert.equal(previous.results[0].outcome,'unknown');
  assert.equal(sqlite.prepare("SELECT last_status FROM route_health WHERE route_id='glm_47_flash@tacklekey'").get().last_status,'ok');
  // The owner's actual three remaining AIHubMix catalog entries use the same
  // native policy. No catalog fallback, invented token cap, or second request.
  const pendingHub=['sf_qwen3_8b','sf_glm_z1','sf_hunyuan_mt'],hubSent=[];
  const checked=await testHubModels(env,pendingHub,async(url,init)=>{
   assert.equal(url,'https://aihubmix.com/v1/chat/completions');
   const body=JSON.parse(init.body),idx=hubSent.length;assert.equal(body.model,hubModels[pendingHub[idx]]);
   assert.equal(body.max_tokens,undefined);assert.equal(body.stream,false);assert.deepEqual(body.messages,[{role:'user',content:'Reply exactly OK.'}]);hubSent.push(body.model);
   if(idx===2)throw Object.assign(Error('private raw disconnect'),{name:'TimeoutError'});
   return Response.json({model:body.model,choices:[{message:{content:'OK'},finish_reason:idx===1?'length':'stop'}],usage:{prompt_tokens:5,completion_tokens:2,total_tokens:7}});
  });
  assert.deepEqual(hubSent,pendingHub.map(id=>hubModels[id]));
  assert.deepEqual(checked.results.map(r=>r.outcome),['verified','truncated','unknown']);
  assert.deepEqual(checked.verified,['sf_qwen3_8b']);
  assert.deepEqual(checked.results[0].usage,{inputTokens:5,outputTokens:2,totalTokens:7,costUSD:null});
  assert.equal(sqlite.prepare("SELECT last_status FROM route_health WHERE route_id='sf_qwen3_8b@aihubmix'").get().last_status,'ok');
  for(const id of ['sf_glm_z1','sf_hunyuan_mt'])assert.equal(sqlite.prepare('SELECT last_status FROM route_health WHERE route_id=?').get(id+'@aihubmix'),undefined);
  const {settingsBody}=await import('../worker/settings-page.mjs');
  const current=await loadProviderSettings(env);
  assert.match(settingsBody(publicProviderStatus(current),current),/使用模型官方输出策略/);
  assert.match(settingsBody(publicProviderStatus(current),{...current,env:{...current.env,SOLAR_LOCAL_QUOTAS:'on'}}),/每款发送一次 128 Token 上限短问题/);
  const caps=[];
  const hub=await testHubModels(env,['gemini','claude_haiku_55'],async(url,init)=>{
   const body=JSON.parse(init.body);caps.push([body.model,body.max_tokens,body.stream]);return Response.json({model:body.model,choices:[{message:{content:'OK'},finish_reason:'stop'}]});
  });
  assert.deepEqual(caps,[[hubModels.gemini,nativeGeminiMax,false],[hubModels.claude_haiku_55,nativeClaudeMax,true]]);
  assert.ok(hub.results.every(r=>r.ok));
  let calls=0;
  const rejected=await testTackleModels(env,['glm_47_flash','glm_47_flash'],()=>{calls++;throw Error('unexpected')});
  assert.equal(rejected.ok,false);assert.equal(calls,0);
 }finally{sqlite.close()}
});

test('quota-on AIHubMix keeps 128-token probe, but an exact-looking truncated answer is not verified',async()=>{
 const {sqlite,env}=fixture();try{
  const {testHubModels}=await import('../worker/provider-settings.mjs');
  const {hubModels}=await import('../lib/aihubmix.mjs');
  await applyProviderChange(env,form('aihubmix',{key:'sk-'+fake}));let calls=0;
  const result=await testHubModels(env,['sf_glm_z1'],async(url,init)=>{
   calls++;const b=JSON.parse(init.body);assert.equal(b.model,hubModels.sf_glm_z1);assert.equal(b.max_tokens,128);assert.equal(b.stream,false);
   return Response.json({model:b.model,choices:[{message:{content:'OK'},finish_reason:'length'}],usage:{prompt_tokens:5,completion_tokens:128}});
  });
  assert.equal(calls,1);assert.deepEqual(result.verified,[]);assert.equal(result.results[0].outcome,'truncated');assert.equal(result.results[0].ok,false);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM route_health').get().n,0);
 }finally{sqlite.close()}
});

test('owner setup offers exact one-model verification for every unverified catalog route and the current release banner',async()=>{
 const {sqlite,env}=fixture();Object.assign(env,{SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off'});
 try{
  const {settingsBody}=await import('../worker/settings-page.mjs');
  const {testTackleModels}=await import('../worker/provider-settings.mjs');
  const {tackleModels}=await import('../lib/tacklekey.mjs');
  const {hubModels}=await import('../lib/aihubmix.mjs');
  const {default:release}=await import('../package.json',{with:{type:'json'}});
  await applyProviderChange(env,form('tacklekey',{key:'sk-'+fake}));
  await applyProviderChange(env,form('aihubmix',{key:'sk-'+fake}));
  const render=async()=>{const status=await loadProviderSettings(env);return settingsBody(publicProviderStatus(status),status)};
  const page=await render();
  assert.ok(page.includes('SolarOS '+release.version.split('.').slice(0,2).join('.')+' · 私人管理'));
  assert.doesNotMatch(page,/SolarOS 1\.6/);
  const tackleForm=page.match(/<form method="post" action="\/setup\/tackle-test">([\s\S]*?)<\/form>/)?.[1];
  const hubForm=page.match(/<form method="post" action="\/setup\/aihub-test">([\s\S]*?)<\/form>/)?.[1];
  assert.ok(tackleForm.includes('<button name="models" value="glm_47_flash">单测 '+tackleModels.glm_47_flash+'</button>'));
  for(const id of ['sf_qwen3_8b','sf_glm_z1','sf_hunyuan_mt'])assert.ok(hubForm.includes('<button name="models" value="'+id+'">单测 '+hubModels[id]+'</button>'));
  assert.match(tackleForm,/每个单测按钮只调用当前型号一次/);
  assert.match(tackleForm,/批量组，会分别调用组内所有型号/);
  // Synthetic completion removes only its exact pending button; no siblings
  // are dispatched and the pre-existing group controls remain explicit.
  let calls=0;await testTackleModels(env,['glm_47_flash'],async(url,init)=>{
   calls++;const body=JSON.parse(init.body);assert.equal(body.model,tackleModels.glm_47_flash);
   return Response.json({model:body.model,choices:[{message:{content:'OK'},finish_reason:'stop'}]});
  });
  assert.equal(calls,1);
  assert.doesNotMatch(await render(),/<button name="models" value="glm_47_flash">单测 /);
 }finally{sqlite.close()}
});

test('native vision management test uses documented capacity once and never certifies a truncated or unknown image reply',async()=>{
 const {sqlite,env}=fixture();Object.assign(env,{SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off'});
 try{
  const {testAggregatorVision,testTackleModels,testHubModels}=await import('../worker/provider-settings.mjs');
  const {nativeClaudeMax}=await import('../lib/output-policy.mjs');
  const {imageFixture}=await import('../worker/vision-fixture.mjs');
  for(const provider of ['tacklekey','aihubmix']){
   await applyProviderChange(env,form(provider,{key:'sk-'+fake+'-'+provider}));
   const test=provider==='tacklekey'?testTackleModels:testHubModels;
   const text=await test(env,['claude_sonnet_56'],async(url,init)=>{const b=JSON.parse(init.body);return Response.json({model:b.model,choices:[{message:{content:'OK'},finish_reason:'stop'}]})});
   assert.ok(text.results[0].ok);
   let calls=0;
   const probe=mode=>testAggregatorVision(env,provider,async(url,init)=>{
    calls++;const b=JSON.parse(init.body);assert.equal(b.max_tokens,nativeClaudeMax);assert.equal(b.messages[0].content[1].image_url.url,'data:image/png;base64,'+imageFixture.data);
    if(mode==='unknown')throw Object.assign(Error('private disconnect'),{name:'TimeoutError'});
    return Response.json({model:b.model,choices:[{message:{content:'RED BLUE'},finish_reason:mode==='partial'?'length':'stop'}],usage:{prompt_tokens:12,completion_tokens:3,total_tokens:15}});
   });
   const partial=await probe('partial');assert.equal(partial.results[0].outcome,'truncated');assert.equal(partial.visionVerified,false);assert.equal(partial.results[0].ok,false);
   const complete=await probe('complete');assert.equal(complete.visionVerified,true);assert.equal(complete.results[0].ok,true);
   const unknown=await probe('unknown');assert.equal(unknown.results[0].outcome,'unknown');assert.equal(unknown.results[0].ok,false);assert.equal(unknown.visionVerified,true);
   assert.equal(calls,3);assert.doesNotMatch(JSON.stringify(unknown),/private disconnect/);
  }
 }finally{sqlite.close()}
});
