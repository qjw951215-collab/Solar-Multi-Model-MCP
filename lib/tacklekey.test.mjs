import test from 'node:test';
import assert from 'node:assert/strict';
import {tackleModels,tackleActive,tackleChat,tackleTextTimeout} from './tacklekey.mjs';
import {migratedRoute} from './verified-providers.mjs';
import {routes,routeStatuses} from './config-schema.mjs';
import {canRouteFit} from './route-budgets.mjs';
import {INTERNAL_SIRI_MEDIA} from './siri-media.mjs';
import {preferredChoices,isDuplicate} from './selection.mjs';
import {monitorModels} from './mcp-monitor.mjs';
const key='sk-synthetic-test-only-key';
const env={TACKLEKEY_CONFIRMED:'true',TACKLEKEY_API_KEY:key,TACKLEKEY_VERIFIED_IDS:Object.keys(tackleModels),MCP_ENABLED_TIERS:'all'};
test('21 exact routes keep logical IDs; opt-in, priority, paid status, monitor, and media isolation',()=>{
 assert.equal(Object.keys(tackleModels).length,21);
 assert.equal(new Set(Object.values(tackleModels)).size,21);
 for(const id of Object.keys(tackleModels)){
  assert.equal(tackleActive(env,id),true);
  assert.equal(migratedRoute(routes[id],env).id,id);
  const status=routeStatuses(env)[id];
  assert.equal(status.provider_id,'tacklekey');assert.equal(status.model,tackleModels[id]);
  assert.equal(status.paid,true);assert.equal(canRouteFit(routes[id],status,'x',env),true);
  assert.equal(monitorModels(env).find(x=>x.tool===id).provider,'TackleKey');
  assert.equal(tackleActive({...env,[INTERNAL_SIRI_MEDIA]:{}},id),false);
  assert.equal(tackleActive({...env,TACKLEKEY_VERIFIED_IDS:[]},id),false);
 }
 assert.equal(preferredChoices(routeStatuses(env),Date.now(),'x',env)[0].provider,'tacklekey');
});
test('fixed API transport rejects other model, empty text, HTTP errors and never retries',async()=>{
 let calls=0;
 const r=await tackleChat({id:'amd_qwen4',key,prompt:'test',maxTokens:128,fetcher:async(url,init)=>{
  calls++;assert.equal(url,'https://api.tacklekey.com/v1/chat/completions');assert.equal(init.redirect,'manual');
  assert.deepEqual(JSON.parse(init.body),{model:tackleModels.amd_qwen4,messages:[{role:'user',content:'test'}],max_tokens:128,stream:false});
  return Response.json({model:tackleModels.amd_qwen4,choices:[{message:{content:'OK.'}}],usage:{prompt_tokens:12,completion_tokens:3,total_tokens:15}});
 }});
 assert.equal(calls,1);assert.equal(r.answer,'OK.');assert.equal(r.usage.totalTokens,15);assert.equal(r.usage.costUSD,null);
 for(const value of [{model:'other',choices:[{message:{content:'OK'}}]},{model:tackleModels.amd_qwen4,choices:[{message:{content:' '}}]}])assert.ok((await tackleChat({id:'amd_qwen4',key,prompt:'x',fetcher:async()=>Response.json(value)})).error);
 assert.equal((await tackleChat({id:'amd_qwen4',key,prompt:'x',fetcher:async()=>new Response('no credits',{status:402})})).httpStatus,402);
});

const sonnet=tackleModels.claude_sonnet_56;
const sse=(frames,done=true)=>new Response(frames.map(v=>'data: '+JSON.stringify(v)+'\r\n\r\n').join('')+(done?'data: [DONE]\r\n\r\n':''),{headers:{'Content-Type':'text/event-stream'}});
const chunk=(delta,finish_reason=null,model=sonnet)=>({model,choices:[{index:0,delta,finish_reason}]});
test('Claude streamed request is one pinned call with existing token cap and reported usage only',async()=>{
 assert.equal(tackleTextTimeout(false),45000);assert.equal(tackleTextTimeout(true),300000);
 let calls=0;
 const payload=sse([chunk({role:'assistant',reasoning_content:'discard private reasoning'}),chunk({content:'你'}),chunk({content:[{type:'text',text:'好'}]}),chunk({},'stop'),{model:sonnet,choices:[],usage:{prompt_tokens:21,completion_tokens:4,total_tokens:25}}]);
 const bytes=new Uint8Array(await payload.arrayBuffer());
 const result=await tackleChat({id:'claude_sonnet_56',key,prompt:'synthetic question',maxTokens:8192,stream:true,fetcher:async(url,init)=>{
  calls++;assert.equal(url,'https://api.tacklekey.com/v1/chat/completions');assert.equal(init.redirect,'manual');assert.match(init.headers.Accept,/text\/event-stream/);
  assert.deepEqual(JSON.parse(init.body),{model:sonnet,messages:[{role:'user',content:'synthetic question'}],max_tokens:8192,stream:true,stream_options:{include_usage:true}});
  // Split UTF-8 and CRLF across arbitrary network chunks.
  return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close()}}),{headers:{'Content-Type':'text/event-stream; charset=utf-8'}});
 }});
 assert.equal(calls,1);assert.equal(result.answer,'你好');assert.equal(result.usage.totalTokens,25);assert.equal(result.usage.costUSD,null);assert.ok(!JSON.stringify(result).includes('discard private reasoning'));
 const unknown=await tackleChat({id:'claude_sonnet_56',key,prompt:'x',stream:true,fetcher:async()=>sse([chunk({content:'OK'}),chunk({},'stop')])});
 assert.equal(unknown.usage.totalTokens,null);assert.equal(unknown.usage.costUSD,null);
 const json=await tackleChat({id:'claude_sonnet_56',key,prompt:'x',stream:true,fetcher:async()=>{calls++;return Response.json({model:sonnet,choices:[{message:{content:'compatible JSON'}}],usage:{total_tokens:5}})}});
 assert.equal(json.answer,'compatible JSON');assert.equal(calls,2);
});
test('stream rejection, partial responses, wrong model, filtering and tool calls are never replayed or leaked',async()=>{
 for(const [response,diagnostic] of [
  [sse([chunk({content:'private partial text'}),chunk({},'stop')],false),'STREAM_INCOMPLETE'],
  [sse([chunk({content:'private partial text'})]),'STREAM_INCOMPLETE'],
  [sse([chunk({content:'private partial text'},null,'other/model'),chunk({},'stop')]),'WRONG_MODEL'],
  [sse([chunk({reasoning_content:'private partial text'}),chunk({},'stop')]),'REASONING_ONLY'],
  [sse([chunk({content:'private partial text'}),chunk({},'content_filter')]),'FILTERED'],
  [sse([chunk({tool_calls:[{id:'private partial text'}]},'tool_calls')]),'STREAM_UNSUPPORTED'],
  [sse([chunk({content:'private partial text'}),{error:{message:'private partial text'}}]),'API_ERROR'],
  [new Response('data: broken\n\n',{headers:{'Content-Type':'text/event-stream'}}),'INVALID_JSON'],
  [sse([chunk({content:'x'.repeat(128001)}),chunk({},'stop')]),'STREAM_SIZE_LIMIT']
 ]){
  let calls=0;const r=await tackleChat({id:'claude_sonnet_56',key,prompt:'x',stream:true,fetcher:async()=>{calls++;return response}});
  assert.equal(calls,1);assert.match(r.error,new RegExp('SOLAR_DIAGNOSTIC='+diagnostic+'$'));assert.ok(!JSON.stringify(r).includes('private partial text'));assert.equal(r.answer,undefined);
 }
 let calls=0;const upstream=await tackleChat({id:'claude_sonnet_56',key,prompt:'x',stream:true,fetcher:async()=>{calls++;return new Response('private upstream failure',{status:500})}});
 assert.equal(calls,1);assert.equal(upstream.httpStatus,500);assert.ok(!JSON.stringify(upstream).includes('private upstream failure'));
});
test('own timeout and upstream read abort keep the existing timeout diagnostic without a second POST',async()=>{
 let calls=0;
 const result=await tackleChat({id:'claude_sonnet_56',key,prompt:'x',stream:true,timeoutMs:20,fetcher:async(url,init)=>{
  calls++;
  return new Promise((resolve,reject)=>{const keepAlive=setTimeout(()=>reject(Error('test deadline did not fire')),1000);init.signal.addEventListener('abort',()=>{clearTimeout(keepAlive);reject(init.signal.reason)},{once:true})});
 }});
 assert.equal(calls,1);assert.match(result.error,/本地.*等待上限.*SOLAR_DIAGNOSTIC=TIMEOUT/);
 const broken=await tackleChat({id:'claude_sonnet_56',key,prompt:'x',stream:true,fetcher:async()=>{calls++;return new Response(new ReadableStream({start(c){c.error(new DOMException('private reason','AbortError'))}}),{headers:{'Content-Type':'text/event-stream'}})}});
 assert.equal(calls,2);assert.match(broken.error,/SOLAR_DIAGNOSTIC=TIMEOUT$/);assert.ok(!JSON.stringify(broken).includes('private reason'));
});

test("length completion reports actual usage on failure or warns on partial text, not reasoning",async()=>{
 const usage={prompt_tokens:423,completion_tokens:8192,total_tokens:8615};
 for(const partial of [false,true])for(const stream of [true,false]){
   let calls=0;
   const r=await tackleChat({id:"claude_sonnet_56",key,prompt:"synthetic",maxTokens:8192,stream,fetcher:async()=>{
     calls++;
     return stream?sse([chunk({reasoning_content:"private reasoning"}),chunk(partial?{content:"partial answer"}:{},'length'),{model:sonnet,choices:[],usage}]):Response.json({model:sonnet,choices:[{message:{content:partial?"partial answer":"",reasoning_content:"private reasoning"},finish_reason:"length"}],usage});
   }});
   assert.equal(calls,1);assert.equal(r.truncated,true);assert.deepEqual(r.usage,{inputTokens:423,outputTokens:8192,totalTokens:8615,costUSD:null});
   if(partial){assert.equal(r.answer,"partial answer");assert.equal(r.error,undefined)}else{assert.equal(r.answer,undefined);assert.match(r.error,/SOLAR_DIAGNOSTIC=OUTPUT_LIMIT$/);}
   assert.ok(!JSON.stringify(r).includes("private reasoning"));
 }
});
test("owner TackleKey long Claude cap is per model, bounded, defaults unchanged",async()=>{
 const {tackleClaudeOutputTokens}=await import("./claude.mjs");
 const name="TACKLEKEY_CLAUDE_SONNET_56_MAX_TOKENS",id="claude_sonnet_56";
 for(const bad of [undefined,"0","8191","99999","16384.5","Infinity",16384])assert.equal(tackleClaudeOutputTokens({[name]:bad},id),8192);
 assert.equal(tackleClaudeOutputTokens({[name]:"16384"},id),16384);assert.equal(tackleClaudeOutputTokens({[name]:"32768"},id),32768);
 assert.equal(tackleClaudeOutputTokens({[name]:"16384"},"claude_haiku_55"),4096);
 const {INTERNAL_CLAUDE_RESERVE}=await import("./claude.mjs"),{reservedTokens}=await import("./route-budgets.mjs");
 assert.equal(reservedTokens(routes[id],"x",{[name]:"16384"}),8192+129);
 assert.equal(reservedTokens(routes[id],"x",{[INTERNAL_CLAUDE_RESERVE]:16384}),16384+129);
 assert.equal(reservedTokens(routes[id],"x",{[INTERNAL_CLAUDE_RESERVE]:16384,INTERNAL_SMOKE_MAX_TOKENS:128}),128+129);
});
