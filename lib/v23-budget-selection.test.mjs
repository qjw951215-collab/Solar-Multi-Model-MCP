import test from "node:test";
import assert from "node:assert/strict";
import {createDB} from "./sqlite.mjs";
import {routes,routeStatuses} from "./config-schema.mjs";
import {recordRouteOutcome,readRouteHealth} from "./route-health.mjs";
import {executeWithBudget,reserveBudget,settleBudget,readRouteBudgets,readSharedPaidBudget,reservedTokens,canRouteFit,updateRouteBudget} from "./route-budgets.mjs";
import {paidSF,holdSF,sfReservationUnits,sfBudgetCanFit} from "./siliconflow.mjs";
import {stableChoices} from "./selection.mjs";
import {siriVoiceCandidates,siriVoiceReply} from "./siri-voice.mjs";
import {mcp} from "./gemini-mcp.mjs";

function fixture(t,more={}){
 const {DB,close}=createDB(":memory:"); t.after(close);
 return {DB,MCP_ENABLED_TIERS:"all",...more};
}
const err=Response.json({jsonrpc:"2.0",id:1,result:{isError:true,content:[{type:"text",text:"synthetic failure"}]}});
const post=fetcher=>fetcher("https://synthetic.invalid",{method:"POST"}).catch(()=>null).then(()=>err.clone());
const blocked=()=>{throw Error("unexpected budget block")};
test("definitive HTTP refusals release only token estimates; unknown and timeouts keep them",async t=>{
 const env=fixture(t),route=routes.gemini,prompt="synthetic";
 for(const status of [401,402,403,404,429])await executeWithBudget(env,route,prompt,()=>Response.json({}, {status}),post,blocked);
 let b=(await readRouteBudgets(env.DB)).gemini;
 assert.equal(b.calls,5);assert.equal(b.tokens,0);
 await executeWithBudget(env,route,prompt,()=>Response.json({}, {status:503}),post,blocked);
 await executeWithBudget(env,route,prompt,()=>{throw Error("timeout")},post,blocked);
 b=(await readRouteBudgets(env.DB)).gemini;
 assert.equal(b.calls,7);assert.equal(b.tokens,reservedTokens(route,prompt,env)*2);
 // A failed preflight makes no POST and returns the complete local reservation.
 await executeWithBudget(env,route,prompt,()=>Response.json({}, {status:429}),async f=>{await f("https://synthetic.invalid");return err.clone()},blocked);
 assert.deepEqual((await readRouteBudgets(env.DB)).gemini,b);
});
test("known provider total is settled once, unknown usage retains the reservation",async t=>{
 const env=fixture(t),route=routes.gemini,prompt="synthetic";
 const make=()=>reserveBudget(env.DB,route,prompt,env);
 await settleBudget(env.DB,await make(),true,{inputTokens:20,outputTokens:10,totalTokens:40});
 await settleBudget(env.DB,await make(),true,{inputTokens:null,outputTokens:null,totalTokens:60});
 await settleBudget(env.DB,await make(),true,{inputTokens:7,outputTokens:8,totalTokens:3});
 await settleBudget(env.DB,await make(),true,{inputTokens:null,outputTokens:null,totalTokens:null});
 const b=(await readRouteBudgets(env.DB)).gemini;
 assert.equal(b.calls,4);assert.equal(b.tokens,40+60+15+reservedTokens(route,prompt,env));
});
test("an in-flight concurrent success cannot shorten an active Retry-After or auth cooldown",async t=>{
 const env=fixture(t),id="gemini",db=env.DB,start=Date.now();
 await recordRouteOutcome(db,id,429,false,start,3600);
 const h=(await readRouteHealth(db))[id];
 await recordRouteOutcome(db,id,200,true,start+1);
 assert.deepEqual((await readRouteHealth(db))[id],h);
 await recordRouteOutcome(db,id,200,true,start+3600001);
 assert.equal((await readRouteHealth(db))[id].cooldown_until,0);
 assert.equal((await readRouteHealth(db))[id].last_status,"ok");
 await recordRouteOutcome(db,id,401,false,start+3600002);
 const auth=(await readRouteHealth(db))[id];
 await recordRouteOutcome(db,id,200,true,start+3600003);
 assert.deepEqual((await readRouteHealth(db))[id],auth);
});
test("shared paid ledger statuses agree with peak-price reservation and default deny",async t=>{
 const env=fixture(t,{SILICONFLOW_API_KEY:"sk-synthetic-test-key",SILICONFLOW_FREE_CONFIRMED:"true"});
 assert.equal(await readSharedPaidBudget(env),undefined);
 env.SILICONFLOW_PAID_CONFIRMED="true";
 const fresh=await readSharedPaidBudget(env);
 assert.deepEqual([fresh.available,fresh.dayLeft,fresh.monthLeft,fresh.pending],[true,.65,20,0]);
 const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE name='solar_sf_cost'").bind().all();
 assert.equal(table.results.length,0); // status does not create ledger
 assert.deepEqual(await readSharedPaidBudget({...env,DB:{prepare(){throw Error("unavailable")}}}),{available:false});
 const affordable=sfReservationUnits("sf_glm_flash","x",1024)/2000000;
 assert.equal(sfBudgetCanFit("sf_glm_flash","x",1024,{available:true,dayLeft:affordable,monthLeft:20}),true);
 assert.equal(sfBudgetCanFit("sf_glm_flash","x",1024,{available:true,dayLeft:affordable-0.0000005,monthLeft:20}),false);
 const booked=await holdSF(env.DB,"sf_glm_flash","x",1024);
 assert.ok(booked);assert.equal((await readSharedPaidBudget(env)).pending,1);
 for(const [budget,state] of [[{available:true,dayLeft:0,monthLeft:20},"budget_exhausted"],[{available:true,dayLeft:.65,monthLeft:0},"budget_exhausted"],[{available:false},"budget_unavailable"]]){
  const s=routeStatuses(env,{},Date.now(),{},budget);
  for(const id of Object.keys(paidSF)){assert.equal(s[id].state,state);assert.equal(s[id].ready,false);}
  assert.equal(s.sf_qwen3_8b.ready,true);
  const paidOnly=Object.fromEntries(Object.keys(paidSF).map(id=>[id,s[id]]));
  assert.deepEqual(siriVoiceCandidates(paidOnly),[]);
 }
 const s=routeStatuses(env,{},Date.now(),{},{available:true,dayLeft:.01,monthLeft:20});
 assert.equal(s.sf_glm_flash.ready,true);assert.equal(s.sf_kimi_26.ready,false);
 const paidOnly=Object.fromEntries(Object.keys(paidSF).map(id=>[id,s[id]]));
 const chosen=siriVoiceCandidates(paidOnly,undefined,"x",env);assert.equal(chosen.length,1);
 assert.ok(canRouteFit(routes[chosen[0]],paidOnly[chosen[0]],"x",env));
});
test("actual prompt budget filters auto, cross_check and Siri without an upstream probe",async t=>{
 const env=fixture(t,{GEMINI_API_KEY:"test-gemini-api-key",GEMINI_FREE_TIER_CONFIRMED:"true",CLOUDFLARE_API_TOKEN:"test-cloudflare-token-not-real",CLOUDFLARE_ACCOUNT_ID:"0123456789abcdef0123456789abcdef",CLOUDFLARE_FREE_TIER_CONFIRMED:"true",GROQ_API_KEY:"test-groq-api-key",GROQ_FREE_TIER_CONFIRMED:"true"});
 const prompt="long prompt ".repeat(100),cf=routes.cf_llama_33;
 await updateRouteBudget(env,{route_id:cf.id,max_calls:20,max_tokens:reservedTokens(cf,"x",env)});
 const s=routeStatuses(env,{},Date.now(),await readRouteBudgets(env.DB));
 assert.equal(s[cf.id].ready,true);
 assert.equal(canRouteFit(cf,s[cf.id],prompt,env),false);
 assert.equal(stableChoices(s,Date.now(),prompt,env).some(r=>r.id===cf.id),false);
 assert.equal(siriVoiceCandidates(s,undefined,prompt,env).includes(cf.id),false);
 let urls=[];
 const f=async url=>{urls.push(url);return new URL(url).hostname==="api.groq.com"?Response.json({choices:[{message:{content:"synthetic"}}],usage:{prompt_tokens:1,completion_tokens:1}}):Response.json({candidates:[{content:{parts:[{text:"synthetic"}]}}],usageMetadata:{promptTokenCount:1,candidatesTokenCount:1}})};
 const call=(name,args)=>mcp(new Request("https://local.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"owner"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}),env,f).then(r=>r.json());
 assert.equal((await call("ask_model",{model:"auto",prompt})).result.isError,undefined);
 assert.equal(urls.length,1);assert.equal(new URL(urls[0]).hostname,"api.groq.com");
 urls=[];
 assert.equal((await call("cross_check",{prompt,targets:[cf.id,"qwen_38"]})).error.code,-32602);
 assert.equal(urls.length,0);
 assert.equal((await call("cross_check",{prompt})).result.isError,undefined);
 assert.equal(urls.length,2);assert.equal(urls.some(u=>new URL(u).hostname==="api.cloudflare.com"),false);
});
test("Siri synthesis stays one primary call and explicitly retains independent replies if combined context exceeds budget",async()=>{
 const prompt="question",main=routes.cf_llama_33,seen=[];
 const statuses={cf_llama_33:{ready:true,budget:{callsRemaining:1,tokensRemaining:reservedTokens(main,prompt)}}};
 const result=await siriVoiceReply(prompt,["gpt_oss_20b",main.id],async(id,q)=>{seen.push({id,q});return id===main.id?"final":"candidate".repeat(200)},{statuses});
 assert.match(result.reply,/未能汇总交叉核对/);assert.ok(result.reply.includes("final"));assert.ok(result.reply.includes("candidate".repeat(200)));assert.equal(seen.length,2);assert.equal(seen[1].q,prompt);
});
