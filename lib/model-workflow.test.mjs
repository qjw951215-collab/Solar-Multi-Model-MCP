import {test} from "node:test";
import assert from "node:assert/strict";
import {mcp} from "./gemini-mcp.mjs";
import {planWorkflow,executeWorkflow} from "./model-workflow.mjs";
import {createDB} from "./sqlite.mjs";
import {monitoredMcp} from "./mcp-monitor.mjs";
import {schema,paidSF} from "./siliconflow.mjs";
import {tackleModels} from "./tacklekey.mjs";
import {hubModels} from "./aihubmix.mjs";
const env={MCP_ENABLED_TIERS:"all",GEMINI_API_KEY:"fake-gemini-key",GEMINI_FREE_TIER_CONFIRMED:"true",ARK_API_KEY:"fake-ark-key",ARK_FREE_ONLY_CONFIRMED:"true",AMD_API_KEY:"rc-test-only-not-real",AMD_FREE_TIER_CONFIRMED:"true"};
const target=(route_id,provider_id)=>({route_id,provider_id});
const prompt="Explain a public mathematical theorem";
const selected={mode:"plan",prompt,targets:[target("gemini","gemini"),target("doubao","ark")],synthesizer:target("deepseek","amd")};
const call=async(args,fetcher=()=>{throw Error("network forbidden")},overrides={})=>{
 const req=new Request("https://test.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"test"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"model_workflow",arguments:args}})});
 const r=await(await mcp(req,{...env,...overrides},fetcher)).json();
 return r.error??JSON.parse(r.result.content[0].text);
};
test("workflow plan is read-only; real MCP dispatch uses exact independently analyzed routes and synthesis",async()=>{
 const p=await call(selected);assert.equal(p.ok,true);assert.equal(p.planned_calls,3);assert.equal(p.requires_paid,false);assert.equal(p.requires_share,true);
 const calls=[];
 const mock=async(url,init)=>{
  calls.push({url,body:JSON.parse(init.body)});
  if(url.includes("googleapis"))return Response.json({candidates:[{content:{parts:[{text:"independent analysis"}]}}]});
  if(url.includes("volces"))return Response.json({output:[{type:"message",role:"assistant",content:[{type:"output_text",text:"independent review"}]}]});
  assert.ok(url.includes("amd.com.cn"));assert.match(JSON.parse(init.body).messages[0].content,/independent analysis/);assert.match(JSON.parse(init.body).messages[0].content,/independent review/);
  return Response.json({model:"self-dploy/DeepSeek-V4.1-Flash",choices:[{message:{content:"synthesized answer"}}]});
 };
 const args={mode:"run",prompt,steps:p.steps,authorize:true,allow_share:true};
 const r=await call(args,mock);assert.equal(r.ok,true);assert.equal(r.answer,"synthesized answer");assert.equal(r.final_source.provider_id,"amd");assert.equal(calls.length,3);
 calls.length=0;
 const partial=await call(args,async(url,init)=>url.includes("volces")?(calls.push({url}),new Response("not shown",{status:429})):url.includes("amd.com.cn")?(calls.push({url}),Response.json({model:"self-dploy/DeepSeek-V4.1-Flash",choices:[{message:{content:"partial evidence summary"}}]})):mock(url,init));
 assert.equal(partial.status,"partial");assert.equal(partial.ok,false);assert.equal(partial.results[1].status,"error");assert.equal(calls.length,3);
});
test("tampered provider/model, stale state, sharing denied and duplicate targets dispatch nothing",async()=>{
 const p=await call(selected);assert.equal(p.ok,true);let n=0;const f=()=>{n++;throw Error("unexpected")};
 const args={mode:"run",prompt,steps:p.steps,authorize:true,allow_share:true};
 assert.equal((await call({...args,allow_share:false},f)).code,"ANSWER_SHARING_AUTHORIZATION_REQUIRED");
 assert.equal((await call({...args,steps:p.steps.map((x,i)=>i===0?{...x,provider_id:"aihubmix"}:x)},f)).code,"TARGET_UNAVAILABLE_OR_DUPLICATE");
 assert.equal((await call({...args,steps:p.steps.map((x,i)=>i===0?{...x,model:"wrong-id"}:x)},f)).code,"TARGET_UNAVAILABLE_OR_DUPLICATE");
 assert.equal((await call(args,f,{GEMINI_FREE_TIER_CONFIRMED:"false"})).code,"TARGET_UNAVAILABLE_OR_DUPLICATE");
 assert.equal((await call({...selected,targets:[selected.targets[0],selected.targets[0]]},f)).code,"TARGET_UNAVAILABLE_OR_DUPLICATE");
 assert.equal(n,0);
});
test("paid approval, 4+ routes, unknown no replay; no synthesized success when all fail",async()=>{
 const candidates=Array.from({length:5},(_,i)=>({route_id:"r"+i,provider_id:"p"+i,model:"m"+i,paid:i===4,ready:true,automatic:true}));
 const p=planWorkflow({prompt,targets:candidates.slice(0,4),synthesizer:candidates[4]},candidates);assert.equal(p.ok,true);assert.equal(p.steps.length,5);assert.equal(p.requires_paid,true);
 let n=0;const opts={dispatch:async()=>{n++;throw Error("unknown")},validPrompt:()=>true};
 const args={prompt,steps:p.steps,authorize:true,allow_share:true};
 assert.equal((await executeWorkflow(args,candidates,opts)).code,"PAID_AUTHORIZATION_REQUIRED");assert.equal(n,0);
 const r=await executeWorkflow({...args,allow_paid:true},candidates,opts);assert.equal(n,4);assert.equal(r.status,"failed");assert.equal(r.results.at(-1).status,"not_dispatched");assert.equal(r.answer,undefined);
});
test("complex auto uses task specialists; no weak silent fallback",()=>{
 const candidates=["claude_opus_56","sf_kimi_code","claude_sonnet_56","liquid_lfm3"].map(route_id=>({route_id,provider_id:route_id,model:route_id,ready:true,automatic:true,paid:true}));
 const args={prompt:"复杂代码架构设计"};
 const p=planWorkflow(args,candidates);assert.equal(p.steps.length,3);assert.equal(p.steps.at(-1).route_id,"claude_opus_56");assert.ok(!p.steps.some(s=>s.route_id==="liquid_lfm3"));
 assert.equal(planWorkflow(args,candidates.slice(3)).ok,false);
});
test("cancellation, sensitive source guard, partial output is not final success",async()=>{
 const candidates=[0,1].map(i=>({route_id:"r"+i,provider_id:"p"+i,model:"m"+i,ready:true}));
 const p=planWorkflow({prompt,targets:[candidates[0]],synthesizer:candidates[1]},candidates),args={prompt,steps:p.steps,authorize:true,allow_share:true};
 let n=0;const ctl=new AbortController();ctl.abort();
 const cancelled=await executeWorkflow(args,candidates,{signal:ctl.signal,validPrompt:()=>true,dispatch:async()=>{n++}});
 assert.equal(n,0);assert.equal(cancelled.status,"failed");
 const r=await executeWorkflow(args,candidates,{validPrompt:()=>true,dispatch:async()=>{n++;return {status:"ok",answer:"api_key: abcdefghijklmnop"}}});
 assert.equal(n,1);assert.equal(r.results[1].reason,"POTENTIALLY_SENSITIVE_SOURCE");
 const partial=await executeWorkflow(args,candidates,{validPrompt:()=>true,dispatch:async()=>({status:"partial",answer:"draft"})});
 assert.equal(partial.results[0].status,"partial");assert.equal(partial.answer,undefined);
});
test("paid MCP workflow: exact three suppliers and three actual metadata rows; no inference before authorization",async t=>{
 const {DB,close}=createDB(":memory:");t.after(close);await DB.prepare(schema).bind().run();
 const key="sk-synthetic-testing-only";
 const paid={DB,SOLAR_PAID_ONLY:"true",SOLAR_LOCAL_QUOTAS:"off",SOLAR_SF_PRIORITY:"paid",MCP_ENABLED_TIERS:"all",SILICONFLOW_API_KEY:key,SILICONFLOW_PAID_CONFIRMED:"true",SILICONFLOW_FREE_CONFIRMED:"true",TACKLEKEY_API_KEY:key,TACKLEKEY_CONFIRMED:"true",TACKLEKEY_VERIFIED_IDS:["amd_qwen4"],AIHUBMIX_API_KEY:key,AIHUBMIX_CONFIRMED:"true",AIHUBMIX_VERIFIED_IDS:["gemini"]};
 const seen=[];
 const run=async(args)=>{
  const req=new Request("https://test.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"test"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"model_workflow",arguments:args}})});
  const res=await(await monitoredMcp(req,paid,async(url,init)=>{
   const {model}=JSON.parse(init.body);seen.push([new URL(url).hostname,model]);
   return Response.json({model,choices:[{index:0,message:{content:"public evidence"},finish_reason:"stop"}],usage:{prompt_tokens:4,completion_tokens:1,total_tokens:5}});
  })).json();
  return res.error??JSON.parse(res.result.content[0].text);
 };
 const p=await run({mode:"plan",prompt,targets:[target("sf_deepseek","siliconflow"),target("amd_qwen4","tacklekey")],synthesizer:target("gemini","aihubmix")});
 assert.equal(p.ok,true,JSON.stringify(p));assert.equal(p.requires_paid,true);assert.equal(seen.length,0);
 const args={mode:"run",prompt,steps:p.steps,authorize:true,allow_share:true};
 assert.equal((await run(args)).code,"PAID_AUTHORIZATION_REQUIRED");assert.equal(seen.length,0);
 const result=await run({...args,allow_paid:true});assert.equal(result.ok,true,JSON.stringify(result));assert.deepEqual(seen.sort(),[["api.siliconflow.cn",paidSF.sf_deepseek[0]],["api.tacklekey.com",tackleModels.amd_qwen4],["aihubmix.com",hubModels.gemini]].sort());
 const rows=(await DB.prepare("SELECT provider,model FROM mcp_invocations").bind().all()).results;
 assert.equal(rows.length,3);assert.deepEqual(rows.map(x=>x.model).sort(),[paidSF.sf_deepseek[0],tackleModels.amd_qwen4,hubModels.gemini].sort());assert.equal(result.results[0].usage.inputTokens,4);
});
