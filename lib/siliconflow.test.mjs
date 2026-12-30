import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {schema,holdSF,readSF,settleSF,paidSF,freeSF} from './siliconflow.mjs';
import {siriVoiceCandidates} from './siri-voice.mjs';
import {routes} from './config-schema.mjs';
import {mcp,INTERNAL_PAID_DISPATCH} from './gemini-mcp.mjs';
function database(t){const {DB,close}=createDB(':memory:');t.after(close);return DB}
test('concurrent paid models share one cap, unknown usage stays held, CN midnight resets day only',async t=>{
 const db=database(t),now=Date.parse('2026-12-28T15:59:59Z');
 const tickets=await Promise.all(Array.from({length:60},(_,i)=>holdSF(db,Object.keys(paidSF)[i%6],"test",1024,now)));
 assert.ok(tickets.includes(null)&&tickets[0]);
 const a=await readSF(db,now);assert.ok(a.dayLeft>=0&&a.monthLeft>=19.35);
 await settleSF(db,tickets[0],{});assert.deepEqual(await readSF(db,now),a);
 await settleSF(db,tickets[0],{prompt_tokens:10,completion_tokens:2});
 const b=await readSF(db,now+1000);assert.equal(b.dayLeft,.65);assert.ok(b.monthLeft>a.monthLeft&&b.monthLeft<20);
 await db.prepare("INSERT INTO solar_sf_cost VALUES('limit','2026-12-01','sf_glm',40000000,0)").bind().run();
 assert.equal(await holdSF(db,"sf_glm","x",1024,now+1000),null);
 assert.ok(await holdSF(db,"sf_glm","x",1024,Date.parse("2026-12-31T16:00:00Z")));
});
test('retired route absent; no paid reviewer alongside free routes',()=>{
 assert.equal(routes.nim_kimi_k31,undefined);
 const s={sf_kimi_26:{paid:true,ready:true,sharedPaidBudget:{available:true,dayLeft:.65,monthLeft:20,affordable:true}}};
 assert.deepEqual(siriVoiceCandidates(s),['sf_kimi_26']);
 assert.deepEqual(siriVoiceCandidates({...s,sf_qwen3_8b:{ready:true}}),['sf_qwen3_8b']);
 assert.deepEqual(siriVoiceCandidates({...s,gpt_oss_20b:{ready:true}}),['gpt_oss_20b']);
});
test('paid calls need owner opt-in and a working ledger, settle usage for all fixed IDs',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_FREE_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
 let calls=0;
 const ask=async id=>(await mcp(new Request("https://local.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"owner"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"ask_model",arguments:{model:id,prompt:"hello"}}})}),env,async(url,init)=>{
  calls++;const body=JSON.parse(init.body);assert.equal(body.model,paidSF[id][0]);assert.equal(body.enable_thinking,["sf_hy_flash","sf_longcat"].includes(id)?undefined:false);
  return Response.json({model:body.model,choices:[{message:{content:"hi"}}],usage:{prompt_tokens:10,completion_tokens:2}});
 })).json();
 assert.ok((await ask("sf_kimi_26")).result.isError);assert.equal(calls,0);
 env.SILICONFLOW_PAID_CONFIRMED="true";
 assert.match((await ask("sf_kimi_26")).result.content[0].text,/paid_authorization_required/);assert.equal(calls,0);
 env.INTERNAL_PAID_DISPATCH=true; // string property cannot create the trusted Symbol.
 assert.match((await ask("sf_kimi_26")).result.content[0].text,/paid_authorization_required/);assert.equal(calls,0);
 env[INTERNAL_PAID_DISPATCH]=true;
 for(const id of Object.keys(paidSF))assert.match(JSON.stringify(await ask(id)),/SiliconFlow/);
 assert.equal(calls,Object.keys(paidSF).length);assert.equal((await readSF(DB)).pending,0);
 delete env.DB;assert.ok((await ask("sf_kimi_26")).result.isError);assert.equal(calls,Object.keys(paidSF).length);
});
import {sfLimit,sfTestMessage,sfWait} from './siliconflow.mjs';
import {readRouteHealth,providerHealthKey} from './route-health.mjs';
test('429 diagnostics expose only allowlisted categories and retry interval',async()=>{
 for(const [message,kind] of [['RPM limit reached','RPM'],['tokens per day','TPD'],['RPM and TPM','UNKNOWN'],['secret','UNKNOWN']]){
  const text=await sfLimit(Response.json({error:{message:message+' private <script>'}},{status:429,headers:{'Retry-After':'900'}}));
  assert.equal(text,'SiliconFlow HTTP 429 '+kind+' Retry-After=900');
  assert.match(sfTestMessage({result:{content:[{text}]}}),/900 秒/);
 }
 assert.equal(sfWait(new Headers({'Retry-After':new Date(1200000).toUTCString()}),0),1200);
 assert.equal(await sfLimit(new Response('<html>secret</html>',{status:429})),'SiliconFlow HTTP 429 UNKNOWN');
});
test('429 honors a longer upstream wait and suppresses duplicate dispatch',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_FREE_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
 let count=0;
 const ask=async()=>(await mcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'sf_qwen3_8b',prompt:'hello'}}})}),env,async()=>{
  count++;return Response.json({message:'TPM limit private'},{status:429,headers:{'retry-after':'1800'}});
 })).json();
 const res=await ask();assert.match(sfTestMessage(res),/每分钟 Token/);
 const h=(await readRouteHealth(DB))[providerHealthKey("sf_qwen3_8b","siliconflow")];
 assert.equal(h.cooldown_until-h.updated_at,1800000);
 assert.match(sfTestMessage(await ask()),/冷却中/);assert.equal(count,1);
});
import {amount} from './siliconflow.mjs';
test('CN tariff boundaries, cache prices, missing or impossible cache data',async t=>{
 const db=database(t);
 for(const [clock,rate] of [['01:59',10],['02:00',5],['07:59',5],['08:00',10]]){
  const now=Date.parse('2026-12-28T'+clock+':00+08:00');
  const before=(await readSF(db,now).catch(()=>({monthLeft:20}))).monthLeft;
  const ticket=await holdSF(db,'sf_deepseek','test',8,now);
  await settleSF(db,ticket,{prompt_tokens:1000,completion_tokens:1000},now+1000);
  assert.equal(Math.round((before-(await readSF(db,now)).monthLeft)*1e6),rate*1000);
 }
 assert.equal(amount('sf_deepseek',1000,1000,1000,true),8040);
 assert.equal(amount('sf_kimi_code',1000,1000,1000),56600);
 assert.equal(amount('sf_kimi_26',1000,1000,1000),56200);
 assert.equal(amount('sf_glm_flash',1000,1000,1000),6060);
 assert.equal(amount('sf_glm',1000,1000,1000),60000);
 assert.equal(amount('sf_qwen',1000,1000,1000),30000);
 assert.equal(amount('sf_deepseek',1000,1000,1001),20000);
});
test('a rejected paid request does not consume CNY, ambiguous failure retains its hold',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_FREE_CONFIRMED:"true",SILICONFLOW_PAID_CONFIRMED:"true",[INTERNAL_PAID_DISPATCH]:true,MCP_ENABLED_TIERS:"all"};
 const ask=async(model,status)=>mcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model,prompt:'test'}}})}),env,async()=>Response.json({message:'RPM'},{status}));
 await ask('sf_kimi_code',429);
 const a=await readSF(DB);assert.equal(a.dayLeft,.65);assert.equal(a.monthLeft,20);assert.equal(a.pending,0);
 await ask('sf_deepseek',503);
 const b=await readSF(DB);assert.ok(b.dayLeft<.65);assert.equal(b.pending,1);
});
test('distinguish a zero RPM ceiling from a payment error without echoing response payloads',async()=>{
 const message=await sfLimit(Response.json({message:"RPM limit: 0 secret"},{status:429}));
 assert.equal(message,'SiliconFlow HTTP 429 RPM Limit=0');
 const view=text=>sfTestMessage({result:{content:[{text}]}});
 assert.match(view(message),/上限 0 RPM/);
 assert.match(view('SiliconFlow HTTP 402'),/欠费/);
});

import {sfRequest,sfResponse,sfResponseDetailed} from './siliconflow-transport.mjs';
test('SiliconFlow transport keeps the fixed CN URL, new key format, and one trace per call',()=>{
 const trace=crypto.randomUUID(),key=("pk-"+"x".repeat(48));
 for(const model of [...Object.values(freeSF),...Object.values(paidSF).map(x=>x[0])]){
  const {url,init}=sfRequest(model,'test',key,16,trace);
  const body=JSON.parse(init.body);
  assert.equal(url,'https://api.siliconflow.cn/v1/chat/completions');
  assert.equal(init.headers.Authorization,'Bearer '+key);
  assert.equal(init.headers['X-Trace-Id'],trace);
  assert.equal(init.redirect,'error');assert.equal(init.signal,undefined);assert.equal(init.headers.Accept,'text/event-stream');
  const caller=new AbortController();assert.equal(sfRequest(model,'test',key,16,trace,caller.signal).init.signal,caller.signal);
  assert.deepEqual(body,{model,messages:[{role:'user',content:'test'}],stream:true,...(["THUDM/GLM-Z1-9B-0414","tencent/Hunyuan-MT-7B","tencent/Hy4.1-flash","meituan-longcat/LongCat-2.0"].includes(model)?{}:{enable_thinking:false}),max_tokens:16});
 }
});
test('DeepSeek SSE returns final answer and usage, rejects incomplete/mismatched streams',async()=>{
 const model=paidSF.sf_deepseek[0],usage={prompt_tokens:10,completion_tokens:2,total_tokens:12};
 const first={model,choices:[{index:0,delta:{reasoning_content:'private',content:'O'},finish_reason:null}]};
 const second={model,choices:[{index:0,delta:{content:'K'},finish_reason:'stop'}],usage};
 const sse=(a,b,done=true)=>new Response('data: '+JSON.stringify(a)+'\r\n\r\ndata: '+JSON.stringify(b)+'\n\n'+(done?'data: [DONE]\n\n':''),{headers:{'Content-Type':'text/event-stream'}});
 assert.deepEqual(await sfResponse(sse(first,second),model),{answer:'OK',usage});
 assert.equal(await sfResponse(sse(first,second,false),model),null);
 assert.equal(await sfResponse(sse({...first,model:'wrong'},second),model),null);
 assert.deepEqual(await sfResponse(new Response(JSON.stringify({model,choices:[{message:{content:'OK'}}],usage}),{headers:{'Content-Type':'application/json'}}),model),{answer:'OK',usage});
});
test('single failed DeepSeek stream request keeps 429 trace private-safe and releases hold',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:("pk-"+"x".repeat(48)),SILICONFLOW_PAID_CONFIRMED:"true",[INTERNAL_PAID_DISPATCH]:true,SILICONFLOW_FREE_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
 let calls=0,trace;
 const res=await (await mcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'sf_deepseek',prompt:'test'}}})}),env,async(url,init)=>{
  calls++;trace=init.headers['X-Trace-Id'];assert.equal(JSON.parse(init.body).stream,true);
  return Response.json({message:'RPM secret content'},{status:429,headers:{'Retry-After':'900','x-siliconcloud-trace-id':'malicious raw payload'}});
 })).json();
 assert.equal(calls,1);assert.ok(res.result.isError);
 const msg=sfTestMessage(res);assert.ok(msg.includes(trace));assert.match(msg,/900 秒/);assert.doesNotMatch(msg,/secret|malicious/);
 const usage=await readSF(DB);assert.equal(usage.dayLeft,.65);assert.equal(usage.monthLeft,20);assert.equal(usage.pending,0);
});

test('paid DeepSeek SSE usage settles precisely; incomplete stream retains reservation',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:"pk-"+"x".repeat(48),SILICONFLOW_PAID_CONFIRMED:"true",[INTERNAL_PAID_DISPATCH]:true,SILICONFLOW_FREE_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
 let calls=0;
 const ask=async complete=>(await mcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'sf_deepseek',prompt:'test'}}})}),env,async(url,init)=>{
  calls++;
  const model=JSON.parse(init.body).model;
  const value={model,choices:[{index:0,delta:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:10,completion_tokens:2,total_tokens:12}};
  return new Response('data: '+JSON.stringify(value)+'\n\n'+(complete?'data: [DONE]\n\n':''),{headers:{'Content-Type':'text/event-stream'}});
 })).json();
 const good=await ask(true);assert.equal(JSON.parse(good.result.content[0].text).answer,'OK');
 let ledger=await readSF(DB);assert.equal(ledger.pending,0);assert.ok(ledger.dayLeft<.65&&ledger.dayLeft>.649);
 const bad=await ask(false);assert.ok(bad.result.isError);assert.equal(calls,2);
 ledger=await readSF(DB);assert.equal(ledger.pending,1);
});

test('8 and 128 token owner diagnostics use the same paid budget, fixed GLM endpoint and no retry',async t=>{
 for(const cap of [8,128]){
  const DB=database(t),env={DB,SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_FREE_CONFIRMED:"true",SILICONFLOW_PAID_CONFIRMED:"true",[INTERNAL_PAID_DISPATCH]:true,MCP_ENABLED_TIERS:"all",INTERNAL_SMOKE_MAX_TOKENS:cap};
  const prompt=cap===8?'Reply only OK':'Explain in two short sentences why the sky looks blue.';
  let count=0;
  const ask=async()=>mcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'sf_glm',prompt}}})}),env,async(url,init)=>{
   count++;assert.equal(url,'https://api.siliconflow.cn/v1/chat/completions');const body=JSON.parse(init.body);
   assert.equal(body.model,'zai-org/GLM-5.3');assert.equal(body.max_tokens,cap);assert.equal(body.messages[0].content,prompt);
   return Response.json({error:{message:'RPM limit reached'}},{status:429});
  });
  assert.match(sfTestMessage(await(await ask()).json()),/HTTP 429/);
  assert.equal(count,1);const ledger=await readSF(DB);assert.equal(ledger.dayLeft,.65);assert.equal(ledger.monthLeft,20);assert.equal(ledger.pending,0);
  assert.match(sfTestMessage(await(await ask()).json()),/冷却/);assert.equal(count,1);
 }
});

import {readRouteBudgets,updateRouteBudget} from './route-budgets.mjs';
import {monitoredMcp} from './mcp-monitor.mjs';
function sfOwner(t){
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:'sk-synthetic-only-test',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true'};
 const sent=[];
 async function call(model,status=200,owner=true,provider){
  const req=new Request('https://local.invalid/mcp',{method:'POST',headers:owner?{'x-solar-verified-owner':'owner'}:{},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model,prompt:'hello',provider}}})});
  const response=await monitoredMcp(req,env,async(url,init)=>{
   const {model}=JSON.parse(init.body);sent.push(model);
   return status===200?Response.json({model,choices:[{message:{content:'ok'}}],usage:{prompt_tokens:11,completion_tokens:1}}):Response.json({message:'RPM'},{status});
  });
  return response.json();
 }
 return {DB,env,sent,call};
}
test('explicit paid MCP remains available after five calls and both old CNY caps',async t=>{
 const {DB,env,sent,call}=sfOwner(t);
 const {day}=await readSF(DB);
 await DB.prepare(schema).bind().run();
 await DB.prepare("INSERT INTO solar_sf_cost VALUES('prior',?,'sf_glm',40000001,0)").bind(day).run();
 for(let i=0;i<7;i++){
  const r=await call('paid:sf_deepseek',200,true,'siliconflow');
  assert.equal(JSON.parse(r.result.content[0].text).answer,'ok');
 }
 assert.deepEqual(sent,Array(7).fill(paidSF.sf_deepseek[0]));
 assert.equal((await readRouteBudgets(DB)).sf_deepseek.calls,7);
 assert.equal((await readSF(DB)).pending,0);
 assert.equal(await holdSF(DB,'sf_glm','test',8),null);
 await call('paid:sf_deepseek',200,false);
 await call('paid:sf_deepseek',200,true,'other');
 await call('paid:auto');await call('paid:sf_qwen3_8b');await call('sf_deepseek');
 env.SILICONFLOW_PAID_CONFIRMED='false';
 await call('paid:sf_deepseek');
 assert.equal(sent.length,7);
});
test('only free SiliconFlow is auto-selected, 429 releases usage but keeps cooldown',async t=>{
 const {DB,sent,call}=sfOwner(t);
 for(let i=0;i<6;i++)await call('auto');
 await call('sf_qwen3_8b',429);
 await call('sf_qwen3_8b');
 assert.deepEqual(sent,Array(7).fill('Qwen/Qwen3-8B'));
 const b=(await readRouteBudgets(DB)).sf_qwen3_8b;
 assert.equal(b.unlimited,true);assert.equal(b.calls,6);assert.equal(b.tokens,72);
 assert.equal((await readRouteHealth(DB))[providerHealthKey("sf_qwen3_8b","siliconflow")].last_error_code,429);
});
test('saved owner budgets and disabled routes still take precedence',async t=>{
 const {env,sent,call}=sfOwner(t);
 await updateRouteBudget(env,{route_id:'sf_qwen3_8b',max_calls:1,max_tokens:10000});
 await call('sf_qwen3_8b');await call('sf_qwen3_8b');
 env.ROUTE_PREFERENCES={sf_glm:{enabled:false}};
 await env.DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES('sf_glm',0,0,1)").bind().run();
 await call('paid:sf_glm');
 assert.deepEqual(sent,['Qwen/Qwen3-8B']);
});

import {siriApi} from './siri-api.mjs';
import {reserveBudget,settleBudget,readSharedPaidBudget} from './route-budgets.mjs';

test('usage-only deployment tracks every route without applying saved limits or erasing them',async t=>{
 const DB=database(t),env={DB,SOLAR_LOCAL_QUOTAS:'off'};
 for(const route of Object.values(routes)){
  await updateRouteBudget({DB},{route_id:route.id,max_calls:1,max_tokens:1});
  const ticket=await reserveBudget(DB,route,'hello',env);
  assert.ok(ticket,route.id);
  await settleBudget(DB,ticket,true,{totalTokens:12});
 }
 const active=await readRouteBudgets(DB,Date.now(),env),saved=await readRouteBudgets(DB);
 assert.equal(Object.keys(active).length,57);
 for(const [id,b] of Object.entries(active)){
  assert.deepEqual([b.usageOnly,b.maxCalls,b.maxTokens,b.calls,b.tokens,b.exhausted],[true,null,null,1,12,false]);
  assert.equal(saved[id].maxCalls,1);assert.equal(saved[id].exhausted,true);
 }
});
test('Siri standby and owner probe can charge past both former caps and record usage',async t=>{
 const {DB,env,call,sent}=sfOwner(t);
 Object.assign(env,{SOLAR_LOCAL_QUOTAS:'off',MCP_ACCESS_TOKEN:'m'.repeat(48),SIRI_ACCESS_TOKEN:'a'.repeat(64)});
 await DB.prepare(schema).bind().run();
 const {day}=await readSF(DB);
 await DB.prepare("INSERT INTO solar_sf_cost VALUES('past',?,'sf_glm',40000001,0)").bind(day).run();
 await DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES('sf_qwen3_8b',0,0,1)").bind().run();
 const req=new Request('https://local.invalid/api/siri',{method:'POST',headers:{Authorization:'Bearer '+env.SIRI_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({mode:'voice',prompt:'hello'})});
 const response=await siriApi(req,env,{fetcher:async(url,init)=>{
  const {model}=JSON.parse(init.body);
  sent.push(model);
  return Response.json({model,choices:[{message:{content:'hello'}}],usage:{prompt_tokens:10,completion_tokens:1}});
 }});
 assert.equal((await response.json()).ok,true);
 assert.equal(sent.length,1);assert.ok(Object.values(paidSF).some(([id])=>id===sent[0]));
 env[INTERNAL_PAID_DISPATCH]=true;env.INTERNAL_SMOKE_MAX_TOKENS=8;
 assert.equal((await call('sf_glm')).result.isError,undefined);
 assert.equal(sent.length,2);
 const usage=await readSharedPaidBudget(env);
 assert.deepEqual([usage.unlimited,usage.dayLeft,usage.monthLeft,usage.pending],[true,null,null,0]);
 assert.equal(usage.models.reduce((n,m)=>n+m.calls,0),3);
});

test('SF priority maps exact equivalents, preserves independent reviewers, uses the real endpoint',async t=>{
 const {env,DB}=sfOwner(t);
 Object.assign(env,{SOLAR_SF_PRIORITY:'paid',SOLAR_LOCAL_QUOTAS:'off',MCP_ENABLED_TIERS:'all',GEMINI_API_KEY:'test-only-gemini-key',GEMINI_FREE_TIER_CONFIRMED:'true'});
 const sent=[];
 const call=async(name,args)=> (await mcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:name==='models_status'?{}:{...args,prompt:'hi'}}})}),env,async(url,init)=>{
  sent.push(new URL(url).hostname);
  if(url.includes('googleapis'))return Response.json({candidates:[{content:{parts:[{text:'ok'}]}}]});
  const {model}=JSON.parse(init.body);
  return Response.json({model,choices:[{message:{content:'ok'}}],usage:{prompt_tokens:9,completion_tokens:1}});
 })).json();
 for(const [model,sf] of Object.entries({auto:'sf_deepseek',deepseek:'sf_deepseek',amd_hy:'sf_hy_flash',amd_glm_53_flash:'sf_glm_flash',glm_53:'sf_glm',qwen_38:'sf_qwen'})){
  const v=await call('ask_model',{model});
  assert.equal(JSON.parse(v.result.content[0].text).model,paidSF[sf][0]);
  assert.equal(sent.at(-1),'api.siliconflow.cn');
 }
 await call('ask_model',{model:'gemini'});assert.equal(sent.at(-1),'generativelanguage.googleapis.com');
 const r=await call('cross_check',{});
 const answers=JSON.parse(r.result.content[0].text).results;
 assert.deepEqual(answers.map(a=>a.provider),['siliconflow','gemini']);
 const statuses=JSON.parse((await call('models_status',{})).result.content[0].text);
 assert.equal(siriVoiceCandidates(statuses,undefined,'hi',env).at(-1),'sf_deepseek');
 for(const id of ['deepseek','amd_hy','amd_glm_53_flash','glm_53','qwen_38'])assert.equal(statuses[id],undefined);
 assert.equal(Object.values(statuses).filter(s=>s.route_id).length,44);
 for(const [id,kept] of Object.entries({nim_ultra:"nemotron_ultra",nim_super_vl:"nemotron_super_vl",nemotron_lightning:"nim_lightning",nemotron_nano_omni:"nim_nano_omni"})){
   assert.equal(statuses[id],undefined);assert.equal(statuses[kept].route_id,kept);
 }
 const beforePin=sent.length,pin=await call('ask_model',{model:'deepseek',provider:'amd'});
 assert.equal(pin.error.code,-32602);assert.equal(sent.length,beforePin);
 for(const args of [{model:'sf_deepseek',provider:'siliconflow'},{model:'Qwen/Qwen3.8-27B'}]){
  const n=sent.length;await call('ask_model',args);assert.equal(sent.length,n+1);assert.equal(sent.at(-1),'api.siliconflow.cn');
 }
 const n=sent.length;
 env.SILICONFLOW_PAID_CONFIRMED='false';
 await call('ask_model',{model:'deepseek'});assert.equal(sent.length,n);
});

test('SiliconFlow empty reasoning, output limit and wrong identities are distinguished without exposing provider text',async()=>{
 const {sfResponseDetailed}=await import('./siliconflow-transport.mjs');
 const model=paidSF.sf_longcat[0];
 for(const [body,type] of [
  [{model,choices:[{message:{reasoning_content:'private-response'},finish_reason:'length'}]},'OUTPUT_LIMIT'],
  [{model,choices:[{message:{reasoning_content:'private-response'},finish_reason:'stop'}]},'REASONING_ONLY'],
  [{model:'another-private-model',choices:[{message:{content:'private-response'}}]},'WRONG_MODEL'],
  [{model,choices:[{message:{content:''},finish_reason:'stop'}]},'EMPTY_ANSWER']
 ]){
  const result=await sfResponseDetailed(Response.json(body),model);
  assert.match(result.error,new RegExp('SOLAR_DIAGNOSTIC='+type+'$'));
  assert.doesNotMatch(result.error,/private-response|another-private-model/);
  const sanitized=sfTestMessage({result:{content:[{text:result.error+' Trace-ID=00000000-0000-0000-0000-000000000000'}]}});
  assert.match(sanitized,/未自动重试/);
  assert.doesNotMatch(sanitized,/private-response|another-private-model/);
 }
});

test('all SiliconFlow text models consume terminal SSE with usage, never reasoning; typed incomplete and malformed results',async()=>{
 const usage={prompt_tokens:15,completion_tokens:22,total_tokens:37};
 const sse=(frames,done=true)=>new Response(frames.map(x=>'data: '+(typeof x==='string'?x:JSON.stringify(x))+'\n\n').join('')+(done?'data: [DONE]\n\n':''),{headers:{'Content-Type':'text/event-stream'}});
 for(const model of [...Object.values(freeSF),...Object.values(paidSF).map(x=>x[0])]){
  const chunk=(delta,finish_reason=null)=>({model,choices:[{index:0,delta,finish_reason}]});
  const metered={model,choices:[],usage};
  const first=chunk({content:'甲',reasoning_content:'PRIVATE_REASONING'});
  assert.deepEqual(await sfResponseDetailed(sse([first,chunk({content:'乙'},'stop'),metered]),model),{answer:'甲乙',usage});
  assert.deepEqual(await sfResponseDetailed(sse([first,chunk({},'length'),metered]),model),{answer:'甲',usage,truncated:true});
  for(const [frames,done,diagnostic] of [
   [[first,chunk({content:'乙'},'stop'),metered],false,'STREAM_INCOMPLETE'],
   [[{...first,model:'PRIVATE_WRONG_MODEL'}],true,'WRONG_MODEL'],
   [[chunk({reasoning_content:'PRIVATE_REASONING'},'stop'),metered],true,'REASONING_ONLY'],
   [[chunk({reasoning_content:'PRIVATE_REASONING'},'length'),metered],true,'OUTPUT_LIMIT'],
   [[chunk({refusal:'PRIVATE_REFUSAL'},'content_filter'),metered],true,'FILTERED'],
   [[{error:{message:'PRIVATE_PROVIDER_ERROR'}}],true,'API_ERROR'],
   [['PRIVATE_INVALID_JSON'],true,'INVALID_JSON'],
   [[chunk({tool_calls:[{}]},'tool_calls')],true,'STREAM_UNSUPPORTED'],
   [[{model,choices:[{delta:{content:'a'}},{delta:{content:'b'}}]}],true,'STREAM_UNSUPPORTED'],
   [[chunk({role:'user',content:'untrusted'},'stop')],true,'STREAM_UNSUPPORTED'],
   [[chunk({content:{unexpected:'content'}},'stop')],true,'STREAM_UNSUPPORTED'],
   [[chunk({content:'甲'},'stop'),chunk({content:'乙'})],true,'STREAM_UNSUPPORTED']
  ]){
   const result=await sfResponseDetailed(sse(frames,done),model);
   assert.match(result.error,new RegExp('SOLAR_DIAGNOSTIC='+diagnostic+'$'));assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
   if(!done)assert.equal(result.usage,undefined);
  }
 }
 const model=paidSF.sf_kimi_code[0];
 assert.deepEqual(await sfResponseDetailed(sse([{model,choices:[{delta:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:1,completion_tokens:2,total_tokens:3,private_data:'PRIVATE_USAGE',prompt_tokens_details:{cached_tokens:1,private:'PRIVATE_USAGE'}}}]),model),{answer:'OK',usage:{prompt_tokens:1,completion_tokens:2,total_tokens:3,prompt_tokens_details:{cached_tokens:1}}});
 assert.deepEqual(await sfResponseDetailed(sse([{model,choices:[{delta:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:1,completion_tokens:2,total_tokens:999}}]),model),{answer:'OK',usage:null});
 assert.match((await sfResponseDetailed(new Response('x'.repeat(2*1024*1024+1),{headers:{'Content-Type':'application/json'}}),model)).error,/STREAM_SIZE_LIMIT/);
 const tooBig={model,choices:[{delta:{content:'x'.repeat(128001)},finish_reason:'stop'}]};
 assert.match((await sfResponseDetailed(sse([tooBig]),model)).error,/STREAM_SIZE_LIMIT/);
 const tooManyReasoningBytes={model,choices:[{delta:{reasoning_content:'x'.repeat(2*1024*1024)},finish_reason:'stop'}]};
 assert.match((await sfResponseDetailed(sse([tooManyReasoningBytes]),model)).error,/STREAM_SIZE_LIMIT/);
 for(const name of ['TimeoutError','TypeError']){
  const broken=new Response(new ReadableStream({start(c){c.error(Object.assign(Error('PRIVATE_NETWORK'),{name}))}}),{headers:{'Content-Type':'text/event-stream'}});
  assert.match((await sfResponseDetailed(broken,model)).error,new RegExp(name==='TimeoutError'?'TIMEOUT$':'NETWORK$'));
 }
});


test('Kimi native length-ended response is not a final answer; terminal usage settles precisely',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:'sk-synthetic-only-test',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true',SOLAR_LOCAL_QUOTAS:'off'};
 let calls=0;
 const invoke=async mode=>(await (await monitoredMcp(new Request('https://local.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'owner'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'paid:sf_kimi_code',prompt:'test'}}})}),env,async(url,init)=>{
  calls++;assert.ok(init.signal instanceof AbortSignal&&!init.signal.aborted);const body=JSON.parse(init.body);assert.equal(body.stream,true);assert.equal(body.enable_thinking,true);assert.ok(body.max_tokens>200000);assert.equal(body.thinking_budget,undefined);
  if(mode==='timeout')throw Object.assign(Error('PRIVATE_NETWORK'),{name:'TimeoutError'});
  const value={model:body.model,choices:[{index:0,delta:{content:'partial',reasoning_content:'PRIVATE_REASONING'},finish_reason:'length'}],usage:{prompt_tokens:11,completion_tokens:13,total_tokens:24}};
  return new Response('data: '+JSON.stringify(value)+'\n\n'+(mode==='partial'?'data: [DONE]\n\n':''),{headers:{'Content-Type':'text/event-stream'}});
 })).json());
 const partial=await invoke('partial');
 assert.equal(partial.result.isError,true);assert.match(partial.result.content[0].text,/SOLAR_DIAGNOSTIC=OUTPUT_LIMIT/);assert.doesNotMatch(partial.result.content[0].text,/partial|PRIVATE_REASONING/);
 assert.equal((await readSF(DB)).pending,0);
 const before=await readRouteBudgets(DB);assert.equal(before.sf_kimi_code.tokens,24);
 const interrupted=await invoke('incomplete');
 assert.match(interrupted.result.content[0].text,/STREAM_INCOMPLETE/);assert.equal((await readSF(DB)).pending,1);
 const timeout=await invoke('timeout');
 assert.match(timeout.result.content[0].text,/SOLAR_DIAGNOSTIC=TIMEOUT Trace-ID=/);
 assert.equal(calls,3);assert.equal((await readSF(DB)).pending,2);
 assert.doesNotMatch(JSON.stringify({partial,interrupted,timeout}),/PRIVATE_/);
});
