import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createDB} from './sqlite.mjs';
import {asyncTool,runModelJob,clearExpiredJobs,asyncEnabled} from './async-jobs.mjs';
import {makeServer} from '../server.mjs';
const key='b'.repeat(64),token='t'.repeat(64),owner='fixture-owner';
const args={request_id:'random-request-id-12345',model:'gemini',prompt:'private fixture prompt',accept_ephemeral_storage:true};
const make=t=>{const {DB,close}=createDB(':memory:');t.after(close);return {DB,SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:key,SOLAR_ASYNC_SCHEDULER:{schedule:async()=>{}}}};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const poll=async(fn,predicate)=>{for(let i=0;i<80;i++){const v=await fn();if(predicate(v))return v;await delay(20)}throw Error('state did not settle')};
test('owner-bound consent, concurrent claim exactly once, ciphertext-only and expiry',async t=>{
 const env=make(t);assert.equal(asyncEnabled({...env,SOLAR_ASYNC_JOBS:'false'}),false);assert.equal(asyncEnabled({...env,MCP_SETTINGS_ENCRYPTION_KEY:key}),false);
 assert.ok((await asyncTool(env,owner,'submit_model_job',{...args,accept_ephemeral_storage:false})).error);
 const [a,b]=await Promise.all([asyncTool(env,owner,'submit_model_job',args),asyncTool(env,owner,'submit_model_job',args)]);assert.equal(a.job_id,b.job_id);assert.ok(a.accepted&&b.accepted);assert.ok((await asyncTool(env,owner,'submit_model_job',{...args,prompt:'different'})).error);
 const id=a.job_id;assert.ok((await asyncTool(env,'other-owner','model_job_status',{job_id:id})).error);assert.ok(!JSON.stringify((await env.DB.prepare('SELECT * FROM solar_async_payloads').bind().all()).results).includes(args.prompt));
 let calls=0;const invoke=async value=>{assert.equal(value.prompt,args.prompt);calls++;await delay(20);return {content:[{type:'text',text:'private fixture answer'}]}};await Promise.all([runModelJob(env,id,owner,invoke),runModelJob(env,id,owner,invoke)]);assert.equal(calls,1);
 const s=await asyncTool(env,owner,'model_job_status',{job_id:id});assert.equal(s.state,'completed');assert.ok(!JSON.stringify(s).includes('private fixture answer'));assert.equal((await asyncTool(env,owner,'model_job_result',{job_id:id})).result.content[0].text,'private fixture answer');const stored=(await env.DB.prepare('SELECT * FROM solar_async_payloads').bind().all()).results;assert.ok(!JSON.stringify(stored).includes('private fixture answer'));assert.ok(stored.every(r=>r.kind==='result'));
 await clearExpiredJobs(env,s.expires_at+1);assert.equal((await env.DB.prepare('SELECT * FROM solar_async_payloads').bind().all()).results.length,0);assert.equal((await asyncTool(env,owner,'model_job_result',{job_id:id})).state,'expired');await runModelJob(env,id,owner,invoke);assert.equal(calls,1);
});
test('cancel queued suppresses inference; running cancellation cannot promise no charge; unknown never replayed',async t=>{
 const env=make(t),a=await asyncTool(env,owner,'submit_model_job',args);assert.equal((await asyncTool(env,owner,'cancel_model_job',{job_id:a.job_id})).state,'cancelled');let calls=0;await runModelJob(env,a.job_id,owner,()=>{calls++});assert.equal(calls,0);
 const b=await asyncTool(env,owner,'submit_model_job',{...args,request_id:'different-job-12345'});let resolve;const gate=new Promise(r=>resolve=r);const work=runModelJob(env,b.job_id,owner,async()=>{calls++;await gate;throw Error('synthetic network failure')});await poll(()=>asyncTool(env,owner,'model_job_status',{job_id:b.job_id}),v=>v.state==='running');const c=await asyncTool(env,owner,'cancel_model_job',{job_id:b.job_id});assert.equal(c.state,'running');assert.equal(c.cancel_requested,true);assert.equal(c.charge_unknown,true);resolve();await work;assert.equal((await asyncTool(env,owner,'model_job_status',{job_id:b.job_id})).state,'unknown');await runModelJob(env,b.job_id,owner,()=>{calls++});assert.equal(calls,1);
});
test('Node HTTP MCP authenticated background job waits independently and is idempotent',async t=>{
 let calls=0,resolve;const gate=new Promise(r=>resolve=r),server=makeServer({MCP_ACCESS_TOKEN:token,DB_PATH:':memory:',SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:key,GEMINI_API_KEY:'mock-fake-gemini-key',GEMINI_FREE_TIER_CONFIRMED:'true'},{fetcher:async()=>{calls++;await gate;return Response.json({candidates:[{content:{parts:[{text:'fixture detached reply'}]}}]})}});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{resolve();server.closeAllConnections();server.close()});const base='http://127.0.0.1:'+server.address().port+'/mcp',headers={authorization:'Bearer '+token,'content-type':'application/json'},rpc=async(method,params={},h=headers)=>fetch(base,{method:'POST',headers:h,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),tool=async(name,arguments_)=>JSON.parse((await(await rpc('tools/call',{name,arguments:arguments_})).json()).result.content[0].text);assert.equal((await rpc('tools/list',{}, {'content-type':'application/json','x-solar-verified-owner':'local-owner'})).status,401);assert.equal((await(await rpc('tools/list')).json()).result.tools.length,9);const job=await tool('submit_model_job',args);assert.ok(job.accepted);await poll(()=>tool('model_job_status',{job_id:job.job_id}),x=>x.state==='running');await poll(async()=>calls,x=>x===1);assert.equal((await tool('submit_model_job',args)).job_id,job.job_id);assert.equal(calls,1);resolve();await poll(()=>tool('model_job_status',{job_id:job.job_id}),x=>x.state==='completed');assert.match(JSON.stringify((await tool('model_job_result',{job_id:job.job_id})).result),/fixture detached reply/);assert.equal(calls,1);
});

import {schema,paidSF} from './siliconflow.mjs';
import {tackleModels} from './tacklekey.mjs';
import {hubModels} from './aihubmix.mjs';
test('background workflow real Node MCP: zero plan inference, exact paid authorization, one idempotent run, atomic cancel before synthesis',async t=>{
 const {DB,close}=createDB(':memory:');await DB.prepare(schema).bind().run();const apiKey='sk-synthetic-testing-only',seen=[];let gate=null;
 const config={MCP_ACCESS_TOKEN:token,SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:key,SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',SILICONFLOW_API_KEY:apiKey,SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_FREE_CONFIRMED:'true',TACKLEKEY_API_KEY:apiKey,TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:['amd_qwen4'],AIHUBMIX_API_KEY:apiKey,AIHUBMIX_CONFIRMED:'true',AIHUBMIX_VERIFIED_IDS:['gemini']};
 const server=makeServer(config,{DB,fetcher:async(url,init)=>{const {model}=JSON.parse(init.body),host=new URL(url).hostname;seen.push([host,model]);if(gate&&host!=='aihubmix.com')await gate.promise;return Response.json({model,choices:[{index:0,message:{content:'synthetic evidence '+host},finish_reason:'stop'}],usage:{prompt_tokens:4,completion_tokens:1,total_tokens:5}})}});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{gate?.resolve();server.closeAllConnections();await new Promise(r=>server.close(r));close()});
 const base='http://127.0.0.1:'+server.address().port+'/mcp',headers={authorization:'Bearer '+token,'content-type':'application/json'},tool=async(name,args)=>{const r=await(await fetch(base,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})).json();return r.error??JSON.parse(r.result.content[0].text)};
 const prompt='non-secret public synthetic workflow prompt',p=await tool('model_workflow',{mode:'plan',prompt,targets:[{route_id:'sf_deepseek',provider_id:'siliconflow'},{route_id:'amd_qwen4',provider_id:'tacklekey'}],synthesizer:{route_id:'gemini',provider_id:'aihubmix'}});assert.ok(p.ok);assert.equal(seen.length,0);assert.equal(p.requires_paid,true);
 const params={request_id:'workflow-fixture-12345',prompt,steps:p.steps,authorize:true,allow_paid:true,allow_share:true,accept_ephemeral_storage:true};assert.ok((await tool('submit_workflow_job',{...params,allow_share:false})).error);assert.equal(seen.length,0);
 const unpaid=await tool('submit_workflow_job',{...params,request_id:'unpaid-workflow-12345',allow_paid:false});const u=await poll(()=>tool('model_job_status',{job_id:unpaid.job_id}),v=>v.terminal);assert.equal(u.state,'failed');assert.equal(u.admitted_steps,0);assert.equal(seen.length,0);
 const [a,b]=await Promise.all([tool('submit_workflow_job',params),tool('submit_workflow_job',params)]);assert.ok(a.accepted&&b.accepted);assert.equal(a.job_id,b.job_id);const s=await poll(()=>tool('model_job_status',{job_id:a.job_id}),v=>v.terminal);assert.equal(s.state,'completed');assert.equal(s.kind,'workflow');assert.equal(s.total_steps,3);assert.equal(s.admitted_steps,3);assert.equal(s.settled_steps,3);const r=await tool('model_job_result',{job_id:a.job_id});assert.equal(JSON.parse(r.result.content[0].text).answer,'synthetic evidence aihubmix.com');assert.deepEqual(seen.sort(),[['api.siliconflow.cn',paidSF.sf_deepseek[0]],['api.tacklekey.com',tackleModels.amd_qwen4],['aihubmix.com',hubModels.gemini]].sort());assert.ok((await tool('submit_model_job',{request_id:params.request_id,model:'gemini',prompt,accept_ephemeral_storage:true})).error);assert.equal(seen.length,3);assert.ok(!JSON.stringify((await DB.prepare('SELECT * FROM solar_async_payloads').bind().all()).results).includes(prompt));
 let release;gate={promise:new Promise(r=>release=r),resolve:release};seen.length=0;const c=await tool('submit_workflow_job',{...params,request_id:'cancel-workflow-12345'});assert.ok(c.accepted);await poll(()=>tool('model_job_status',{job_id:c.job_id}),v=>v.admitted_steps===2);await poll(async()=>seen.length,n=>n===2);const running=await tool('cancel_model_job',{job_id:c.job_id});assert.equal(running.cancel_requested,true);assert.equal(running.charge_unknown,true);gate.resolve();const done=await poll(()=>tool('model_job_status',{job_id:c.job_id}),v=>v.terminal);assert.equal(done.state,'partial');assert.equal(done.settled_steps,2);assert.equal(done.admitted_steps,2);assert.equal(seen.length,2);const cancelled=JSON.parse((await tool('model_job_result',{job_id:c.job_id})).result.content[0].text);assert.equal(cancelled.status,'partial');assert.equal(cancelled.results.at(-1).status,'not_dispatched');assert.equal(cancelled.answer,undefined);
});

test('lost submission response can be recovered by original request_id without a new dispatch or schedule',async t=>{
 const env=make(t);let scheduled=0;env.SOLAR_ASYNC_SCHEDULER.schedule=async()=>{scheduled++};
 const unknown=await asyncTool(env,owner,'model_job_status',{request_id:args.request_id});assert.ok(unknown.error);assert.equal(scheduled,0);
 const job=await asyncTool(env,owner,'submit_model_job',args);assert.equal(scheduled,1);
 const status=await asyncTool(env,owner,'model_job_status',{request_id:args.request_id});assert.equal(status.job_id,job.job_id);assert.equal(status.state,'queued');assert.equal(scheduled,1);
 for(const input of [{job_id:job.job_id,request_id:args.request_id},{request_id:'short'},{}])assert.ok((await asyncTool(env,owner,'model_job_result',input)).error);
 assert.ok((await asyncTool(env,'other-owner','model_job_status',{request_id:args.request_id})).error);assert.ok((await asyncTool(env,owner,'cancel_model_job',{request_id:args.request_id})).error);
 let calls=0;await runModelJob(env,job.job_id,owner,async()=>{calls++;return {content:[{type:'text',text:'synthetic recovered result'}]}});
 const result=await asyncTool(env,owner,'model_job_result',{request_id:args.request_id});assert.equal(result.result.content[0].text,'synthetic recovered result');assert.equal(calls,1);assert.equal(scheduled,1);
});

import {invokeBackgroundModel} from './async-runner.mjs';
import {routes,routeStatuses} from './config-schema.mjs';
import {isDuplicate} from './selection.mjs';

test('shared background lifecycle: all declared route IDs recover via same request ID, no replay after disconnect or partial failure',async t=>{
 const env=make(t);
 // Public route catalog plus synthetic results: no call reaches any real provider.
 const ids=Object.keys(routes);
 assert.ok(ids.length>=43);
 let calls=0;
 for(const [i,model] of ids.entries()){
  const input={...args,model,request_id:'route-recovery-fixture-'+i+'-1234'};
  const job=await asyncTool(env,owner,'submit_model_job',input);
  const found=await asyncTool(env,owner,'model_job_status',{request_id:input.request_id});
  assert.equal(found.job_id,job.job_id,model);
  const invoke=async()=>{calls++;return {isError:true,content:[{type:'text',text:'synthetic lost provider reply'}]}};
  await Promise.all([runModelJob(env,job.job_id,owner,invoke),runModelJob(env,job.job_id,owner,invoke)]);
  const outcome=await asyncTool(env,owner,'model_job_status',{request_id:input.request_id});
  assert.equal(outcome.state,'unknown',model);assert.equal(outcome.charge_unknown,true,model);
  assert.equal(outcome.admitted_steps,1,model);assert.equal(outcome.settled_steps,1,model);
  assert.equal((await asyncTool(env,owner,'submit_model_job',input)).job_id,job.job_id,model);
  await runModelJob(env,job.job_id,owner,invoke);
  assert.equal(calls,i+1,model);
 }
});

test('actual background MCP path classifies transport uncertainty, definitive refusal and partial completion',async t=>{
 const cases=[
  ['network',async()=>{throw Error('synthetic connection lost')},'unknown'],
  ['timeout',async()=>{throw new DOMException('synthetic timeout','TimeoutError')},'unknown'],
  ['503',async()=>new Response('{}',{status:503}),'unknown'],
  ['408',async()=>new Response('{}',{status:408}),'unknown'],
  ['401',async()=>new Response('{}',{status:401}),'failed'],
  ['429',async()=>new Response('{}',{status:429}),'failed'],
  ['partial',async()=>Response.json({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'incomplete fixture'}]}}]}),'partial'],
  ['success',async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'complete fixture'}]}}]}),'completed']
 ];
 for(const [label,reply,expected] of cases){
  const env={...make(t),GEMINI_API_KEY:'mock-fake-gemini-key',GEMINI_FREE_TIER_CONFIRMED:'true'};
  let calls=0;
  const jobArgs={...args,request_id:'transport-outcome-fixture-'+label+'-12345'};
  const job=await asyncTool(env,owner,'submit_model_job',jobArgs);
  const invoke=(...params)=>invokeBackgroundModel(env,...params,async()=>{calls++;return reply()});
  await runModelJob(env,job.job_id,owner,invoke);
  const status=await asyncTool(env,owner,'model_job_status',{request_id:jobArgs.request_id});
  assert.equal(status.state,expected,label);
  if(expected==='unknown')assert.equal(status.charge_unknown,true,label);
  assert.equal(status.admitted_steps,1,label);assert.equal(status.settled_steps,1,label);
  await runModelJob(env,job.job_id,owner,invoke);
  assert.equal(calls,1,label);
  const result=await asyncTool(env,owner,'model_job_result',{request_id:jobArgs.request_id});
  assert.ok(result.result,label);
 }
});

test('43 route mapping fixture: actual MCP paid provider paths use pinned provider, recover same job, dispatch exactly once',async t=>{
 // Derive only from the public route catalog; no owner-specific production
 // configuration or credential is included in this fixture.
 const env={...make(t),SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',SILICONFLOW_API_KEY:'sk-synthetic-testing-only',SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_FREE_CONFIRMED:'true',TACKLEKEY_API_KEY:'sk-synthetic-testing-only',TACKLEKEY_CONFIRMED:'true',TACKLEKEY_CLAUDE_STREAM:'false',TACKLEKEY_VERIFIED_IDS:Object.keys(tackleModels),AIHUBMIX_API_KEY:'sk-synthetic-testing-only',AIHUBMIX_CONFIRMED:'true',AIHUBMIX_VERIFIED_IDS:Object.keys(hubModels)};
 const enabled=Object.entries(routeStatuses(env)).filter(([id,r])=>r.ready&&r.ownerEnabled&&r.paid&&!isDuplicate(id,env));
 assert.ok(enabled.length>=43);
 const active=enabled.map(([id,r])=>({id,provider:r.provider_id,model:r.model}));
 // Exercise the verified alternative provider mappings as well, not just the
 // preferred fixture. Duplicate aliases are not sent twice.
 for(const [id,r] of enabled)for(const choice of [r.primary,r.fallback].filter(Boolean)){
  if(choice.ready&&choice.verified!==false&&!active.some(a=>a.id===id&&a.provider===choice.provider_id))active.push({id,provider:choice.provider_id,model:choice.model})
 }
 const hosts={tacklekey:'api.tacklekey.com',aihubmix:'aihubmix.com',siliconflow:'api.siliconflow.cn'};
 for(const [i,r] of active.entries()){
  const observed=[];
  const jobArgs={...args,model:r.id,provider:r.provider,request_id:'provider-route-fixture-'+i+'-12345'};
  const job=await asyncTool(env,owner,'submit_model_job',jobArgs);
  assert.ok(job.accepted,r.id);
  const fake=async(url,init)=>{
   const u=new URL(url);
   // All traffic is intercepted, including provider metadata; do not send anything externally.
   if((init?.method??'GET')!=='POST')return Response.json({});
   const body=JSON.parse(init.body);observed.push([u.hostname,body.model]);
   return Response.json({model:body.model,choices:[{index:0,message:{content:'synthetic pinned reply'},finish_reason:'stop'}],usage:{prompt_tokens:4,completion_tokens:1,total_tokens:5}});
  };
  await runModelJob(env,job.job_id,owner,(...ps)=>invokeBackgroundModel(env,...ps,fake));
  const result=await asyncTool(env,owner,'model_job_result',{request_id:jobArgs.request_id});
  assert.equal(result.state,'completed',r.id+' '+JSON.stringify(result));
  assert.deepEqual(observed,[[hosts[r.provider],r.model]],r.id);
  assert.match(JSON.stringify(result.result),/synthetic pinned reply/,r.id);
  await runModelJob(env,job.job_id,owner,(...ps)=>invokeBackgroundModel(env,...ps,fake));
  assert.equal(observed.length,1,r.id);
 }
});
