import test from 'node:test';
import assert from 'node:assert/strict';
import {tackleModels,tackleActive,tackleChat} from './tacklekey.mjs';
import {migratedRoute} from './verified-providers.mjs';
import {routes,routeStatuses} from './config-schema.mjs';
import {canRouteFit} from './route-budgets.mjs';
import {INTERNAL_SIRI_MEDIA} from './siri-media.mjs';
import {preferredChoices,isDuplicate} from './selection.mjs';
import {monitorModels} from './mcp-monitor.mjs';
const key='sk-synthetic-test-only-key';
const env={TACKLEKEY_CONFIRMED:'true',TACKLEKEY_API_KEY:key,TACKLEKEY_VERIFIED_IDS:Object.keys(tackleModels),MCP_ENABLED_TIERS:'all'};
test('13 exact routes keep logical IDs; opt-in, priority, paid status, monitor, and media isolation',()=>{
 assert.equal(Object.keys(tackleModels).length,13);
 assert.equal(new Set(Object.values(tackleModels)).size,13);
 for(const id of Object.keys(tackleModels)){
  assert.equal(tackleActive(env,id),true);
  assert.equal(migratedRoute(routes[id],env).id,id);
  const status=routeStatuses(env)[id];
  assert.equal(status.provider_id,'tacklekey');assert.equal(status.model,tackleModels[id]);
  assert.equal(status.paid,true);assert.equal(canRouteFit(routes[id],status,'x',env),true);
  assert.equal(monitorModels(env).find(x=>x.tool===id).provider,'TackleKey');
  assert.equal(tackleActive({...env,[INTERNAL_SIRI_MEDIA]:{}},id),false);
  assert.equal(tackleActive({...env,TACKLEKEY_VERIFIED_IDS:[]},id),false);
 }
 assert.equal(preferredChoices(routeStatuses(env),Date.now(),'x',env)[0].provider,'tacklekey');
});
test('fixed API transport rejects other model, empty text, HTTP errors and never retries',async()=>{
 let calls=0;
 const r=await tackleChat({id:'amd_qwen4',key,prompt:'test',maxTokens:128,fetcher:async(url,init)=>{
  calls++;assert.equal(url,'https://api.tacklekey.com/v1/chat/completions');assert.equal(init.redirect,'manual');
  assert.deepEqual(JSON.parse(init.body),{model:tackleModels.amd_qwen4,messages:[{role:'user',content:'test'}],max_tokens:128,stream:false});
  return Response.json({model:tackleModels.amd_qwen4,choices:[{message:{content:'OK.'}}],usage:{prompt_tokens:12,completion_tokens:3,total_tokens:15}});
 }});
 assert.equal(calls,1);assert.equal(r.answer,'OK.');assert.equal(r.usage.totalTokens,15);assert.equal(r.usage.costUSD,null);
 for(const value of [{model:'other',choices:[{message:{content:'OK'}}]},{model:tackleModels.amd_qwen4,choices:[{message:{content:' '}}]}])assert.ok((await tackleChat({id:'amd_qwen4',key,prompt:'x',fetcher:async()=>Response.json(value)})).error);
 assert.equal((await tackleChat({id:'amd_qwen4',key,prompt:'x',fetcher:async()=>new Response('no credits',{status:402})})).httpStatus,402);
});
