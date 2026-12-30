import test from "node:test";
import assert from "node:assert/strict";
import {mcp} from "./gemini-mcp.mjs";
import {reportedCompletionMetadata,compatibleChoice} from "./paid-chat.mjs";
import {googleChat} from "./google-transport.mjs";
import {nimStreamResult} from "./nim-stream.mjs";
import {siriVoiceReply} from "./siri-voice.mjs";
import {createDB} from "./sqlite.mjs";
const call=(args,env,fetcher)=>mcp(new Request("https://fixture.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"fixture"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"ask_model",arguments:args}})}),{MCP_ENABLED_TIERS:"all",SOLAR_LOCAL_QUOTAS:"off",...env},fetcher);
const unwrap=async response=>(await response.json()).result;
const result=async response=>JSON.parse((await unwrap(response)).content[0].text);
const credentials={TACKLEKEY_API_KEY:"sk-synthetic-not-real-key",TACKLEKEY_CONFIRMED:"true",TACKLEKEY_VERIFIED_IDS:["amd_qwen4"],AIHUBMIX_API_KEY:"sk-synthetic-not-real-hub",AIHUBMIX_CONFIRMED:"true",AIHUBMIX_VERIFIED_IDS:["amd_qwen4"]};
test("explicit original provider never migrates silently; verified exact other aggregator can be pinned",async()=>{
 let posts=[];
 const mock=async(url,init)=>{posts.push(url);const model=JSON.parse(init.body).model;return Response.json({model,choices:[{message:{content:"ok"},finish_reason:"stop"}]})};
 const env={...credentials,SOLAR_PAID_ONLY:"true"};
 const denied=await(await call({model:"amd_qwen4",provider:"amd",prompt:"synthetic"},env,mock)).json();
 assert.equal(denied.error.code,-32602);assert.equal(posts.length,0);
 const chosen=await result(await call({model:"amd_qwen4",prompt:"synthetic"},env,mock));
 assert.equal(chosen.provider,"TackleKey");
 const hub=await result(await call({model:"amd_qwen4",provider:"aihubmix",prompt:"synthetic"},env,mock));assert.equal(hub.provider,"AIHubMix");assert.equal(hub.model,"qwen4-35b-a3b");
 assert.deepEqual(posts,["https://api.tacklekey.com/v1/chat/completions","https://aihubmix.com/v1/chat/completions"]);
 const blocked=await unwrap(await call({model:"amd_qwen4",provider:"aihubmix",prompt:"synthetic"},{...env,AIHUBMIX_VERIFIED_IDS:[]},mock));
 assert.equal(blocked.isError,true);assert.equal(posts.length,2);
});
test("Groq, Cloudflare, AMD and Ark partial text is explicitly marked and actual token usage retained",async()=>{
 const cases=[
 ["qwen_38",{GROQ_API_KEY:"dummy-groq-key-only",GROQ_FREE_TIER_CONFIRMED:"true"},{model:"qwen/qwen3.8-27b",choices:[{message:{content:"partial",reasoning_content:"hidden"},finish_reason:"length"}],usage:{prompt_tokens:42,completion_tokens:200}}],
 ["cf_llama_33",{CLOUDFLARE_API_TOKEN:"dummy-token-only-0000000000000",CLOUDFLARE_ACCOUNT_ID:"0".repeat(32),CLOUDFLARE_FREE_TIER_CONFIRMED:"true"},{success:true,result:{response:"partial",finish_reason:"length",usage:{prompt_tokens:42,completion_tokens:200}}}],
 ["deepseek",{AMD_API_KEY:"rc-test-only-not-real",AMD_FREE_TIER_CONFIRMED:"true"},{model:"self-dploy/DeepSeek-V4.1-Flash",choices:[{message:{content:"partial"},finish_reason:"length"}],usage:{prompt_tokens:42,completion_tokens:200}}],
 ["doubao",{ARK_API_KEY:"dummy-not-real-key",ARK_FREE_ONLY_CONFIRMED:"true"},{model:"coze-2-2-turbo-261215",status:"incomplete",incomplete_details:{reason:"max_output_tokens"},output:[{type:"reasoning",content:[{text:"hidden"}]},{type:"message",role:"assistant",content:[{type:"output_text",text:"partial"}]}],usage:{input_tokens:42,output_tokens:200}}]
 ];
 for(const [model,env,body] of cases){
   let count=0;const response=await call({model,prompt:"synthetic"},env,async()=>{count++;return Response.json(body)});
   const value=await result(response);assert.equal(count,1,model);assert.equal(value.answer,"partial",model);assert.equal(value.truncated,true,model);assert.equal(value.usage.outputTokens,200,model);
   assert.equal(reportedCompletionMetadata(response)?.usage?.inputTokens,42,model);assert.ok(!JSON.stringify(value).includes("hidden"));
 }
});
test("wrong direct Groq and Ark model fail without returning provider response content",async()=>{
 let count=0;
 const env={GROQ_API_KEY:"dummy-groq-key-only",GROQ_FREE_TIER_CONFIRMED:"true"};
 const mock=async()=>{count++;return Response.json({model:"other",choices:[{message:{content:"hidden wrong answer"},finish_reason:"stop"}]})};
 const r=await unwrap(await call({model:"qwen_38",prompt:"synthetic"},env,mock));assert.equal(r.isError,true);assert.match(r.content[0].text,/WRONG_MODEL/);assert.ok(!JSON.stringify(r).includes("hidden wrong answer"));assert.equal(count,1);
});
test("Google finishReason MAX_TOKENS retains real usage, never returns thought or claims completion",async()=>{
 const model="gemini-3.5-flash-lite";
 const opts={model,key:"synthetic-not-real-key",prompt:"test",fetcher:async()=>Response.json({modelVersion:model,candidates:[{content:{parts:[{text:"hidden",thought:true},{text:"visible"}]},finishReason:"MAX_TOKENS"}],usageMetadata:{promptTokenCount:42,candidatesTokenCount:10,thoughtsTokenCount:20,totalTokenCount:72}})};
 const r=await googleChat(opts);assert.equal(r.truncated,true);assert.equal(r.answer,"visible");assert.equal(r.usage.outputTokens,30);assert.ok(!JSON.stringify(r).includes("hidden"));
 const denied=await googleChat({...opts,fetcher:async()=>Response.json({modelVersion:"gemini-other",candidates:[{content:{parts:[{text:"wrong"}]},finishReason:"STOP"}]})});
 assert.match(denied.error,/WRONG_MODEL/);assert.equal(denied.answer,undefined);
 const empty=await googleChat({...opts,fetcher:async()=>Response.json({modelVersion:model,candidates:[{content:{parts:[{text:"hidden",thought:true}]},finishReason:"MAX_TOKENS"}],usageMetadata:{promptTokenCount:42,thoughtsTokenCount:20,candidatesTokenCount:0,totalTokenCount:62}})});
 assert.match(empty.error,/OUTPUT_LIMIT/);assert.equal(empty.usage.outputTokens,20);assert.equal(empty.answer,undefined);
});
test("AIHubMix Gemini media route honors upstream length status, actual tokens, one POST",async t=>{
 const {DB,close}=createDB(":memory:");t.after(close);
 const model="gemini-3.5-flash-lite",env={DB,SOLAR_PAID_ONLY:"true",AIHUBMIX_API_KEY:"sk-synthetic-test-only-hub",AIHUBMIX_CONFIRMED:"true",AIHUBMIX_VERIFIED_IDS:["gemini"]};
 let calls=0;const response=await call({model:"gemini",provider:"aihubmix",prompt:"test",allow_media:true,media:{mime_type:"application/pdf",data:btoa("%PDF-1.7 synthetic")}},env,async(url,init)=>{
   calls++;assert.match(url,/aihubmix\.com\/gemini\/v1beta\/models/);assert.equal(JSON.parse(init.body).contents[0].parts[1].inlineData.mimeType,"application/pdf");
   return Response.json({modelVersion:model,candidates:[{content:{parts:[{text:"visible fragment"}]},finishReason:"MAX_TOKENS"}],usageMetadata:{promptTokenCount:3,candidatesTokenCount:4,totalTokenCount:7}});
 });
 const value=await result(response);assert.equal(calls,1);assert.equal(value.provider,"AIHubMix");assert.equal(value.truncated,true);assert.equal(value.usage.outputTokens,4);
});
test("NIM complete SSE length is not a complete answer; Siri voice labels partial instead of flattening",async()=>{
 const model="nvidia/example",events=[{model,choices:[{delta:{content:"partial"},finish_reason:"length"}]},{model,choices:[],usage:{completion_tokens:4}}];
 const parsed=await nimStreamResult(new Response(events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join("")+"data: [DONE]\n\n"),new Set([model]));
 assert.equal(parsed.truncated,true);assert.equal(parsed.answer,"partial");
 const spoken=await siriVoiceReply("question",["main"],async()=>({answer:"partial",truncated:true}));
 assert.equal(spoken.truncated,true);assert.match(spoken.reply,/不完整/);
});
