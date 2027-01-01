import test from "node:test";
import assert from "node:assert/strict";
import {nimChat,nimJsonResult} from "./nim-transport.mjs";
import {openRouterFreeChat,openRouterFreeResult} from "./openrouter-transport.mjs";
import {googleChat,googleUsage} from "./google-transport.mjs";
const nimId="thinkingmachines/inkling-2-mini";
const allowed=new Set([nimId]);
const nimValid={model:nimId,choices:[{index:0,finish_reason:"stop",message:{role:"assistant",content:"mock answer",reasoning_content:"hidden"}}],usage:{prompt_tokens:2,completion_tokens:3}};
test("NIM JSON enforces same pinned identity, finish and text rules as SSE",()=>{
 const cases=[
  [{...nimValid,model:"other/private"},"WRONG_MODEL"],
  [{...nimValid,model:null},"MISSING_MODEL"],
  [{...nimValid,choices:[]},"UNEXPECTED_CHOICE"],
  [{...nimValid,choices:[{...nimValid.choices[0],index:1}]},"UNEXPECTED_CHOICE"],
  [{...nimValid,choices:[{...nimValid.choices[0],finish_reason:null}]},"UNSUPPORTED_FINISH"],
  [{...nimValid,choices:[{...nimValid.choices[0],finish_reason:"content_filter"}]},"UNSUPPORTED_FINISH"],
  [{...nimValid,choices:[{...nimValid.choices[0],message:{content:"mock answer",tool_calls:[{id:"hidden"}]}}]},"TOOL_CALL"],
  [{...nimValid,choices:[{...nimValid.choices[0],message:{content:null,reasoning_content:"hidden"}}]},"EMPTY_ANSWER"],
  [{...nimValid,error:"secret upstream data"},"UPSTREAM_ERROR"]
 ];
 for(const [data,expected] of cases){
  let code;
  assert.equal(nimJsonResult(data,allowed,x=>{code=x}),null);
  assert.equal(code,expected);
 }
 const result=nimJsonResult(nimValid,allowed);
 assert.equal(result.answer,"mock answer");
 assert.ok(!JSON.stringify(result).includes("hidden"));
});
test("NIM request is one pinned official call; strict response diagnostics cannot leak raw data",async()=>{
 const args={name:"nim_inkling_mini",model:{model:nimId,standardChat:true},key:"nvapi-mock-not-real",prompt:"mock prompt",maxTokens:2048};
 let n=0;
 const result=await nimChat({...args,fetcher:async(url,init)=>{
  n++;assert.equal(url,"https://integrate.api.nvidia.com/v1/chat/completions");
  assert.equal(init.headers.Accept,"application/json");assert.equal(init.signal,undefined);
  assert.equal(init.headers.Authorization,"Bearer "+args.key);
  assert.equal(init.redirect,"manual");
  assert.deepEqual(JSON.parse(init.body),{model:nimId,messages:[{role:"user",content:"mock prompt"}],max_tokens:2048,stream:false});
  return Response.json(nimValid);
 }});
 assert.equal(n,1);
 assert.deepEqual(result,{answer:"mock answer",usage:{inputTokens:2,outputTokens:3}});
 const failed=await nimChat({...args,fetcher:()=>{n++;return Response.json({...nimValid,model:"private hidden slug"})}});
 assert.equal(n,2);
 assert.match(failed.error,/NIM_DIAGNOSTIC=WRONG_MODEL$/);
 assert.ok(!JSON.stringify(failed).includes("private hidden slug"));
 assert.ok(!JSON.stringify(failed).includes(args.key));
});
test("NIM transport accepts documented SSE only after complete final answer",async()=>{
 const streamId="thinkingmachines/inkling-2-small";
 const args={name:"nim_inkling_small",model:{model:streamId,nimStream:true,nimReasoning:"low",standardChat:true},key:"nvapi-mock-not-real",prompt:"mock",maxTokens:2048};
 const frames=[{model:streamId,choices:[{index:0,delta:{reasoning_content:"private"}}]},{model:streamId,choices:[{index:0,delta:{content:"ok"},finish_reason:"stop"}]},{model:streamId,choices:[],usage:{prompt_tokens:3,completion_tokens:4}}].map(x=>"data: "+JSON.stringify(x)+"\n\n").join("");
 let n=0;
 const run=end=>nimChat({...args,fetcher:(_,init)=>{
  n++;
  assert.deepEqual(JSON.parse(init.body),{model:streamId,messages:[{role:"user",content:"mock"}],max_tokens:2048,stream:true,stream_options:{include_usage:true},reasoning_effort:"low"});
  return new Response(frames+end,{headers:{"Content-Type":"text/event-stream; charset=utf-8"}});
 }});
 assert.deepEqual(await run("data: [DONE]\n\n"),{answer:"ok",usage:{inputTokens:3,outputTokens:4}});
 assert.match((await run("")).error,/NIM_DIAGNOSTIC=MISSING_DONE$/);
 assert.equal(n,2);
});
const freeId="test/model:free",entry={id:freeId,canonical_slug:"test/model-20261017",pricing:{prompt:"0",completion:"0"}};
const reply=(model=freeId,usage={cost:0,prompt_tokens:4,completion_tokens:5})=>({model,choices:[{index:0,message:{role:"assistant",content:"mock"},finish_reason:"stop"}],usage});
test("OpenRouter response only accepts exact free ID or checked canonical alias with explicit zero cost",()=>{
 assert.deepEqual(openRouterFreeResult(reply(),freeId,entry),{answer:"mock",usage:{inputTokens:4,outputTokens:5,costUSD:0}});
 assert.equal(openRouterFreeResult(reply(entry.canonical_slug),freeId,entry).usage.costUSD,0);
 for(const invalid of [
  reply("test/model"), // never infer by stripping :free
  reply("other/model:free"),
  reply(entry.canonical_slug,{prompt_tokens:4,completion_tokens:5}),
  reply(freeId,{cost:0.01}),
  reply(freeId,{cost:-1}),
  reply(freeId,{cost:""}),
  reply(freeId,{cost:false}),
  reply(freeId,{cost:0,is_byok:true}),
  {...reply(),model:undefined},
  {...reply(),choices:[null]},
  {...reply(),choices:[{message:{content:"mock"},finish_reason:"tool_calls"}]}
 ])assert.equal(typeof openRouterFreeResult(invalid,freeId,entry).error,"string");
});
test("OpenRouter receipt missing on exact :free result stays unknown, not claimed zero",()=>{
 const result=openRouterFreeResult(reply(freeId,{prompt_tokens:4,completion_tokens:5}),freeId,entry);
 assert.equal(result.usage.costUSD,null);
 assert.equal(openRouterFreeResult(reply(freeId,{cost:null}),freeId,entry).usage.costUSD,null);
});
test("OpenRouter keeps zero-price key/catalog/endpoints guards and performs just one pinned request",async()=>{
 const args={model:freeId,key:"mock-not-real",prompt:"mock",maxTokens:1536};
 let calls=0;
 const r=await openRouterFreeChat({...args,fetcher:(url,init)=>{
  calls++;
  const base="https://openrouter.ai/api/v1";
  if(url===base+"/key")return Response.json({data:{limit:0,limit_remaining:0}});
  if(url===base+"/models")return Response.json({data:[entry]});
  if(url===base+"/models/"+freeId+"/endpoints")return Response.json({data:{endpoints:[{pricing:{prompt:"0",completion:"0"},status:0}]}});
  assert.equal(url,base+"/chat/completions");assert.equal(init.signal,undefined);
  assert.deepEqual(JSON.parse(init.body),{model:freeId,messages:[{role:"user",content:"mock"}],max_tokens:1536,stream:false,provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0,image:0}}});
  return Response.json(reply(freeId,{cost:0.01}));
 }});
 assert.equal(calls,4);assert.match(r.error,/费用证明/);
});
test("Google candidate and thought tokens are separate, while cache is already part of prompt",()=>{
 assert.deepEqual(googleUsage({promptTokenCount:10,cachedContentTokenCount:5,toolUsePromptTokenCount:2,candidatesTokenCount:4,thoughtsTokenCount:20,totalTokenCount:36}),{inputTokens:12,outputTokens:24,totalTokens:36});
 assert.deepEqual(googleUsage({promptTokenCount:10,candidatesTokenCount:4,totalTokenCount:34}),{inputTokens:10,outputTokens:24,totalTokens:34});
 assert.deepEqual(googleUsage({promptTokenCount:10,candidatesTokenCount:4,thoughtsTokenCount:20}),{inputTokens:10,outputTokens:24,totalTokens:34});
 assert.deepEqual(googleUsage({promptTokenCount:10,candidatesTokenCount:4}),{inputTokens:10,outputTokens:4,totalTokens:14});
 assert.deepEqual(googleUsage({totalTokenCount:34}),{inputTokens:null,outputTokens:null,totalTokens:34});
 assert.deepEqual(googleUsage({promptTokenCount:10,candidatesTokenCount:4,thoughtsTokenCount:20,totalTokenCount:13}),{inputTokens:10,outputTokens:null,totalTokens:null});
 assert.deepEqual(googleUsage(),{inputTokens:null,outputTokens:null,totalTokens:null});
});
test("shared Google transport preserves one request and removes hidden thought text, but counts it",async()=>{
 const args={model:"gemini-mock",key:"mock-not-real",prompt:"mock",maxTokens:1024,thinkingLevel:"MINIMAL"};
 let n=0;
 const r=await googleChat({...args,fetcher:(url,init)=>{
  n++;assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/models/gemini-mock:generateContent");
  assert.equal(init.headers["x-goog-api-key"],args.key);assert.equal(init.signal,undefined);
  assert.deepEqual(JSON.parse(init.body),{contents:[{role:"user",parts:[{text:"mock"}]}],generationConfig:{maxOutputTokens:1024,thinkingConfig:{thinkingLevel:"MINIMAL"}}});
  return Response.json({candidates:[{content:{parts:[{text:"hidden",thought:true},{text:"mock response"}]}}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:4,thoughtsTokenCount:20,totalTokenCount:34}});
 }});
 assert.equal(n,1);assert.deepEqual(r,{answer:"mock response",usage:{inputTokens:10,outputTokens:24,totalTokens:34}});
});


import {hubChat as reliableHubChat,hubModels as reliableHubModels} from './aihubmix.mjs';
import {readMetadataJson,httpFailure as reliableHttpFailure} from './paid-chat.mjs';
test('AIHubMix accepts its actual SSE response even when stream was not requested, no second POST',async()=>{
 const id='gemini',model=reliableHubModels[id];let calls=0;
 const fake=async(url,init)=>{calls++;assert.equal(JSON.parse(init.body).stream,false);
  return new Response('data: '+JSON.stringify({model,choices:[{index:0,delta:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:1}})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})};
 const ok=await reliableHubChat({id,key:'sk-synthetic-test-not-real',prompt:'synthetic',fetcher:fake});assert.equal(ok.answer,'OK');assert.equal(calls,1);
});
test('only bounded refusal metadata may time out, with no raw provider error or new request',async()=>{
 let cancelled=false;const never=new Response(new ReadableStream({start(){},cancel(){cancelled=true}}),{status:403});
 assert.equal(await readMetadataJson(never,{timeoutMs:15}),null);assert.equal(cancelled,true);
 const got=await reliableHttpFailure('AIHubMix',Response.json({error:{code:'insufficient_user_quota',message:'fixture raw text'}},{status:403}));
 assert.equal(got.refusalCode,'PROVIDER_QUOTA_REFUSAL');assert.doesNotMatch(JSON.stringify(got),/fixture raw/);
});
