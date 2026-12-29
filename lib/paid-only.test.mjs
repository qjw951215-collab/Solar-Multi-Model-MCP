import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {monitoredMcp,monitorModels} from './mcp-monitor.mjs';
import {schema,paidSF} from './siliconflow.mjs';
import {hubAdditions,hubModels} from './aihubmix.mjs';
import {tackleAdditions,tackleModels} from './tacklekey.mjs';
import {readAnswer,recoverLimited} from './paid-chat.mjs';
import {providerQuotas} from './quotas.mjs';
import {routeStatuses} from './config-schema.mjs';
const k='sk-synthetic-testing-only';
const env={SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',
 SILICONFLOW_API_KEY:k,SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_FREE_CONFIRMED:'true',
 AIHUBMIX_API_KEY:k,AIHUBMIX_CONFIRMED:'true',AIHUBMIX_VERIFIED_IDS:["gemini","doubao","gemini_helium","gemini_hydrogen","cf_llama4","nemotron_super_vl","nim_minimax_m31","nim_step5","nim_inkling_small","nim_nano_omni","flint_11","glm_47_flash","gpt_oss_120b","orca_deepseek"],
 TACKLEKEY_API_KEY:k,TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:["amd_qwen4","amd_mimo","cf_llama_33","cf_mistral_small","cf_qwen_coder","nemotron_ultra","nim_lightning","gemma_4","gemma_26","intellect_4","particle_1","liquid_lfm3","gpt_oss_20b"],
 NVIDIA_API_KEY:'nvapi-synthetic-key-for-tests',NVIDIA_DIRECT_FREE_CONFIRMED:'true',GEMINI_API_KEY:k,GEMINI_FREE_TIER_CONFIRMED:'true'};
async function fixture(t){
 const {DB,close}=createDB(':memory:');t.after(close);
 await DB.prepare(schema).bind().run();
 const state={...env,DB};
 const ask=async(model,fetcher,provider)=>{
  const req=new Request('https://solar.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'local'},body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'ask_model',arguments:{model,provider,prompt:'test'}}})});
  return (await monitoredMcp(req,state,fetcher)).json();
 };
 return {state,ask};
}
const answer=model=>Response.json({model,choices:[{index:0,message:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:4,completion_tokens:1,total_tokens:5}});
test('39 paid mappings dispatch only to the expected host and exact model',async t=>{
 const {state,ask}=await fixture(t);
 const rows=monitorModels(state);
 assert.equal(rows.length,39);
 const urls={SiliconFlow:'api.siliconflow.cn',TackleKey:'api.tacklekey.com',AIHubMix:'aihubmix.com'};
 for(const row of rows){
  const sent=[];
  const result=await ask(row.tool,async(url,init)=>{
   const {model}=JSON.parse(init.body);sent.push([new URL(url).hostname,model]);return answer(model);
  });
  const expected=paidSF[row.tool]?.[0]??tackleModels[row.tool]??hubModels[row.tool];
  assert.equal(row.paid,true);
  assert.doesNotMatch(expected,/[-:]free$/);
  assert.deepEqual(sent,[[urls[row.provider],expected]],row.tool+JSON.stringify(result));
  assert.ok(result.result&&!result.result.isError,row.tool+JSON.stringify(result));
 }
 const statuses=routeStatuses(state);
 for(const id of Object.keys({...hubAdditions,...tackleAdditions}))assert.equal(statuses[id].catalogOnly,true);
});
test('missing paid matches and unavailable paid providers never dispatch to legacy hosts',async t=>{
 const {state,ask}=await fixture(t);
 let calls=0;
 const spy=async()=>{calls++;throw Error()};
 for(const id of ['amd_qwen_flash','cf_granite','nim_bolt','nim_nano_omni','flint_11']){
  assert.ok((await ask(id,spy)).result?.isError);
 }
 state.AIHUBMIX_CONFIRMED='false';
 state.TACKLEKEY_CONFIRMED='false';
 for(const id of ['gemini','sf_hunyuan_mt','nim_inkling_mini','glm_47_flash'])assert.ok((await ask(id,spy)).result?.isError);
 assert.equal((await providerQuotas(state,spy)).length,3);
 assert.equal(calls,0);
});
test('429 on AIHubMix switches once and bills the actual provider in history',async t=>{
 const {ask,state}=await fixture(t);
 const hosts=[];
 const r=await ask('gemini',async(url,init)=>{
  hosts.push(new URL(url).hostname);
  if(hosts.length===1)return new Response(null,{status:429});
  return answer(JSON.parse(init.body).model);
 });
 assert.deepEqual(hosts,['aihubmix.com','api.tacklekey.com']);
 assert.equal(JSON.parse(r.result.content[0].text).provider,'TackleKey');
 const row=(await state.DB.prepare('SELECT * FROM mcp_invocations').bind().all()).results[0];
 assert.equal(row.provider,'TackleKey');assert.equal(row.model,'google/gemini-3.5-flash-lite');
});
test('empty reasoning is diagnosed without replay or storing raw upstream text',async t=>{
 const {ask,state}=await fixture(t);
 let calls=0;
 await ask('gemini',async()=>{calls++;return Response.json({model:hubModels.gemini,choices:[{message:{reasoning_content:'private-data'}}]})});
 const row=(await state.DB.prepare('SELECT * FROM mcp_invocations').bind().all()).results[0];
 assert.equal(row.error_code,'CHAT_REASONING_ONLY');assert.equal(calls,1);
 assert.ok(!JSON.stringify(row).includes('private-data'));
});
test('honor retry hints and never replay ambiguous outcomes',async()=>{
 let calls=0;
 const again=()=>++calls;
 for(const first of [{httpStatus:429,retryAfter:'20'},{httpStatus:503},{httpStatus:403},{error:'timeout'}])assert.equal(await recoverLimited(first,again,null,async()=>{}),first);
 assert.equal(await recoverLimited({httpStatus:429},again,null,async()=>{}),1);
 const parse=payload=>readAnswer(Response.json(payload),'test',x=>x==='exact');
 assert.match((await parse({model:'wrong'})).error,/WRONG_MODEL/);
 assert.match((await parse({model:'exact',choices:[{finish_reason:'length'}]})).error,/OUTPUT_LIMIT/);
 assert.equal((await parse({model:'exact',choices:[{message:{content:[{type:'reasoning',text:'secret'},{type:'text',text:'OK'}]}}]})).answer,'OK');
});
