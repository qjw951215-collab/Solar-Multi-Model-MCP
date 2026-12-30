import test from "node:test";
import assert from "node:assert/strict";
import {amdCatalog} from "./amd-catalog.mjs";
import {createDB} from "./sqlite.mjs";
import {mcp} from "./gemini-mcp.mjs";
import {readRouteHealth,providerHealthKey} from "./route-health.mjs";
const key="rc-cache-test-only-not-real";
const item={id:"Qwen4-35B-A3B",free:false,pricing:{prompt:"0.000000035",completion:"0.00000007"},architecture:{input_modalities:["text"],output_modalities:["text"]},description:"PRIVATE_IGNORE_ME"};
test("AMD catalog cache expires, ignores failures, and isolates changed keys",async()=>{
 let calls=0,fail=false;
 const fetcher=async(url,init)=>{calls++;assert.ok(url.endsWith("/models"));assert.equal(init.redirect,"manual");return fail?new Response("",{status:429}):Response.json({data:[item]});};
 const one=await amdCatalog(key,fetcher,{now:1000});assert.equal(one.list[0].id,item.id);assert.doesNotMatch(JSON.stringify(one),/PRIVATE_IGNORE_ME/);
 await amdCatalog(key,fetcher,{now:1001});assert.equal(calls,1);
 await amdCatalog(key+"-changed",fetcher,{now:1002});assert.equal(calls,2);
 fail=true;assert.equal((await amdCatalog(key,fetcher,{now:121001})).httpStatus,429);assert.equal(calls,3);
 fail=false;assert.ok((await amdCatalog(key,fetcher,{now:121002})).list);assert.equal(calls,4);
});
test("AMD same key reuses catalog but reads current points for each request; honors upstream Retry-After",async t=>{
 const {DB,close}=createDB(":memory:");t.after(close);
 const env={DB,AMD_API_KEY:key+"-integration",AMD_FREE_TIER_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
 const counts={models:0,usage:0,chat:0};
 const ask=async()=>mcp(new Request("https://local.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"owner"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"ask_model",arguments:{model:"amd_qwen4",prompt:"test"}}})}),env,async(url)=>{
  if(url.endsWith("/models")){counts.models++;return Response.json({data:[item]});}
  if(url.includes("/usage?")){counts.usage++;return Response.json({daily_cost_limit_usd:10,daily_cost_remaining_usd:9,daily_cost_used_usd:1,daily_reset_timezone:"Asia/Shanghai"});}
  counts.chat++;return counts.chat===1?Response.json({model:item.id,choices:[{message:{content:"ok"}}],usage:{prompt_tokens:4,completion_tokens:2}}):new Response("private upstream",{status:429,headers:{"Retry-After":"1200"}});
 });
 assert.equal((await(await ask()).json()).result.isError,undefined);
 assert.equal((await(await ask()).json()).result.isError,true);
 assert.deepEqual(counts,{models:1,usage:2,chat:2});
 const h=(await readRouteHealth(DB))[providerHealthKey("amd_qwen4","amd")];assert.equal(h.cooldown_until-h.updated_at,1200000);
 assert.equal((await(await ask()).json()).result.isError,true);assert.deepEqual(counts,{models:1,usage:2,chat:2});
});
