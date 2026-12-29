import test from 'node:test';
import assert from 'node:assert/strict';
import {hubModels,hubActive,hubRoute,hubChat,hubModelMatches} from './aihubmix.mjs';
import {routes,modelsStatus,routeStatuses} from './config-schema.mjs';
import {INTERNAL_SIRI_MEDIA} from './siri-media.mjs';
import {canRouteFit} from './route-budgets.mjs';
const k='sk-synthetic-only-test-key';
const env={AIHUBMIX_CONFIRMED:'true',AIHUBMIX_API_KEY:k,AIHUBMIX_VERIFIED_IDS:['gemini'],MCP_ENABLED_TIERS:'all'};
test('verified-only migration, stable logical IDs and preserved direct media routes',()=>{
 assert.equal(Object.keys(hubModels).length,30);
 assert.equal(hubActive(env,'gemini'),true);
 assert.equal(hubActive(env,'doubao'),false);
 assert.equal(hubActive({...env,AIHUBMIX_CONFIRMED:'false'},'gemini'),false);
 assert.equal(hubRoute(routes.gemini,env).provider,'aihubmix');
 assert.equal(hubRoute(routes.gemini,{...env,[INTERNAL_SIRI_MEDIA]:{}}),routes.gemini);
 const status=routeStatuses(env).gemini;
 assert.equal(status.provider_id,'aihubmix');assert.equal(status.paid,true);
 assert.equal(canRouteFit(routes.gemini,status,'x',env),true);
 assert.equal(modelsStatus(env).doubao.provider,'火山方舟');
});
test('same-model transport uses fixed ID, no tools, no retries; rejects mismatches',async()=>{
 let n=0;
 const result=await hubChat({id:'doubao',key:k,prompt:'test',maxTokens:128,fetcher:async(url,init)=>{
  n++;assert.equal(url,'https://aihubmix.com/v1/chat/completions');
  assert.equal(init.redirect,'manual');
  assert.deepEqual(JSON.parse(init.body),{model:'coze-2-2-turbo',messages:[{role:'user',content:'test'}],max_tokens:128,stream:false});
  return Response.json({model:'coze-2-2-turbo-261215',choices:[{message:{content:'OK'}}],usage:{prompt_tokens:4,completion_tokens:1}});
 }});
 assert.equal(n,1);assert.equal(result.answer,'OK');assert.equal(result.usage.costUSD,null);
 assert.equal(hubModelMatches('doubao','doubao-seed-2-2-turbo'),false);
 assert.ok((await hubChat({id:'doubao',key:k,prompt:'test',fetcher:async()=>Response.json({model:'other',choices:[{message:{content:'OK'}}]})})).error);
});
test('free alias must be active and explicitly 0/0 before a request',async()=>{
 let calls=0;
 const r=await hubChat({id:'particle_1',key:k,prompt:'test',fetcher:async()=>{calls++;return Response.json({data:[{model_id:'particle-1-free',retire_stage:'active',pricing:{input:0,output:1}}]})}});
 assert.ok(r.error);assert.equal(calls,1);
 let n=0;const ok=await hubChat({id:'particle_1',key:k,prompt:'test',fetcher:async()=>++n===1?Response.json({data:[{model_id:'particle-1-free',retire_stage:'active',pricing:{input:0,output:0}}]}):Response.json({model:'particle-1-free',choices:[{message:{content:'OK'}}]})});
 assert.equal(ok.answer,'OK');assert.equal(ok.usage.costUSD,0);assert.equal(n,2);
});
