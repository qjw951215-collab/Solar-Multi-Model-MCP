import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {monitoredMcp,monitorModels,monitorSnapshot} from './mcp-monitor.mjs';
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
test('43 paid mappings dispatch only to the expected host and exact model',async t=>{
 const {state,ask}=await fixture(t);
 const rows=monitorModels(state);
 assert.equal(rows.length,43);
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
test('AIHubMix-only named model stays on its authorized supplier; unverified catalog is not a fallback',async t=>{
 const {ask,state}=await fixture(t);
 const hosts=[];
 const r=await ask('gemini',async(url,init)=>{
  hosts.push(new URL(url).hostname);
  if(hosts.length===1)return new Response(null,{status:429});
  return answer(JSON.parse(init.body).model);
 });
 assert.deepEqual(hosts,['aihubmix.com']);
 assert.equal(r.result.isError,true);
 const row=(await state.DB.prepare('SELECT * FROM mcp_invocations').bind().all()).results[0];
 assert.equal(row.provider,'AIHubMix');assert.equal(row.model,hubModels.gemini);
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

import {siriApi} from './siri-api.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
async function mediaCall(state,media,fetcher,options={}){
 const key='a'.repeat(64);
 const req=new Request('https://solar.invalid/api/siri',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
 body:JSON.stringify({mode:'media',consent:true,prompt:'describe',media,...options})});
 return (await siriApi(req,{...state,SIRI_ACCESS_TOKEN:key,MCP_ACCESS_TOKEN:'b'.repeat(64)},{fetcher})).json();
}
test('Siri images use the chosen paid vision model once and never send the file in a URL',async t=>{
 const {state}=await fixture(t);state.TACKLEKEY_VERIFIED_IDS=[...state.TACKLEKEY_VERIFIED_IDS,'nemotron_super_vl'];
 for(const model of [undefined,'cf_llama4']){
  const calls=[];
  const r=await mediaCall(state,{mime_type:'image/png',data:png},async(url,init)=>{
   const body=JSON.parse(init.body);calls.push([url,body.messages[0].content[1].image_url.url,body.model]);
   return answer(body.model);
  },{model});
  assert.equal(r.reply,'OK');
  assert.deepEqual(calls,[[model?'https://aihubmix.com/v1/chat/completions':'https://api.tacklekey.com/v1/chat/completions','data:image/png;base64,'+png,model?hubModels.cf_llama4:tackleModels.nemotron_super_vl]]);
 }
});
test('Siri PDF, audio and video are inline, paid Gemini only, no token-count probe or payload log',async t=>{
 const {state}=await fixture(t);
 for(const [mime_type,header] of [['application/pdf','%PDF-1.7'],['audio/mpeg','ID3sound'],['video/mp4','0000ftypisom']]){
  const data=btoa(header+'test-data'),calls=[];
  const r=await mediaCall(state,{mime_type,data},async(url,init)=>{
   calls.push([url,JSON.parse(init.body).contents[0].parts[1].inlineData,init.headers['x-goog-api-key']]);
   return Response.json({candidates:[{content:{parts:[{thought:true,text:'secret'},{text:'OK'}]}}]});
  });
  assert.equal(r.reply,'OK');
  assert.deepEqual(calls,[['https://aihubmix.com/gemini/v1beta/models/gemini-3.5-flash-lite:generateContent',{mimeType:mime_type,data},k]]);
  const rows=(await state.DB.prepare('SELECT * FROM mcp_invocations').bind().all()).results;
  assert.ok(rows.length&&rows.every(row=>row.provider==='AIHubMix'&&row.state==='success'));
  assert.ok(!JSON.stringify(rows).includes(data));
 }
});
test('media never fails over, even on 429, invalid consent, incompatible model or absent paid key',async t=>{
 const {state}=await fixture(t);
 let calls=0;
 const fetcher=async()=>{calls++;return new Response(null,{status:429})};
 const media={mime_type:'application/pdf',data:btoa('%PDF-1.7 test')};
 for(const options of [{consent:false},{model:'nemotron_super_vl'}])assert.equal((await mediaCall(state,media,fetcher,options)).ok,false);
 assert.equal(calls,0);
 await mediaCall(state,media,fetcher);
 await mediaCall(state,{mime_type:'image/png',data:png},fetcher);
 assert.equal(calls,2);
 state.AIHUBMIX_CONFIRMED='false';
 await mediaCall(state,{mime_type:'image/png',data:png},fetcher,{model:'cf_llama4'});
 assert.equal(calls,2);
});
test('auto prefers the other main provider on explicit refusal and never retries 5xx or pinned calls',async t=>{
 const {state}=await fixture(t);
 const ask=async(model,prompt,code)=>{
  const sent=[];
  const req=new Request('https://solar.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'local'},body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'ask_model',arguments:{model,prompt}}})});
  await monitoredMcp(req,state,async(url,init)=>{
   const id=JSON.parse(init.body).model;sent.push(id);
   return code&&sent.length===1?new Response(null,{status:code}):answer(id);
  });
  return sent;
 };
 for(const [task,id] of [['修复代码','sf_kimi_code'],['翻译成中文','sf_qwen'],['数学证明','sf_deepseek_pro'],['销售计划','sf_glm'],['会议纪要','sf_qwen']]){
  assert.deepEqual(await ask('auto',task),[paidSF[id][0]]);
 }
 assert.deepEqual(await ask('auto','修复代码',429),[paidSF.sf_kimi_code[0],tackleModels.amd_qwen4]);
 assert.deepEqual(await ask('auto','销售计划',503),[paidSF.sf_glm[0]]);
 assert.deepEqual(await ask('sf_qwen','修复代码',429),[paidSF.sf_qwen[0]]);
});

import {claudeIds,claude} from './claude.mjs';
test('Claude uses four exact primary IDs and matching secondary IDs, once each on refusal',async t=>{
 const {ask,state}=await fixture(t);verifiedClaude(state);
 for(const id of claudeIds){
  const [,primary,backup]=claude[id],calls=[];
  const reply=await ask(id,async(url,init)=>{
   const model=JSON.parse(init.body).model;
   calls.push([new URL(url).hostname,model]);
   return calls.length===1?new Response(null,{status:429}):answer(model);
  });
  assert.deepEqual(calls,[['api.tacklekey.com',primary],['aihubmix.com',backup]]);
  assert.equal(JSON.parse(reply.result.content[0].text).provider,'AIHubMix');
  assert.equal(routeStatuses(state)[id].fallback.model,backup);
 }
 assert.equal((await state.DB.prepare("SELECT count(*) n FROM mcp_invocations WHERE provider='AIHubMix'").bind().all()).results[0].n,4);
 const rows=(await state.DB.prepare("SELECT tool,provider,model,state,dispatched,http_status,input_tokens,output_tokens,cost_usd,error_code FROM mcp_invocations").bind().all()).results;
 assert.equal(rows.length,8);assert.equal(rows.filter(r=>r.dispatched===1).length,8);
 const snap=await(await monitorSnapshot(new Request("https://solar.invalid/api/monitor?view=summary",{headers:{"x-solar-verified-owner":"local"}}),state)).json();
 assert.equal(snap.stats.calls,8);assert.equal(snap.stats.errors,4);assert.equal(snap.stats.success,4);
 assert.equal(snap.latest.filter(r=>r.tool.startsWith("claude_")).length,8);

 for(const id of claudeIds){
  const [primary,backup]=rows.filter(r=>r.tool===id+"_ask").sort((a,b)=>b.provider.localeCompare(a.provider));
  assert.equal(primary.provider,"TackleKey");assert.equal(primary.model,claude[id][1]);assert.equal(primary.state,"error");assert.equal(primary.http_status,429);assert.equal(primary.error_code,"HTTP_429");
  assert.equal(primary.input_tokens,null);assert.equal(primary.output_tokens,null);assert.equal(primary.cost_usd,null);
  assert.equal(backup.provider,"AIHubMix");assert.equal(backup.model,claude[id][2]);assert.equal(backup.state,"success");assert.equal(backup.http_status,200);assert.equal(backup.input_tokens,4);assert.equal(backup.output_tokens,1);assert.equal(backup.cost_usd,null);
 }

});
test('Claude avoids duplicate charges on ambiguous errors and honors a pinned primary',async t=>{
 const {ask}=await fixture(t);
 for(const [id,code,provider] of [['claude_opus_56',503],['claude_sonnet_56',429,'tacklekey'],['claude_fable_52',403],['claude_haiku_55',200]]){
  let n=0;
  const r=await ask(id,async()=>{n++;return code===200?answer('other'):new Response(null,{status:code})},provider);
  assert.ok(r.result.isError);assert.equal(n,1);
 }
});

import {httpFailure} from './paid-chat.mjs';
test('Claude permission refusal is redacted, unverified routes excluded from auto, verified backup can take over',()=>{
 const id='claude_sonnet_56';
 assert.equal(routeStatuses(env)[id].ready,false);
 const backup={...env,AIHUBMIX_VERIFIED_IDS:[...env.AIHUBMIX_VERIFIED_IDS,id]};
 assert.equal(routeStatuses(backup)[id].provider_id,'aihubmix');
 assert.equal(routeStatuses(backup)[id].ready,true);
 assert.equal(routeStatuses({...backup,TACKLEKEY_VERIFIED_IDS:[id]})[id].provider_id,'tacklekey');
});
test('HTTP 403 only exposes allowlisted diagnostics',async()=>{
 const r=await httpFailure('TackleKey',Response.json({error:{message:'令牌无权访问该模型 private-data'}},{status:403}));
 assert.equal(r.error,'TackleKey HTTP 403（密钥模型权限受限）');
});

import {preferredChoices} from './selection.mjs';
import {siriVoiceCandidates,siriVoicePlan} from './siri-voice.mjs';
import {readSharedPaidBudget,readRouteBudgets} from './route-budgets.mjs';
function verifiedClaude(state){
 state.TACKLEKEY_VERIFIED_IDS=[...state.TACKLEKEY_VERIFIED_IDS,...claudeIds];
 state.AIHUBMIX_VERIFIED_IDS=[...state.AIHUBMIX_VERIFIED_IDS,...claudeIds];
}
test('paid task routing dispatches the exact recommended primary once, without a classification request',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);
 const tasks=[
  ['请介绍一下量子计算','claude_sonnet_56'],['中国国内生活建议','sf_deepseek'],
  ['编写 Python 脚本','sf_kimi_code'],['复杂代码架构设计','claude_opus_56'],
  ['专业分析这个方案','claude_opus_56'],['智能体自主规划','claude_fable_52'],
  ['数学定理证明','sf_deepseek_pro'],['市场分析和销售计划','sf_glm'],
  ['整理会议纪要','sf_qwen'],['翻译成中文','sf_qwen'],
  ['快速回答','claude_haiku_55']
 ];
 for(const [prompt,id] of tasks){
  const seen=[];
  const req=new Request('https://solar.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'local'},body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'ask_model',arguments:{model:'auto',prompt}}})});
  const reply=await (await monitoredMcp(req,state,async(url,init)=>{
   const model=JSON.parse(init.body).model;seen.push([new URL(url).hostname,model]);return answer(model)
  })).json();
  assert.ok(!reply.result.isError,prompt+JSON.stringify(reply));
  assert.deepEqual(seen,[[claude[id]?'api.tacklekey.com':'api.siliconflow.cn',claude[id]?.[1]??paidSF[id][0]]],prompt);
 }
});
test('paid-only auto excludes catalog, owner-disabled, cooling, and exhausted routes and restores translation specialist only after success',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);
 const budget=await readSharedPaidBudget(state),budgets=await readRouteBudgets(state.DB,Date.now(),state);
 const now=Date.now(),good={last_status:'ok',updated_at:now,consecutive_failures:0};
 const status=(health={})=>routeStatuses(state,health,now,budgets,budget);
 const choose=(q,health={},options={})=>preferredChoices(status(health),now,q,state,options);
 assert.equal(choose('翻译成英文')[0].id,'sf_qwen');
 assert.equal(choose('翻译成英文',{sf_hy_flash:good})[0].id,'sf_hy_flash');
 assert.equal(choose('翻译成英文',{sf_hy_flash:{...good,cooldown_until:now+60000}})[0].id,'sf_qwen');
 assert.equal(choose('编程',{sf_kimi_code:{consecutive_failures:1,updated_at:now-1200000}})[0].id,'claude_sonnet_56');
 assert.equal(choose('一般问题',{"claude_sonnet_56@tacklekey":{...good,cooldown_until:now+60000}})[0].id,'sf_deepseek');
 const exhausted=status();exhausted.claude_sonnet_56.budget.exhausted=true;
 assert.equal(preferredChoices(exhausted,now,'一般问题',state)[0].id,'sf_deepseek');
 state.ROUTE_PREFERENCES={claude_sonnet_56:{enabled:false}};
 assert.equal(choose('一般问题')[0].id,'sf_deepseek');
 const available=choose('一般问题');
 assert.ok(!available.some(r=>status()[r.id].catalogOnly));
 assert.ok(available.every(r=>['siliconflow','aihubmix','tacklekey'].includes(r.provider)));
 assert.deepEqual(preferredChoices(Object.fromEntries(Object.entries(status()).map(([id,s])=>[id,{...s,paid:false}])),now,'一般问题',state),[]);
});
test('paid auto Siri uses Haiku for quick speech, task primary with different verified experts for deep questions; custom choice still wins',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);
 const s=routeStatuses(state,{},Date.now(),await readRouteBudgets(state.DB,Date.now(),state),await readSharedPaidBudget(state));
 assert.deepEqual(siriVoiceCandidates(s,undefined,'你好',state,siriVoicePlan('你好')),['claude_haiku_55']);
 const q='全面分析复杂代码架构设计';
 const selected=siriVoiceCandidates(s,undefined,q,state,siriVoicePlan(q));
 assert.equal(selected.length,4);assert.equal(selected.at(-1),'claude_opus_56');
 assert.ok(selected.includes('sf_kimi_code'));
 assert.equal(new Set(selected.map(id=>s[id].model)).size,4);
 assert.ok(selected.every(id=>s[id].paid&&!s[id].catalogOnly));
 const custom={...state,SIRI_UI_PREFERENCE:{mode:'custom',primary:'sf_glm',reviewers:['claude_sonnet_56']}};
 assert.deepEqual(siriVoiceCandidates(s,undefined,'你好',custom,{count:1}),['sf_glm']);
 assert.deepEqual(siriVoiceCandidates(s,undefined,q,custom,{count:4}),['claude_sonnet_56','sf_glm']);
});

test('verified Claude backup can be explicitly pinned and reserves enough output for a normal answer',async t=>{
 const {state,ask}=await fixture(t);
 verifiedClaude(state);
 const calls=[];
 const r=await ask('claude_sonnet_56',async(url,init)=>{
  const body=JSON.parse(init.body);calls.push([new URL(url).hostname,body.model,body.max_tokens]);return answer(body.model);
 },'aihubmix');
 assert.deepEqual(calls,[['aihubmix.com',claude.claude_sonnet_56[2],128000]]);
 assert.equal(JSON.parse(r.result.content[0].text).provider,'AIHubMix');
 const row=(await state.DB.prepare("SELECT provider,model,state FROM mcp_invocations").bind().all()).results[0];
 assert.deepEqual({...row},{provider:'AIHubMix',model:claude.claude_sonnet_56[2],state:'success'});
 state.AIHUBMIX_VERIFIED_IDS=state.AIHUBMIX_VERIFIED_IDS.filter(id=>id!=='claude_haiku_55');
 let dispatched=0;
 assert.ok((await ask('claude_haiku_55',async()=>{dispatched++;throw Error()},'aihubmix')).result.isError);
 assert.equal(dispatched,0);
 await state.DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,0,0,?)").bind('claude_sonnet_56',Date.now()).run();
 assert.ok((await ask('claude_sonnet_56',async()=>{dispatched++;throw Error()},'aihubmix')).result.isError);
 assert.equal(dispatched,0);
});

test('Claude normal output limits are expanded but internal probes remain tiny and truncation never replays',async t=>{
 const {state,ask}=await fixture(t);verifiedClaude(state);
 for(const [id,cap] of claudeIds.map(id=>[id,128000])){
  let n=0;const r=await ask(id,async(url,init)=>{
   n++;const body=JSON.parse(init.body);assert.equal(body.max_tokens,cap);
   return Response.json({model:body.model,choices:[{message:{content:null,reasoning_content:'private'},finish_reason:'length'}]});
  });
  assert.equal(n,1);assert.match(r.result.content[0].text,/OUTPUT_LIMIT/);
 }
 state.INTERNAL_SMOKE_MAX_TOKENS=128;
 const r=await ask('claude_sonnet_56',async(url,init)=>{const body=JSON.parse(init.body);assert.equal(body.max_tokens,128);return answer(body.model)});
 assert.ok(!r.result.isError);
});

test('three-provider automatic failover: task primary, other primary, then AIHubMix, each once',async t=>{
 const {state,ask}=await fixture(t);verifiedClaude(state);
 const sent=[];
 const r=await ask('auto',async(url,init)=>{
  const host=new URL(url).hostname,model=JSON.parse(init.body).model;sent.push([host,model]);
  return sent.length===1?new Response(null,{status:429}):sent.length===2?new Response(null,{status:402}):answer(model);
 });
 assert.deepEqual(sent.map(([host])=>host),['api.tacklekey.com','api.siliconflow.cn','aihubmix.com']);
 assert.equal(JSON.parse(r.result.content[0].text).provider,'AIHubMix');
 const history=(await state.DB.prepare('SELECT provider,state,http_status FROM mcp_invocations ORDER BY started_at').bind().all()).results;
 assert.equal(history.length,3);
 assert.deepEqual(new Set(history.map(row=>row.provider)),new Set(['TackleKey','SiliconFlow','AIHubMix']));
 assert.equal(history.filter(row=>row.state==='success').length,1);
});
test('auto never sends to AIHubMix before available prime providers, including if one is cooling',async t=>{
 const {state,ask}=await fixture(t);verifiedClaude(state);
 // Make all TackleKey primary routes unavailable without changing the
 // configured keys or enabling an unverified backup model.
 for(const id of [...state.TACKLEKEY_VERIFIED_IDS,...claudeIds]){
  await state.DB.prepare("INSERT OR REPLACE INTO route_health(route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at) VALUES(?,1,'rate_limited',429,?,?)").bind(id+"@tacklekey",Date.now()+60000,Date.now()).run();
 }
 const seen=[];
 const r=await ask('auto',async(url,init)=>{seen.push(new URL(url).hostname);return seen.length===1?new Response(null,{status:404}):answer(JSON.parse(init.body).model)});
 assert.deepEqual(seen,['api.siliconflow.cn','aihubmix.com']);
 assert.ok(!r.result.isError);
});
test('auto stops on uncertain billing, and does not use unverified same-model backup',async t=>{
 const {state,ask}=await fixture(t);verifiedClaude(state);
 let n=0;const timeout=await ask('auto',async()=>{n++;throw new DOMException('fake timeout','TimeoutError')});
 assert.equal(n,1);assert.ok(timeout.result.isError);
 state.AIHUBMIX_VERIFIED_IDS=state.AIHUBMIX_VERIFIED_IDS.filter(id=>id!=='claude_opus_56');
 n=0;const missing=await ask('claude_opus_56',async()=>{n++;return new Response(null,{status:429})});
 assert.equal(n,1);assert.ok(missing.result.isError);
});
test('default quick Siri uses the same prime-provider then backup order on definite failures',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);
 const key='a'.repeat(64);
 const req=new Request('https://solar.invalid/api/siri',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
 body:JSON.stringify({mode:'voice',prompt:'你好',depth:'quick'})});
 const seen=[];
 const r=await (await siriApi(req,{...state,SIRI_ACCESS_TOKEN:key,MCP_ACCESS_TOKEN:'b'.repeat(64)},{fetcher:async(url,init)=>{
  seen.push(new URL(url).hostname);return seen.length<=2?new Response(null,{status:429}):answer(JSON.parse(init.body).model)
 }})).json();
 assert.equal(r.ok,true);assert.equal(r.reply,'OK');
 assert.deepEqual(seen,['api.tacklekey.com','api.siliconflow.cn','aihubmix.com']);
});

test('default deep Siri reserves AIHubMix until all automatic primary experts are definitively refused',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);
 const key='a'.repeat(64);
 const req=new Request('https://solar.invalid/api/siri',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
 body:JSON.stringify({mode:'voice',prompt:'全面分析复杂代码架构设计',depth:'deep'})});
 const seen=[];
 const r=await (await siriApi(req,{...state,SIRI_ACCESS_TOKEN:key,MCP_ACCESS_TOKEN:'b'.repeat(64)},{fetcher:async(url,init)=>{
  const host=new URL(url).hostname;seen.push(host);
  return host==='aihubmix.com'?answer(JSON.parse(init.body).model):new Response(null,{status:429});
 }})).json();
 assert.equal(r.ok,true);assert.equal(r.reply,'OK');
 assert.ok(seen.slice(0,-1).includes('api.siliconflow.cn'));
 assert.ok(seen.slice(0,-1).includes('api.tacklekey.com'));
 assert.ok(seen.slice(0,-1).every(host=>host!=='aihubmix.com'));assert.equal(seen.at(-1),'aihubmix.com');
});

test('paid image auto selects only verified Sonnet media routes, prefers TackleKey, never changes an explicit model',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);state.TACKLEKEY_VERIFIED_IDS.push('nemotron_super_vl');
 const media={mime_type:'image/png',data:png},calls=[];
 const fetcher=async(url,init)=>{
  const body=JSON.parse(init.body);calls.push([new URL(url).hostname,body.model]);
  assert.equal(body.messages[0].content[1].image_url.url,'data:image/png;base64,'+png);
  assert.ok(!url.includes(png));return answer(body.model)
 };
 const invoke=async(options={})=>{calls.length=0;return mediaCall(state,media,fetcher,options)};
 assert.equal((await invoke({model:'claude_sonnet_56'})).ok,false);assert.deepEqual(calls,[]);
 assert.equal((await invoke({model:'auto'})).ok,true);assert.deepEqual(calls,[['api.tacklekey.com',tackleModels.nemotron_super_vl]]);
 state.TACKLEKEY_SONNET_VISION_VERIFIED='true';state.AIHUBMIX_SONNET_VISION_VERIFIED='true';
 const primary=await invoke();assert.equal(primary.provider,'TackleKey');assert.deepEqual(calls,[['api.tacklekey.com',tackleModels.claude_sonnet_56]]);
 assert.equal((await invoke({model:'cf_llama4'})).ok,true);assert.deepEqual(calls,[['aihubmix.com',hubModels.cf_llama4]]);
 state.TACKLEKEY_CONFIRMED='false';
 const backup=await invoke({model:'auto'});assert.equal(backup.provider,'AIHubMix');assert.deepEqual(calls,[['aihubmix.com',hubModels.claude_sonnet_56]]);
 const rows=(await state.DB.prepare('SELECT * FROM mcp_invocations').bind().all()).results;
 assert.ok(rows.some(r=>r.provider==='AIHubMix'&&r.model===hubModels.claude_sonnet_56));assert.ok(!JSON.stringify(rows).includes(png));
});
test('auto image skips disabled, cooling, failed or unverified routes and never replays an image after refusal',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);state.TACKLEKEY_VERIFIED_IDS.push('nemotron_super_vl');
 state.TACKLEKEY_SONNET_VISION_VERIFIED='true';state.AIHUBMIX_SONNET_VISION_VERIFIED='true';
 const media={mime_type:'image/png',data:png},calls=[];
 const response=await mediaCall(state,media,async(url,init)=>{calls.push(JSON.parse(init.body).model);return new Response(null,{status:429})},{model:'auto'});
 assert.equal(response.ok,false);assert.deepEqual(calls,[tackleModels.claude_sonnet_56]);
 const next=await mediaCall(state,media,async(url,init)=>{const model=JSON.parse(init.body).model;calls.push(model);return answer(model)},{model:'auto'});
 assert.equal(next.ok,true);assert.deepEqual(calls,[tackleModels.claude_sonnet_56,tackleModels.nemotron_super_vl]);
 state.TACKLEKEY_CONFIRMED='false';state.AIHUBMIX_CONFIRMED='false';
 const n=calls.length;assert.equal((await mediaCall(state,media,async()=>{calls.push('unexpected');throw Error()},{model:'auto'})).ok,false);assert.equal(calls.length,n);
});

test("explicit documented SiliconFlow image routes are not auto-selected and send one consented inline request",async t=>{
 const {state}=await fixture(t);
 const image={mime_type:"image/png",data:png};
 const req=(name,args)=>new Request("https://solar.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"local"},body:JSON.stringify({id:1,jsonrpc:"2.0",method:"tools/call",params:{name,arguments:args}})});
 const read=await(await monitoredMcp(req("models_status",{include_disabled:true}),state,()=>{throw Error("no provider call for status")})).json();
 const models=JSON.parse(read.result.content[0].text);
 assert.deepEqual(models.sf_kimi_code.documentedMediaTypes,["image"]);
 assert.equal(models.sf_kimi_code.documentedMediaLiveVerified,false);
 assert.equal(models.sf_kimi_code.siriMediaTypes,undefined);
 let calls=0;
 const fetcher=async(url,init)=>{
  calls++;assert.equal(url,"https://api.siliconflow.cn/v1/chat/completions");const p=JSON.parse(init.body);
  assert.equal(p.model,paidSF.sf_kimi_code[0]);assert.equal(p.messages[0].content[1].image_url.url,"data:image/png;base64,"+png);
  assert.ok(p.max_tokens>1024);assert.equal(p.enable_thinking,true);return answer(p.model);
 };
 const base={model:"sf_kimi_code",provider:"siliconflow",prompt:"describe",media:image};
 let result=await(await monitoredMcp(req("ask_model",base),state,fetcher)).json();
 assert.equal(result.error.code,-32602);assert.equal(calls,0);
 result=await(await monitoredMcp(req("ask_model",{...base,allow_media:true}),state,fetcher)).json();
 assert.equal(JSON.parse(result.result.content[0].text).answer,"OK");assert.equal(calls,1);
 result=await(await monitoredMcp(req("ask_model",{...base,model:"sf_kimi_code",allow_media:true,media:{mime_type:"application/pdf",data:btoa("%PDF-1.7 synthetic")}}),state,fetcher)).json();
 assert.ok(result.error||result.result.isError);assert.equal(calls,1);
 const siri=await mediaCall(state,image,fetcher,{model:"sf_kimi_code"});assert.equal(siri.reply,"OK");assert.equal(calls,2);
 const raw=JSON.stringify((await state.DB.prepare("SELECT * FROM mcp_invocations").bind().all()).results);
 assert.ok(!raw.includes(png));
});

test('XT voice hint prefers inexpensive healthy conversational models, never erases context or fixed routes',async t=>{
 const {state}=await fixture(t);
 const {siriApi}=await import('./siri-api.mjs');
 const {xtQuickConversation,taskOrder}=await import('./selection.mjs');
 for(const q of ['你好！','讲个笑话','good morning','我今天心情不好'])assert.equal(xtQuickConversation(q),true,q);
 for(const q of ['你好，帮我分析复杂代码','继续','为什么','此前同一会话（仅供参考）：\n用户：复杂代码架构\n助手：回答\n当前问题：\n你好','翻译成中文','数学证明','你好，请分析股票风险']) {
  assert.equal(xtQuickConversation(q),false,q);
  assert.deepEqual(taskOrder(q,{xtVoice:true}),taskOrder(q),q);
 }
 assert.equal(taskOrder('你好',{xtVoice:true})[0],'sf_hy_flash');
 assert.equal(taskOrder('你好')[0],'claude_sonnet_56');
 const config={...state,MCP_ACCESS_TOKEN:'owner-fixture-token-'+ 'o'.repeat(48),SOLAR_DIALOGUE_TOKEN:'b'.repeat(64)};
 const headers={'content-type':'application/json','authorization':'Bearer '+config.SOLAR_DIALOGUE_TOKEN,'x-solar-dialogue-protocol':'2','x-xt-client-hint':'voice'};
 const req=(body,h=headers)=>new Request('https://solar.invalid/api/dialogue',{method:'POST',headers:h,body:JSON.stringify(body)});
 const load=async()=>{throw Error('must not load provider or DB on light capability probe')};
 const fetcher=async()=>{throw Error('unexpected model call')};
 const status=await siriApi(req({mode:'status'}),config,{load,fetcher,dialogue:true});
 assert.equal(status.status,200);
 assert.match(status.headers.get('Server-Timing'),/admission;dur=.*total;dur=/);
 const cap=await status.json();
 assert.equal(cap.voice_capabilities,true);
 assert.equal(cap.capabilities.active_protocol,2);
 assert.equal(cap.app_update,undefined);
 assert.equal(cap.dialogue,undefined);
 assert.equal((await siriApi(req({mode:'status'},{...headers,authorization:'Bearer '+'x'.repeat(64)}),config,{load,fetcher,dialogue:true})).status,401);
 assert.equal((await siriApi(req({mode:'status',prompt:'not valid'}),config,{load,fetcher,dialogue:true})).status,400);
 const sent=[];
 const mock=async(url,init)=>{
   const body=JSON.parse(init.body);sent.push(body.model);
   return answer(body.model);
 };
 const ask=await siriApi(req({mode:'ask',model:'auto',prompt:'你好'}),config,{dialogue:true,fetcher:mock});
 assert.equal(ask.status,200);assert.equal((await ask.json()).voice_capabilities,true);
 assert.deepEqual(sent,[paidSF.sf_hy_flash[0]]);
 const {updateDialoguePreference}=await import('./dialogue-preferences.mjs');
 assert.equal((await updateDialoguePreference(config,{mode:'fixed',model:'sf_glm_flash',fallback:false})).ok,true);
 sent.length=0;
 assert.equal((await siriApi(req({mode:'ask',model:'auto',prompt:'你好'}),config,{dialogue:true,fetcher:mock})).status,200);
 assert.deepEqual(sent,[paidSF.sf_glm_flash[0]]);
});

test('native XT Siri split settings are opt-in per section; preserve APP chat, no status inference and fail closed',async t=>{
 const {state}=await fixture(t);
 const {updateSiriPreference}=await import('./siri-preferences.mjs');
 const {updateDialoguePreference}=await import('./dialogue-preferences.mjs');
 const config={...state,MCP_ACCESS_TOKEN:'owner-fixture-token-'+'o'.repeat(48),SOLAR_DIALOGUE_TOKEN:'b'.repeat(64),SIRI_ACCESS_TOKEN:'c'.repeat(64),SIRI_VOICE_ASSISTANT:'true'};
 assert.equal((await updateDialoguePreference(config,{mode:'fixed',model:'sf_glm_flash',fallback:false})).ok,true);
 const h={'content-type':'application/json','authorization':'Bearer '+config.SOLAR_DIALOGUE_TOKEN,'x-solar-dialogue-protocol':'2'};
 const native=(body,voice=true)=>new Request('https://solar.invalid/api/dialogue',{method:'POST',headers:{...h,...(voice?{'x-xt-client-hint':'voice'}:{})},body:JSON.stringify(body)});
 const sent=[],fetcher=async(_url,init)=>{const model=JSON.parse(init.body).model;sent.push(model);const res=await answer(model).json();res.choices[0].message.content='完整长回答'.repeat(900);return Response.json(res)};
 const invoke=async(prompt,voice=true)=>await (await siriApi(native({mode:'ask',model:'auto',prompt},voice),config,{fetcher,dialogue:true})).json();
 assert.equal((await updateSiriPreference(config,{section:'quick',mode:'custom',primary:'sf_qwen',reviewers:[]})).ok,true);
 const cap=await (await siriApi(native({mode:'status'}),config,{fetcher,dialogue:true,load:async()=>{throw Error('must not load settings')}})).json();
 assert.equal(cap.voice_capabilities,true);assert.equal(sent.length,0);
 const quickly=await invoke('你好');assert.equal(quickly.ok,true);assert.equal(quickly.reply.length>3600,true);assert.equal(quickly.voice_capabilities,true);assert.deepEqual(sent,[paidSF.sf_qwen[0]]);sent.length=0;
 await invoke('分析复杂架构设计');assert.deepEqual(sent,[paidSF.sf_glm_flash[0]]);sent.length=0;
 await invoke('你好',false);assert.deepEqual(sent,[paidSF.sf_glm_flash[0]]);sent.length=0;
 assert.equal((await updateSiriPreference(config,{section:'complex',mode:'custom',primary:'sf_glm',reviewers:['sf_kimi_code','sf_deepseek']})).ok,true);
 const result=await invoke('分析复杂架构设计');assert.equal(result.ok,true);assert.equal(result.voice_capabilities,true);assert.equal(result.reply.length>3600,true);
 assert.equal(sent.at(-1),paidSF.sf_glm[0]);assert.deepEqual(new Set(sent.slice(0,-1)),new Set([paidSF.sf_kimi_code[0],paidSF.sf_deepseek[0]]));sent.length=0;
 const legacy=await (await siriApi(new Request('https://solar.invalid/api/siri',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+config.SIRI_ACCESS_TOKEN},body:JSON.stringify({mode:'voice',prompt:'你好'})}),config,{fetcher})).json();
 assert.equal(legacy.ok,true);assert.deepEqual(sent,[paidSF.sf_qwen[0]]);sent.length=0;
 // Quick custom disabled -> no unrelated paid fallback and no inference.
 await state.DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,0,0,?)").bind('sf_qwen',Date.now()).run();
 assert.equal((await invoke('你好')).ok,false);assert.equal(sent.length,0);
});

test('expired failed automatic route may recover only on a new authorized request, behind eligible healthy routes',async t=>{
 const {state}=await fixture(t);verifiedClaude(state);
 const now=Date.now(),budget=await readSharedPaidBudget(state),old={last_status:'rate_limited',consecutive_failures:1,updated_at:now-900000,cooldown_until:now-1};
 const base=routeStatuses(state,{sf_kimi_code:old},now,{},budget);
 const choices=preferredChoices(base,now,'编程',state);
 assert.ok(choices.some(r=>r.id==='sf_kimi_code'));assert.notEqual(choices[0].id,'sf_kimi_code');
 const single=Object.fromEntries(Object.entries(base).map(([id,x])=>[id,id==='sf_kimi_code'?x:{...x,ready:false,ownerEnabled:false}]));
 assert.deepEqual(preferredChoices(single,now,'编程',state).map(r=>r.id),['sf_kimi_code']);
 const active={...single,sf_kimi_code:{...single.sf_kimi_code,health:{...old,cooldown_until:now+10000}}};
 assert.deepEqual(preferredChoices(active,now,'编程',state),[]);
});
test('auto chain skips a SiliconFlow cooldown arriving after selection only when no request has been dispatched',async t=>{
 const {state,ask}=await fixture(t);verifiedClaude(state);const seen=[];
 const result=await ask('auto',async(url,init)=>{
  const hostname=new URL(url).hostname;seen.push(hostname);
  if(hostname==='api.tacklekey.com'){
   // Other request placed the selected direct route in cooldown after planning.
   await state.DB.prepare("INSERT OR REPLACE INTO route_health(route_id,consecutive_failures,last_status,last_error_code,cooldown_until,updated_at) VALUES(?,1,'rate_limited',429,?,?)").bind('sf_deepseek',Date.now()+60000,Date.now()).run();
   return new Response(null,{status:429});
  }
  return answer(JSON.parse(init.body).model);
 });
 assert.deepEqual(seen,['api.tacklekey.com','aihubmix.com']);assert.equal(JSON.parse(result.result.content[0].text).provider,'AIHubMix');
 const rows=(await state.DB.prepare("SELECT provider,dispatched,state FROM mcp_invocations").bind().all()).results;
 assert.ok(rows.some(x=>x.provider==='SiliconFlow'&&x.dispatched===0&&x.state==='blocked'));
});
test('HTTP 403 reason is safely retained, does not trigger supplier fallback; no-final and uncertain network remain distinct',async t=>{
 const {state,ask}=await fixture(t);verifiedClaude(state);let n=0;
 const denied=await ask('claude_sonnet_56',async()=>{n++;return Response.json({error:{code:'insufficient_user_quota',message:'Synthetic sensitive fixture not for logs'}},{status:403})});
 assert.equal(n,1);assert.ok(denied.result.isError);assert.doesNotMatch(JSON.stringify(denied),/Synthetic sensitive/);
 const failed=(await state.DB.prepare('SELECT state,http_status,error_code FROM mcp_invocations').bind().all()).results;
 assert.deepEqual(failed.map(x=>({...x})),[{state:'error',http_status:403,error_code:'PROVIDER_QUOTA_REFUSAL'}]);
 const timeout=await ask('sf_glm',async()=>{n++;throw new DOMException('synthetic timeout','TimeoutError')},'siliconflow');
 assert.ok(timeout.result.isError);assert.equal(n,2);
 const req=new Request('https://solar.invalid/api/monitor',{headers:{'x-solar-verified-owner':'local'}});const snap=await(await monitorSnapshot(req,state)).json();
 assert.ok(snap.events.some(e=>e.tool==='sf_glm_ask'&&e.billing_uncertain===true&&e.error_code==='CHAT_TIMEOUT'));
 assert.ok(snap.events.some(e=>e.http_status===403&&e.error_code==='PROVIDER_QUOTA_REFUSAL'));
});
