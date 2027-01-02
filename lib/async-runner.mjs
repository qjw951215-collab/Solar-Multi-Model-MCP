import {monitoredMcp,isInference} from './mcp-monitor.mjs';
import {runModelJob,markJobUnknown,clearExpiredJobs,INTERNAL_ASYNC_CONTROL} from './async-jobs.mjs';
export async function invokeBackgroundModel(env,args,owner,client,control,fetcher=fetch){
 const request=new Request('https://local.invalid/mcp',{method:'POST',headers:{'content-type':'application/json','x-solar-verified-owner':owner},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:control?.kind==='workflow'?'model_workflow':control?.kind==='image'?'generate_image':'ask_model',arguments:args}})});
 // Track only transport outcomes of the recognized inference calls, never
 // prompt or answer text. Existing route policy owns any permitted failover.
 const attempts=[];
 const observed=async(input,init)=>{
  if(!isInference(input,init))return fetcher(input,init);
  const attempt={status:null};attempts.push(attempt);
  const res=await fetcher(input,init);attempt.status=res.status;return res;
 };
 const deferred=[];
 const response=await monitoredMcp(request,{...env,[INTERNAL_ASYNC_CONTROL]:control},observed,undefined,client,p=>deferred.push(Promise.resolve(p)));
 const result=await response.json();
 await Promise.allSettled(deferred);
 const payload=result.result??{error:result.error??{message:'Model request failed'}};
 if(control?.kind==='model'){
  let data;try{data=JSON.parse(payload.content?.[0]?.text)}catch{}
  const failed=!!(payload.isError||payload.error);
  const last=attempts.at(-1)?.status;
  // Failed after dispatch without an authoritative rejection: outcome and
  // billing uncertain. Never initiate another paid request to recover.
  const definitiveRejection=[400,401,402,403,404,405,413,415,422,429].includes(last);
  const outcome=failed?(attempts.length&&!definitiveRejection?'unknown':'failed'):data?.truncated===true?'partial':'completed';
  control.recordOutcome?.(outcome);
 }
 return payload;
}
export function localJobScheduler(env,fetcher){const active=new Map();let closing=false;return {async schedule(id,owner){if(closing)throw Error('scheduler closing');if(active.has(id))return;const p=Promise.resolve().then(()=>runModelJob(env,id,owner,(...args)=>invokeBackgroundModel(env,...args,fetcher))).catch(()=>markJobUnknown(env,id).catch(()=>{})).finally(()=>active.delete(id));active.set(id,p)},async reconcile(id){return !active.has(id)},async close(){closing=true;await Promise.allSettled([...active.values()]);await clearExpiredJobs(env)}}}
