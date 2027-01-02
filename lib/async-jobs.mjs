// Opt-in background jobs: encrypted short-lived content, metadata-only monitor.
import {maxPromptChars,maxTextBody,maxMcpBody} from './request-limits.mjs';
import {imageGenerationTool,imageGenerationEnabled,validateImageGeneration,asyncImageExpiry} from './image-generation.mjs';
import {workflowTool,validWorkflowArguments} from './model-workflow.mjs';
export const INTERNAL_ASYNC_CONTROL=Symbol('solar-async-job-control');
const enc=new TextEncoder(),DAY=86400000,HOUR=3600000,CHUNK=512*1024;
const terminal=new Set(['completed','partial','failed','cancelled','unknown','expired']);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const b64=b=>{let s='';for(let i=0;i<b.length;i+=4096)s+=String.fromCharCode(...b.subarray(i,i+4096));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const validId=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const validRequestId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(v);
const safeFields=(o,allowed)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.includes(k));
const changes=r=>Number(r?.meta?.changes??r?.changes??0);
const sql=(db,q,...args)=>db.prepare(q).bind(...args);
const one=async(db,q,...args)=>(await sql(db,q,...args).all()).results?.[0];
const jobRow=(db,id)=>one(db,'SELECT * FROM solar_async_jobs WHERE id=?',id);
const keys=env=>typeof env.SOLAR_ASYNC_ENCRYPTION_KEY==='string'&&/^[a-f0-9]{64}$/i.test(env.SOLAR_ASYNC_ENCRYPTION_KEY)&&env.SOLAR_ASYNC_ENCRYPTION_KEY.toLowerCase()!==String(env.MCP_SETTINGS_ENCRYPTION_KEY??'').toLowerCase()&&env.SOLAR_ASYNC_ENCRYPTION_KEY.toLowerCase()!==String(env.MCP_ACCESS_TOKEN??'').toLowerCase();
export const asyncEnabled=env=>env.SOLAR_ASYNC_JOBS==='true'&&keys(env)&&!!env.DB&&typeof env.SOLAR_ASYNC_SCHEDULER?.schedule==='function';
async function key(env,algorithm,uses){return crypto.subtle.importKey('raw',Uint8Array.from(env.SOLAR_ASYNC_ENCRYPTION_KEY.match(/../g),x=>parseInt(x,16)),algorithm,false,uses)}
async function digest(env,value){return hex(await crypto.subtle.sign('HMAC',await key(env,{name:'HMAC',hash:'SHA-256'},['sign']),enc.encode(value)))}
async function ownerHash(env,owner){return digest(env,'owner-v1:'+owner+':'+(env.MCP_ACCESS_TOKEN??''))}
const aad=(id,kind,seq)=>enc.encode('solar-async-v1:'+id+':'+kind+':'+seq);
async function sealed(env,id,kind,raw,imageCompletion=false){
 const bytes=enc.encode(JSON.stringify(raw)),k=await key(env,'AES-GCM',['encrypt']),statements=[];
 for(let offset=0,seq=0;offset<bytes.length;offset+=CHUNK,seq++){
  const iv=crypto.getRandomValues(new Uint8Array(12));const c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id,kind,seq)},k,bytes.subarray(offset,offset+CHUNK)));
  statements.push(imageCompletion?sql(env.DB,"INSERT INTO solar_async_payloads(job_id,kind,seq,iv,ciphertext) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM solar_async_jobs WHERE id=? AND state='running' AND cancel_requested=0)",id,kind,seq,b64(iv),b64(c),id):sql(env.DB,'INSERT INTO solar_async_payloads(job_id,kind,seq,iv,ciphertext) VALUES(?,?,?,?,?)',id,kind,seq,b64(iv),b64(c)));
 }
 return statements;
}
async function opened(env,id,kind){
 const rows=(await sql(env.DB,'SELECT seq,iv,ciphertext FROM solar_async_payloads WHERE job_id=? AND kind=? ORDER BY seq',id,kind).all()).results??[];if(!rows.length)throw Error('payload unavailable');
 const k=await key(env,'AES-GCM',['decrypt']);let text='';const decoder=new TextDecoder();
 for(let i=0;i<rows.length;i++){const r=rows[i];if(r.seq!==i)throw Error('payload unavailable');const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(r.iv),additionalData:aad(id,kind,i)},k,unb64(r.ciphertext));text+=decoder.decode(data,{stream:true})}
 return JSON.parse(text+decoder.decode());
}
export async function clearExpiredJobs(env,now=Date.now()){
 const db=env.DB;if(!db)return;await db.batch([sql(db,'DELETE FROM solar_async_payloads WHERE job_id IN (SELECT id FROM solar_async_jobs WHERE expires_at<=?)',now),sql(db,"UPDATE solar_async_jobs SET state=CASE WHEN state='running' AND admitted_steps>0 THEN 'unknown' ELSE 'expired' END,updated_at=? WHERE expires_at<=? AND state NOT IN ('expired','unknown')",now,now),sql(db,'DELETE FROM solar_async_jobs WHERE expires_at<?',now-7*DAY)]);
}
function view(row){return {job_id:row.id,state:row.state,kind:row.kind??'model',total_steps:row.total_steps??1,admitted_steps:row.admitted_steps??0,settled_steps:row.settled_steps??0,created_at:row.created_at,updated_at:row.updated_at,expires_at:row.expires_at,cancel_requested:!!row.cancel_requested,terminal:terminal.has(row.state),charge_unknown:row.kind==='image'?(row.state==='unknown'||row.state==='running'&&!!row.cancel_requested&&(row.admitted_steps??0)>0):row.state==='unknown'||(row.state==='failed'||row.state==='running'&&!!row.cancel_requested)&&(row.admitted_steps??0)>0,...(row.state==='running'?{progress:'provider_execution_in_progress'}:{})}}
// Private owner-scoped metadata from the retained local ledger. Unlike a
// status tool, this read never schedules/reconciles a job, expires rows or
// opens encrypted payloads. Never return a job ID, fingerprint or owner hash.
export async function readNativeJobMetadata(env,owner,now=Date.now()){
 const source="local_async_metadata",unavailable={source,available:false,events:[]};
 if(!keys(env)||!env.DB||env.SOLAR_ASYNC_JOBS!=="true"||typeof owner!=="string"||!owner)return unavailable;
 try{
  const scope=await ownerHash(env,owner);
  const {results=[]}=await sql(env.DB,"SELECT kind,state,total_steps,admitted_steps,settled_steps,created_at,updated_at,expires_at,cancel_requested FROM solar_async_jobs WHERE owner=? AND expires_at>=? AND created_at<=? ORDER BY expires_at DESC,id DESC LIMIT 25",scope,now-7*DAY,now).all();
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
  const events=results.map(r=>{
   const kind=["model","workflow","image"].includes(r.kind)?r.kind:"unknown";
   const state=["queued","running",...terminal].includes(r.state)?r.state:"unknown";
   const totalSteps=count(r.total_steps),admittedSteps=count(r.admitted_steps),settledSteps=count(r.settled_steps);
   const progressValid=totalSteps!==null&&totalSteps>0&&admittedSteps!==null&&settledSteps!==null&&settledSteps<=admittedSteps&&admittedSteps<=totalSteps;
   return {kind,state,totalSteps:progressValid?totalSteps:null,admittedSteps:progressValid?admittedSteps:null,settledSteps:progressValid?settledSteps:null,createdAt:count(r.created_at),updatedAt:count(r.updated_at),expiresAt:count(r.expires_at),cancelRequested:r.cancel_requested===1,stale:Number.isSafeInteger(r.expires_at)&&r.expires_at<=now};
  });
  return {source,available:true,events};
 }catch{return unavailable}
}
const schemaId={type:'string',pattern:'^[a-f0-9]{64}$'};
export const asyncTools=[{name:'submit_model_job',description:'用户明确授权一次后台文本推理；短期加密存储请求及回答，结果保留1小时，同一 request_id 七天幂等窗口只执行一次。断线不取消，禁止私人及机密资料，不自动充值。',inputSchema:{type:'object',properties:{request_id:{type:'string',minLength:16,maxLength:100},model:{type:'string',minLength:1,maxLength:200},provider:{type:'string',minLength:1,maxLength:100},prompt:{type:'string',minLength:1},accept_ephemeral_storage:{type:'boolean',const:true}},required:['request_id','model','prompt','accept_ephemeral_storage'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},{name:'submit_workflow_job',description:'将已经明确批准的 model_workflow run 放到后台；不重新规划。必须传原完整 steps，authorize=true，明确 allow_paid/allow_share 且独立确认短期加密存储。可能产生已批准模型费用，不自动充值、重发或替换模型。',inputSchema:{type:'object',properties:{request_id:{type:'string',minLength:16,maxLength:100},prompt:workflowTool.inputSchema.properties.prompt,steps:workflowTool.inputSchema.properties.steps,authorize:{type:'boolean',const:true},allow_paid:{type:'boolean'},allow_share:{type:'boolean'},accept_ephemeral_storage:{type:'boolean',const:true}},required:['request_id','prompt','steps','authorize','allow_paid','allow_share','accept_ephemeral_storage'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},...[["model_job_status","查询后台任务真实状态，不调用模型",true],["model_job_result","读取后台任务结果，不调用模型",true],["cancel_model_job","取消排队任务；已发送请求只能标记取消意愿，可能已收费",false]].map(([name,description,readOnlyHint])=>({name,description,inputSchema:readOnlyHint?{type:'object',properties:{job_id:schemaId,request_id:{type:'string',minLength:16,maxLength:100,description:'提交确认丢失时使用原 request_id，只查询，不创建任务。与 job_id 二选一。'}},oneOf:[{required:['job_id']},{required:['request_id']}],additionalProperties:false}:{type:'object',properties:{job_id:schemaId},required:['job_id'],additionalProperties:false},annotations:{readOnlyHint,destructiveHint:!readOnlyHint,idempotentHint:true,openWorldHint:false}}))];
export const asyncImageTool={name:'submit_image_job',description:'明确授权一次后台硅基流动生图/编辑，必须 allow_paid=true 与 accept_ephemeral_storage=true。排队请求（含明确授权的非敏感参考图片）最长保存24小时且加密，临时结果 URL 最长1小时且加密；同一 request_id 七天幂等窗口，先查状态再取结果，不自动重试、不自动充值。已发送后取消可能仍产生费用。',inputSchema:{type:'object',properties:{request_id:{type:'string',minLength:16,maxLength:100},...imageGenerationTool.inputSchema.properties,allow_paid:{type:'boolean',const:true},accept_ephemeral_storage:{type:'boolean',const:true}},required:['request_id',...imageGenerationTool.inputSchema.required,'accept_ephemeral_storage'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}};
export const isAsyncTool=name=>name===asyncImageTool.name||asyncTools.some(t=>t.name===name);
export async function asyncTool(env,owner,name,args,client='other'){
 if(!asyncEnabled(env))return {error:'Background jobs are not configured'};if(!owner)return {error:'Authenticated owner required'};
 const db=env.DB,scope=await ownerHash(env,owner);await clearExpiredJobs(env);
 if(name==='submit_model_job'||name==='submit_workflow_job'||name==='submit_image_job'){
  const workflow=name==='submit_workflow_job',image=name==='submit_image_job',kind=image?'image':workflow?'workflow':'model';let payload;
  if(image){
   if(!safeFields(args,Object.keys(asyncImageTool.inputSchema.properties))||!validRequestId(args.request_id)||args.accept_ephemeral_storage!==true||args.allow_paid!==true)return {error:'Image jobs require explicit paid/storage consent'};
   const candidate=Object.fromEntries(Object.keys(imageGenerationTool.inputSchema.properties).filter(k=>Object.hasOwn(args,k)).map(k=>[k,args[k]]));
   if(!validateImageGeneration(candidate,env))return {error:'Invalid image submission or missing explicit media consent'};
   // Normalize only reference object key order; retain the original accepted
   // request fields so execution repeats the same validation and provider.
   if(candidate.references)candidate.references=candidate.references.map(({mime_type,data})=>({mime_type,data}));
   payload=candidate;
  }else if(workflow){
   if(!safeFields(args,['request_id','prompt','steps','authorize','allow_paid','allow_share','accept_ephemeral_storage'])||!validRequestId(args.request_id)||args.accept_ephemeral_storage!==true||typeof args.allow_paid!=='boolean'||typeof args.allow_share!=='boolean')return {error:'Invalid workflow or missing explicit sharing/payment/storage consent'};
   payload={mode:'run',prompt:args.prompt,steps:args.steps,authorize:args.authorize,allow_paid:args.allow_paid,allow_share:args.allow_share};
   if(!validWorkflowArguments(payload)||args.prompt.length>maxPromptChars(env)||args.steps.some(s=>s.role==='synthesis')&&!args.allow_share)return {error:'Invalid workflow or missing explicit authorization'};
   payload.steps=payload.steps.map(({route_id,provider_id,model,role})=>({route_id,provider_id,model,role}));
  }else{
  if(!safeFields(args,['request_id','model','provider','prompt','accept_ephemeral_storage'])||!validRequestId(args.request_id)||args.accept_ephemeral_storage!==true||typeof args.model!=='string'||!args.model.trim()||args.model.length>200||typeof args.prompt!=='string'||!args.prompt.trim()||args.prompt.length>maxPromptChars(env)||args.provider!==undefined&&(typeof args.provider!=='string'||!args.provider.trim()||args.provider.length>100))return {error:'Invalid submission or missing ephemeral storage consent'};
  payload={model:args.model,prompt:args.prompt,...(args.provider!==undefined?{provider:args.provider}:{})};}
  if(enc.encode(JSON.stringify(payload)).length>(image?maxMcpBody(env):maxTextBody(env)))return {error:'Submission exceeds transport capacity'};
  const id=await digest(env,'id-v1:'+scope+':'+args.request_id),fingerprint=await digest(env,'request-v1:'+JSON.stringify(kind==='model'?payload:{kind,args:payload}));let row=await jobRow(db,id);
  if(!row){if(image&&!imageGenerationEnabled(env))return {error:'Image provider is not authorized'};const now=Date.now();try{await db.batch([sql(db,"INSERT INTO solar_async_jobs(id,owner,fingerprint,state,created_at,updated_at,expires_at,kind,total_steps) VALUES(?,?,?,'queued',?,?,?,?,?)",id,scope,fingerprint,now,now,now+DAY,kind,workflow?payload.steps.length:1),...await sealed(env,id,'request',{args:payload,client,...(kind==='model'?{}:{kind})})])}catch{}row=await jobRow(db,id)}
  if(!row||row.owner!==scope)return {error:'Submission unavailable; reuse request_id when checking'};if(row.fingerprint!==fingerprint)return {error:'request_id already used for a different submission'};
  if(row.state==='queued'&&(!image||imageGenerationEnabled(env)))try{await env.SOLAR_ASYNC_SCHEDULER.schedule(id,owner)}catch{return {...view(row),accepted:false,error:'Scheduling not confirmed; reuse the same request_id, do not create a new paid task'}};
  return {...view(await jobRow(db,id)??row),accepted:true};
 }
 // Recovery lookup cannot create, schedule, reauthorize or replay inference.
 const readOnly=name==='model_job_status'||name==='model_job_result';
 if(!safeFields(args,readOnly?['job_id','request_id']:['job_id'])||Object.hasOwn(args,'job_id')===Object.hasOwn(args,'request_id')||Object.hasOwn(args,'request_id')&&(!readOnly||!validRequestId(args.request_id))||Object.hasOwn(args,'job_id')&&!validId(args.job_id))return {error:'Provide exactly one valid job_id or original request_id (read-only lookup)'};
 const lookupId=Object.hasOwn(args,'request_id')?await digest(env,'id-v1:'+scope+':'+args.request_id):args.job_id;
 let row=await jobRow(db,lookupId);if(!row||row.owner!==scope)return {error:'Job not found'};
 if((row.state==='running'||row.state==='queued'&&env.SOLAR_ASYNC_SCHEDULER.reconcileQueued===true)&&typeof env.SOLAR_ASYNC_SCHEDULER.reconcile==='function'){
  let dead=false;try{dead=await env.SOLAR_ASYNC_SCHEDULER.reconcile(row.id)}catch{}if(dead){await db.batch([sql(db,"UPDATE solar_async_jobs SET state=CASE WHEN state='queued' THEN 'failed' WHEN admitted_steps=0 THEN CASE WHEN cancel_requested=1 THEN 'cancelled' ELSE 'failed' END ELSE 'unknown' END,updated_at=?,expires_at=? WHERE id=? AND state IN ('queued','running')",Date.now(),Date.now()+HOUR,row.id),sql(db,"DELETE FROM solar_async_payloads WHERE job_id=? AND EXISTS(SELECT 1 FROM solar_async_jobs WHERE id=? AND (state IN ('failed','unknown') OR state='cancelled'))",row.id,row.id)]);row=await jobRow(db,row.id)}
 }
 if(name==='cancel_model_job'){await db.batch([sql(db,"UPDATE solar_async_jobs SET state='cancelled',updated_at=?,expires_at=? WHERE id=? AND state='queued'",Date.now(),Date.now()+HOUR,row.id),sql(db,"DELETE FROM solar_async_payloads WHERE job_id=? AND EXISTS(SELECT 1 FROM solar_async_jobs WHERE id=? AND state='cancelled')",row.id,row.id),sql(db,"UPDATE solar_async_jobs SET cancel_requested=1,updated_at=? WHERE id=? AND state='running'",Date.now(),row.id)]);return view(await jobRow(db,row.id))}
 if(name==='model_job_result'&&(['completed','partial','failed','unknown'].includes(row.state))&&!(row.kind==='image'&&row.state!=='completed')){try{const result=await opened(env,row.id,'result');if(row.kind==='image'&&row.state==='completed'){const remaining=Math.floor((row.expires_at-Date.now())/1000);if(remaining<=0)return {...view(row),state:'expired',error:'Image URL expired; do not automatically resubmit'};const data=JSON.parse(result.content[0].text);data.expires_in_seconds=remaining;return {...view(row),result:{content:[{type:'text',text:JSON.stringify(data)}]}}}return {...view(row),result}}catch{return {...view(row),error:'Result unavailable; do not automatically resubmit'}}}
 return view(row);
}
export async function runModelJob(env,id,owner,invoke){
 if(!keys(env)||!validId(id)||typeof owner!=='string')return;const db=env.DB,scope=await ownerHash(env,owner),now=Date.now();
 if(changes(await sql(db,"UPDATE solar_async_jobs SET state='running',updated_at=?,expires_at=? WHERE id=? AND owner=? AND state='queued' AND expires_at>?",now,now+DAY,id,scope,now).run())!==1)return;
 try{
  const {args,client,kind='model'}=await opened(env,id,'request');
  if(!['model','workflow','image'].includes(kind))throw Error('invalid job kind');
  await sql(db,"DELETE FROM solar_async_payloads WHERE job_id=? AND kind='request'",id).run();
  let admittedAt=null,observedOutcome=null;
  const control={kind,
   admit:async()=>{try{const at=Date.now(),success=changes(await sql(db,"UPDATE solar_async_jobs SET admitted_steps=admitted_steps+1,updated_at=? WHERE id=? AND state='running' AND cancel_requested=0 AND admitted_steps<total_steps",at,id).run())===1;if(success)admittedAt=at;return success}catch{return false}},
   settled:async()=>{try{await sql(db,"UPDATE solar_async_jobs SET settled_steps=settled_steps+1,updated_at=? WHERE id=? AND state='running' AND settled_steps<admitted_steps",Date.now(),id).run()}catch{}},
   recordOutcome:outcome=>{if(['completed','partial','failed','unknown'].includes(outcome))observedOutcome=outcome}
  };
  let result;
  if(kind==='model'){
   if(await control.admit()){result=await invoke(args,owner,client,control);await control.settled()}
   else result={isError:true,content:[{type:'text',text:'Job no longer admitted; no model request sent.'}]};
  }else result=await invoke(args,owner,client,control);
  if(kind==='image'){await finishImageJob(env,id,result,admittedAt,args);return}
  const row=await jobRow(db,id);
  if(!row||row.state!=='running')return;
  let state;
  if(row.cancel_requested&&row.admitted_steps===0)state='cancelled';
  else if(kind==='workflow'){
   // Workflow results are generated by our own handler, not by model output.
   // Preserve successful independent answers when another step is ambiguous.
   let summary;try{summary=JSON.parse(result?.content?.[0]?.text)}catch{}
   const steps=Array.isArray(summary?.results)?summary.results:[];
   if(steps.some(step=>step.status==='unknown'))state='unknown';
   else if(summary?.status==='partial'||steps.some(step=>step.status==='partial'))state='partial';
   else if(summary?.status==='complete'&&summary.ok===true)state='completed';
   else if(row.admitted_steps>0&&!steps.length)state='unknown';
   else state='failed';
  }else state=observedOutcome??(result?.isError||result?.error?row.admitted_steps>0?'unknown':'failed':'completed');
  await db.batch([...await sealed(env,id,'result',result),sql(db,"UPDATE solar_async_jobs SET state=?,updated_at=?,expires_at=? WHERE id=? AND state='running'",state,Date.now(),Date.now()+HOUR,id)]);
 }catch{await markJobUnknown(env,id)}
}
async function finishImageJob(env,id,result,admittedAt,args){
 const db=env.DB,now=Date.now(),row=await jobRow(db,id);if(!row||row.state!=='running')return;
 if((row.admitted_steps??0)===0){
  // Authorization revoked, invalid scheduling, or cancellation before the
  // one dispatch boundary: no provider request was admitted.
  await db.batch([sql(db,"UPDATE solar_async_jobs SET state=CASE WHEN cancel_requested=1 THEN 'cancelled' ELSE 'failed' END,updated_at=?,expires_at=? WHERE id=? AND state='running' AND admitted_steps=0",now,now+HOUR,id),sql(db,"DELETE FROM solar_async_payloads WHERE job_id=? AND EXISTS(SELECT 1 FROM solar_async_jobs WHERE id=? AND state IN ('failed','cancelled'))",id,id)]);return;
 }
 let data,expires;try{if(!result?.isError&&Array.isArray(result?.content)&&result.content.length===1){data=JSON.parse(result.content[0].text);if(data?.ok===true&&data.model===args.model&&data.provider==='SiliconFlow'&&Array.isArray(data.images)&&data.images.length===1)expires=asyncImageExpiry(data.images[0]?.url,admittedAt)}}catch{}
 if(!expires||row.cancel_requested){await markJobUnknown(env,id);return}
 const image={ok:true,model:args.model,provider:'SiliconFlow',images:[{url:data.images[0].url}],expires_in_seconds:Math.floor((expires-now)/1000)};
 if(typeof data.trace_id==='string'&&/^[0-9a-f-]{36}$/i.test(data.trace_id))image.trace_id=data.trace_id;
 if(image.expires_in_seconds<=0){await markJobUnknown(env,id);return}
 const safeResult={content:[{type:'text',text:JSON.stringify(image)}]};
 // Batch is atomic; cancellation racing with encryption cannot publish a
 // result or mark it completed after cancellation won.
 await db.batch([...await sealed(env,id,'result',safeResult,true),sql(db,"UPDATE solar_async_jobs SET state='completed',updated_at=?,expires_at=? WHERE id=? AND state='running' AND cancel_requested=0",Date.now(),expires,id),sql(db,"UPDATE solar_async_jobs SET state='unknown',updated_at=?,expires_at=? WHERE id=? AND state='running' AND cancel_requested=1",Date.now(),Date.now()+HOUR,id),sql(db,"DELETE FROM solar_async_payloads WHERE job_id=? AND EXISTS(SELECT 1 FROM solar_async_jobs WHERE id=? AND state<>'completed')",id,id)]);
}
export async function markJobUnknown(env,id){const db=env.DB;await db.batch([sql(db,"UPDATE solar_async_jobs SET state=CASE WHEN admitted_steps=0 THEN CASE WHEN cancel_requested=1 THEN 'cancelled' ELSE 'failed' END ELSE 'unknown' END,updated_at=?,expires_at=? WHERE id=? AND state='running'",Date.now(),Date.now()+HOUR,id),sql(db,"DELETE FROM solar_async_payloads WHERE job_id=? AND EXISTS(SELECT 1 FROM solar_async_jobs WHERE id=? AND (state='unknown' OR (kind='image' AND state IN ('failed','cancelled'))))",id,id)])}
