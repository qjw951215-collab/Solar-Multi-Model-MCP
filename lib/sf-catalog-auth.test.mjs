import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSiliconFlowCatalog,checkAIHubMixCatalog} from './sf-catalog-auth.mjs';
const env={SILICONFLOW_API_KEY:'sk-synthetic-catalog-key-not-real'};
test('owner catalogue authentication helper only sends a single official GET; exact visible IDs, no key or arbitrary provider fields',async()=>{
 let n=0;
 const result=await checkSiliconFlowCatalog(env,async(url,init)=>{
  n++;assert.equal(url,'https://api.siliconflow.cn/v1/models?sub_type=chat');assert.equal(init.method,'GET');assert.equal(init.body,undefined);assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+env.SILICONFLOW_API_KEY);
  return Response.json({data:[{id:'zai-org/GLM-5.3'},{id:'not-an-authorized-route',private:'raw fixture'}]});
 });
 assert.equal(n,1);assert.equal(result.authentication,'accepted');assert.equal(result.models.find(x=>x.route_id==='sf_glm').present,true);assert.equal(result.models.find(x=>x.route_id==='sf_kimi_code').present,false);assert.doesNotMatch(JSON.stringify(result),/catalog-key|raw fixture|not-an-authorized-route/);
 for(const status of [401,403,429,503,504]){const denied=await checkSiliconFlowCatalog(env,async()=>new Response(null,{status}));assert.equal(denied.ok,false);assert.equal(denied.authentication,status===401?'rejected':'unknown');assert.equal(denied.httpStatus,status)}
 const missing=await checkSiliconFlowCatalog({},()=>{throw Error('must not call')});assert.equal(missing.reason,'not_configured');
});

test('AIHubMix uses only official token-scoped legacy GET, compares exact model ID and ignores unrelated catalog/permissions',async()=>{
 let n=0;const key='sk-synthetic-hub-catalog-not-real';
 const result=await checkAIHubMixCatalog({AIHUBMIX_API_KEY:key},async(url,init)=>{
  n++;assert.equal(url,'https://aihubmix.com/v1/models');assert.equal(init.method,'GET');assert.equal(init.body,undefined);assert.equal(init.headers.Authorization,'Bearer '+key);
  return Response.json({data:[{id:'claude-sonnet-5-6',permission:[{secret:'raw fixture'}]},{id:'random-other-model'}]});
 });
 assert.equal(n,1);assert.equal(result.authentication,'accepted');assert.equal(result.models.find(x=>x.route_id==='claude_sonnet_56').present,true);assert.equal(result.models.find(x=>x.route_id==='claude_opus_56').present,false);assert.doesNotMatch(JSON.stringify(result),/synthetic-hub-catalog|raw fixture|random-other-model/);
});
