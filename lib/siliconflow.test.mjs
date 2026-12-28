import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {holdSF,readSF,settleSF,paidSF} from './siliconflow.mjs';
import {siriVoiceCandidates} from './siri-voice.mjs';
import {routes} from './config-schema.mjs';
import {mcp} from './gemini-mcp.mjs';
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
 const s={sf_kimi_26:{paid:true,ready:true}};
 assert.deepEqual(siriVoiceCandidates(s),['sf_kimi_26']);
 assert.deepEqual(siriVoiceCandidates({...s,sf_qwen3_8b:{ready:true}}),['sf_qwen3_8b']);
 assert.deepEqual(siriVoiceCandidates({...s,gpt_oss_20b:{ready:true}}),['gpt_oss_20b']);
});
test('paid calls need owner opt-in and a working ledger, settle usage for all six fixed IDs',async t=>{
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_FREE_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
 let calls=0;
 const ask=async id=>(await mcp(new Request("https://local.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"owner"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"ask_model",arguments:{model:id,prompt:"hello"}}})}),env,async(url,init)=>{
  calls++;const body=JSON.parse(init.body);assert.equal(body.model,paidSF[id][0]);assert.equal(body.enable_thinking,false);
  return Response.json({model:body.model,choices:[{message:{content:"hi"}}],usage:{prompt_tokens:10,completion_tokens:2}});
 })).json();
 assert.ok((await ask("sf_kimi_26")).result.isError);assert.equal(calls,0);
 env.SILICONFLOW_PAID_CONFIRMED="true";
 for(const id of Object.keys(paidSF))assert.match(JSON.stringify(await ask(id)),/SiliconFlow/);
 assert.equal(calls,6);assert.equal((await readSF(DB)).pending,0);
 delete env.DB;assert.ok((await ask("sf_kimi_26")).result.isError);assert.equal(calls,6);
});
import {sfLimit,sfTestMessage,sfWait} from './siliconflow.mjs';
import {readRouteHealth} from './route-health.mjs';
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
 const h=(await readRouteHealth(DB)).sf_qwen3_8b;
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
 const DB=database(t),env={DB,SILICONFLOW_API_KEY:"sk-testonlyfake123",SILICONFLOW_FREE_CONFIRMED:"true",SILICONFLOW_PAID_CONFIRMED:"true",MCP_ENABLED_TIERS:"all"};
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
