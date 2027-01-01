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

import {checkSiliconFlowCatalogWithSkills} from './sf-catalog-auth.mjs';
test('extended owner directory uses four distinct GETs, preserves legacy chat shape, exposes only exact skill metadata',async()=>{
 const categories=[],fixtures={chat:['zai-org/GLM-5.3','PaddlePaddle/PaddleOCR-VL-1.5'], 'speech-to-text':['FunAudioLLM/SenseVoiceSmall'],embedding:['BAAI/bge-m3'],reranker:['Pro/BAAI/bge-reranker-v2-m3']};
 const d=await checkSiliconFlowCatalogWithSkills(env,async(url,init)=>{
  const u=new URL(url);assert.equal(u.hostname,'api.siliconflow.cn');assert.equal(u.pathname,'/v1/models');assert.equal(init.method,'GET');assert.equal(init.body,undefined);assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+env.SILICONFLOW_API_KEY);
  const k=u.searchParams.get('sub_type');categories.push(k);return Response.json({data:fixtures[k].map(id=>({id,secret:'ignore synthetic'}))});
 });
 assert.deepEqual(categories,Object.keys(fixtures));assert.ok(d.ok);assert.equal(d.models.length,12);assert.equal(d.models.find(x=>x.route_id==='sf_glm').present,true);
 assert.deepEqual(d.skills.map(x=>x.present),[true,true,true,false]);assert.doesNotMatch(JSON.stringify(d),/ignore synthetic|catalog-key|Pro\/BAAI/);
});
test('extended directory distinguishes absent from unknown, no retry after 429 or 401, partial category failure does not erase chat',async()=>{
 let categories=[];
 const d=await checkSiliconFlowCatalogWithSkills(env,async(url)=>{
  const k=new URL(url).searchParams.get('sub_type');categories.push(k);
  if(k==='speech-to-text')return new Response(null,{status:403});
  if(k==='embedding')return new Response(null,{status:429});
  return Response.json({data:[{id:'PaddlePaddle/PaddleOCR-VL-1.5'}]});
 });
 assert.deepEqual(categories,['chat','speech-to-text','embedding']);assert.equal(d.ok,true);
 assert.deepEqual(d.skills.map(x=>x.present),[true,null,null,null]);assert.deepEqual(d.skills.map(x=>x.reason),[undefined,'forbidden','rate_limited','not_checked']);
 categories=[];
 const denied=await checkSiliconFlowCatalogWithSkills(env,async(url)=>{categories.push(new URL(url).searchParams.get('sub_type'));return new Response(null,{status:401})});
 assert.deepEqual(categories,['chat']);assert.equal(denied.authentication,'rejected');assert.deepEqual(denied.skills.map(x=>x.present),[null,null,null,null]);
});
