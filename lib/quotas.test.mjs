import {test} from 'node:test';
import assert from 'node:assert/strict';
import {providerQuotas} from './quotas.mjs';
const env={
 AMD_API_KEY:'rc-synthetic-credential',AMD_FREE_TIER_CONFIRMED:'true',
 OPENROUTER_API_KEY:'test-synthetic-key',OPENROUTER_EXPANDED_FREE_CONFIRMED:'true',
 ARK_API_KEY:'test-ark-key-synthetic',ARK_LIMIT_400000_CONFIRMED:'true',
 GEMINI_API_KEY:'test-google-key-synthetic',GEMINI_FREE_TIER_CONFIRMED:'true',
 CLOUDFLARE_ACCOUNT_ID:'0'.repeat(32),CLOUDFLARE_API_TOKEN:'test-cf-token-synthetic-only',CLOUDFLARE_FREE_TIER_CONFIRMED:'true'
};
const byId=(list,id)=>list.find(p=>p.id===id);
test('quota probes only GET AMD/OpenRouter, sanitize provider values and never disclose credentials',async()=>{
 const calls=[];const qs=await providerQuotas(env,async(url,init)=>{
  calls.push(url);assert.equal(init.redirect,'manual');assert.ok(!init.method||init.method==='GET');assert.equal(init.body,undefined);
  if(url.includes('openrouter.ai'))return Response.json({data:{limit:0,limit_remaining:0,usage:0,free_model_daily_requests:{limit:50,used:7,remaining:43},key:env.OPENROUTER_API_KEY}});
  return Response.json({daily_cost_limit_usd:5,daily_cost_used_usd:0.25,daily_cost_remaining_usd:4.75,daily_reset_timezone:'Asia/Shanghai',today:{total_tokens:1234},rawKey:env.AMD_API_KEY});
 });
 assert.equal(calls.length,2);assert.ok(calls.every(v=>v.endsWith('/key')||v.endsWith('include_recent=false')));
 assert.equal(byId(qs,'amd').remaining,4.75);assert.equal(byId(qs,'amd').usedTokens,1234);assert.equal(byId(qs,'amd').unit,'points');
 assert.equal(byId(qs,'openrouter').remaining,43);assert.equal(byId(qs,'openrouter').unit,'requests');
 assert.equal(byId(qs,'ark').limit,400000);assert.equal(byId(qs,'ark').remaining,undefined);
 assert.equal(byId(qs,'cloudflare').limit,10000);assert.equal(byId(qs,'cloudflare').remaining,undefined);
 assert.equal(byId(qs,'google').state,'console');assert.equal(byId(qs,'nim').state,'unconfigured');
 for(const key of Object.keys(env).filter(k=>k.endsWith('KEY')||k.endsWith('TOKEN')))assert.ok(!JSON.stringify(qs).includes(env[key]));
});
test('unknown, invalid and failed quota reads never become zero balances',async()=>{
 const qs=await providerQuotas(env,async url=>url.includes('openrouter.ai')?Response.json({data:{limit:0,limit_remaining:0,free_model_daily_requests:{limit:50,used:2,remaining:-1}}}):new Response('sensitive upstream body',{status:503}));
 assert.equal(byId(qs,'amd').state,'unavailable');assert.equal(byId(qs,'amd').remaining,undefined);
 assert.equal(byId(qs,'openrouter').state,'unavailable');assert.ok(!JSON.stringify(qs).includes('sensitive upstream body'));
});
test('unprotected router key warns; legitimate exhausted quotas remain zero',async()=>{
 const qs=await providerQuotas(env,async url=>url.includes('openrouter.ai')?Response.json({data:{limit:10,limit_remaining:10,free_model_daily_requests:{limit:50,used:50,remaining:0}}}):Response.json({daily_cost_limit_usd:5,daily_cost_used_usd:5,daily_cost_remaining_usd:0,daily_reset_timezone:'Asia/Shanghai',today:{total_tokens:0}}));
 assert.equal(byId(qs,'openrouter').state,'unprotected');assert.equal(byId(qs,'amd').state,'live');assert.equal(byId(qs,'amd').remaining,0);
});
test('no probes for missing or disabled credentials',async()=>{
 const qs=await providerQuotas({...env,AMD_FREE_TIER_CONFIRMED:'false',OPENROUTER_EXPANDED_FREE_CONFIRMED:'false'},()=>{throw Error('unexpected')});
 assert.equal(byId(qs,'amd').state,'disabled');assert.equal(byId(qs,'openrouter').state,'disabled');
});
test("Orca public allowance is queried without credentials and remaining is unknown",async()=>{
 const orca=await providerQuotas({ORCAROUTER_API_KEY:"synthetic-orca-key",ORCAROUTER_FREE_TIER_CONFIRMED:"true"},async(url,init)=>{
  assert.equal(url,"https://api.orcarouter.ai/api/free-package/public");assert.equal(init.method,"GET");assert.equal(init.headers,undefined);assert.equal(init.body,undefined);
  return Response.json({data:{active:true,models:[{free_alias:"deepseek/deepseek-v4.1-flash-1214-free",is_free_tier:true,tiers:[{min_paid_usd:0,rpd:50},{min_paid_usd:20,rpd:500}]}]}});
 });
 const q=orca.find(x=>x.id==="orcarouter");assert.equal(q.state,"limit_only");assert.equal(q.limit,50);assert.equal(q.remaining,undefined);
});

test("SiliconFlow quota uses official unknown, no paid balance probe or implicit replenishment",async()=>{
 const sf={SILICONFLOW_API_KEY:"sk-synthetic-only-test-key",SILICONFLOW_FREE_CONFIRMED:"true",SILICONFLOW_PAID_CONFIRMED:"true"};
 let calls=0;const probe=async()=>{calls++;throw Error("unexpected outbound")};
 const known=byId(await providerQuotas(sf,probe,{available:true,day:"2026-12-28",dayLeft:0,monthLeft:19,pending:2,models:[]}),"siliconflow");
 assert.equal(known.state,"console");assert.equal(known.officialRemaining,null);assert.equal(known.remaining,undefined);
 assert.deepEqual(known.localPaidBudget,{available:true,day:"2026-12-28",dayLeft:0,monthLeft:19,pending:2});
 const unknown=byId(await providerQuotas(sf,probe,{available:false}),"siliconflow");assert.deepEqual(unknown.localPaidBudget,{available:false});
 const disabled=byId(await providerQuotas({...sf,SILICONFLOW_PAID_CONFIRMED:"false"},probe),"siliconflow");assert.equal(disabled.localPaidBudget,undefined);assert.equal(calls,0);
});
test("quota cards advertise server-side snapshot capability, not a UI provider allowlist",async()=>{
 const qs=await providerQuotas({TACKLEKEY_API_KEY:'sk-synthetic-only-key',TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:['amd_qwen4']},()=>{throw Error('unexpected outbound')});
 assert.equal(byId(qs,'tacklekey').officialSnapshotWritable,true);assert.equal(byId(qs,'tacklekey').billingMode,'paid');
 assert.equal(byId(qs,'aihubmix').officialSnapshotWritable,true);
 assert.equal(byId(qs,'siliconflow').officialSnapshotWritable,true);
});

test("billing groups follow active route types, not hardcoded provider names",async()=>{
 const qs=await providerQuotas({...env,SILICONFLOW_API_KEY:'sk-synthetic-key',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'false'},async()=>new Response(null,{status:503}));
 assert.equal(byId(qs,'amd').billingMode,'free');assert.equal(byId(qs,'cloudflare').billingMode,'free');assert.equal(byId(qs,'siliconflow').billingMode,'free');
 const paid=await providerQuotas({SILICONFLOW_API_KEY:'sk-synthetic-key',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true'},()=>{throw Error('unexpected')});
 assert.equal(byId(paid,'siliconflow').billingMode,'paid');
});

test("quick quota view skips all live probes and never promises a remaining balance",async()=>{
 let calls=0;
 const rows=await providerQuotas(env,()=>{calls++;throw Error("unexpected probe")},undefined,{probeLive:false});
 assert.equal(calls,0);
 for(const id of ["amd","openrouter"]){const q=byId(rows,id);assert.equal(q.state,"pending_live");assert.equal(q.remaining,undefined);}
});
