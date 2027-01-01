import {test} from "node:test";
import assert from "node:assert/strict";
import {mcp} from "./gemini-mcp.mjs";
const invoke=async(method,params,env={},fetcher=()=>{throw new Error("unexpected network")},identity=true)=> (await mcp(new Request("https://test.invalid/mcp",{method:"POST",headers:identity?{"x-solar-verified-owner":"test"}:{},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}),{MCP_ENABLED_TIERS:"all",MCP_LEGACY_PER_MODEL_TOOLS:"true",...env},fetcher)).json();
test("discovery and list",async()=>{assert.deepEqual((await invoke("server/discover")).result.supportedVersions,["2026-07-28"]);assert.equal((await invoke("tools/list")).result.tools.length,48);});
test("status without key",async()=>{const r=await invoke("tools/call",{name:"gemini_status"});assert.equal(JSON.parse(r.result.content[0].text).ready,false);});
test("blocks calls without free confirmation",async()=>{const r=await invoke("tools/call",{name:"gemini_ask",arguments:{prompt:"hello"}},{GEMINI_API_KEY:"dummy-not-real"});assert.equal(r.result.isError,true);});
test("blocks anonymous",async()=>{const r=await invoke("tools/call",{name:"gemini_ask",arguments:{prompt:"hello"}},{GEMINI_API_KEY:"dummy-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"},undefined,false);assert.equal(r.result.isError,true);});
test("mock Gemini response",async()=>{const r=await invoke("tools/call",{name:"gemini_ask",arguments:{prompt:"hello"}},{GEMINI_API_KEY:"dummy-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"},async(url,init)=>{assert.equal(init.headers["x-goog-api-key"],"dummy-not-real");assert.ok(url.endsWith("gemini-3.5-flash-lite:generateContent"));return Response.json({candidates:[{content:{parts:[{text:"mock response"}]}}]});});assert.equal(JSON.parse(r.result.content[0].text).answer,"mock response");});
test("quota failure no retry or leakage",async()=>{let n=0;const r=await invoke("tools/call",{name:"gemini_ask",arguments:{prompt:"hi"}},{GEMINI_API_KEY:"dummy-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"},async()=>{n++;return new Response("dummy-not-real",{status:429});});assert.equal(n,1);assert.equal(r.result.isError,true);assert.ok(!JSON.stringify(r).includes("dummy-not-real"));});

test("multimodel defaults disabled",async()=>{const r=await invoke("tools/call",{name:"models_status"});const status=JSON.parse(r.result.content[0].text);assert.ok(!status.deepseek.ready&&!status.doubao.ready);});
const amdEnv={AMD_API_KEY:"rc-test-only-not-real",AMD_FREE_TIER_CONFIRMED:"true"};
const deepCall={name:"deepseek_ask",arguments:{prompt:"test"}};
test("AMD requires confirmed own key and owner; old OpenRouter flags never enable DeepSeek",async()=>{
 for(const env of [{OPENROUTER_API_KEY:"dummy-not-real",DEEPSEEK_FREE_CONFIRMED:"true"},{AMD_API_KEY:amdEnv.AMD_API_KEY},{...amdEnv,AMD_API_KEY:"invalid-key"}]){
  let n=0;const r=await invoke("tools/call",deepCall,env,()=>{n++;throw Error("unexpected network")});assert.equal(n,0);assert.equal(r.result.isError,true);
 }
 const r=await invoke("tools/call",deepCall,amdEnv,undefined,false);assert.equal(r.result.isError,true);
});
test("AMD pinned direct model, no tools, zero cost, strict response model",async()=>{
 let n=0;const r=await invoke("tools/call",deepCall,amdEnv,async(url,init)=>{
 n++;assert.equal(url,"https://developer.amd.com.cn/radeon/api/v1/chat/completions");assert.equal(init.headers.Authorization,"Bearer "+amdEnv.AMD_API_KEY);assert.equal(init.redirect,"manual");
 assert.deepEqual(JSON.parse(init.body),{model:"DeepSeek-V4.1-Flash",messages:[{role:"user",content:"test"}],max_tokens:1024,reasoning_effort:"none",stream:false});
 return Response.json({model:"self-dploy/DeepSeek-V4.1-Flash",choices:[{message:{content:"MCP_OK"}}],usage:{prompt_tokens:4,completion_tokens:2}})
 });assert.equal(n,1);const d=JSON.parse(r.result.content[0].text);assert.equal(d.answer,"MCP_OK");assert.deepEqual(d.usage,{inputTokens:4,outputTokens:2,costUSD:0});assert.equal(d.provider,"AMD Radeon Cloud");assert.equal(d.reportedModel,"self-dploy/DeepSeek-V4.1-Flash");
});
test("AMD refuses wrong model, 429 and error without retry or leaking key",async()=>{
 for(const f of [()=>new Response(amdEnv.AMD_API_KEY,{status:429}),()=>Response.json({model:"other",choices:[{message:{content:"wrong"}}]}),()=>Response.json({error:amdEnv.AMD_API_KEY})]){
 let n=0;const r=await invoke("tools/call",deepCall,amdEnv,async()=>{n++;return f()});assert.equal(n,1);assert.equal(r.result.isError,true);assert.ok(!JSON.stringify(r).includes(amdEnv.AMD_API_KEY));
 }
});
test("Doubao refuses missing confirmation",async()=>{const r=await invoke("tools/call",{name:"doubao_ask",arguments:{prompt:"test"}},{ARK_API_KEY:"dummy-not-real",ARK_MODEL:"doubao-test"});assert.equal(r.result.isError,true);});
test("Ark Responses request is pinned and fee features disabled",async()=>{const r=await invoke("tools/call",{name:"doubao_ask",arguments:{prompt:"test"}},{ARK_API_KEY:"dummy-not-real",ARK_MODEL:"do-not-use-this",ARK_FREE_ONLY_CONFIRMED:"true"},async(url,init)=>{assert.equal(url,"https://ark.cn-beijing.volces.com/api/v3/responses");assert.equal(init.headers.Authorization,"Bearer dummy-not-real");assert.deepEqual(JSON.parse(init.body),{model:"coze-2-2-turbo-261215",input:[{role:"user",content:[{type:"input_text",text:"test"}]}],max_output_tokens:1024,stream:false,store:false,caching:{type:"disabled"},tools:[]});return Response.json({output:[{type:"reasoning",content:[{type:"reasoning_text",text:"private"}]},{type:"message",role:"assistant",content:[{type:"output_text",text:"mock coze"}]}],usage:{input_tokens:2,output_tokens:3}});});const result=JSON.parse(r.result.content[0].text);assert.equal(result.answer,"mock coze");assert.deepEqual(result.usage,{inputTokens:2,outputTokens:3});});
test("Ark 429 stops without retry or returning credentials",async()=>{let calls=0;const r=await invoke("tools/call",{name:"doubao_ask",arguments:{prompt:"test"}},{ARK_API_KEY:"dummy-not-real",ARK_FREE_ONLY_CONFIRMED:"true"},async()=>{calls++;return new Response("dummy-not-real",{status:429});});assert.equal(calls,1);assert.equal(r.result.isError,true);assert.ok(!JSON.stringify(r).includes("dummy-not-real"));});
test("Ark missing key blocks requests",async()=>{const r=await invoke("tools/call",{name:"doubao_ask",arguments:{prompt:"test"}},{ARK_FREE_ONLY_CONFIRMED:"true"});assert.equal(r.result.isError,true);});
test("Ark anonymous request blocked",async()=>{const r=await invoke("tools/call",{name:"doubao_ask",arguments:{prompt:"test"}},{ARK_API_KEY:"dummy-not-real",ARK_FREE_ONLY_CONFIRMED:"true"},undefined,false);assert.equal(r.result.isError,true);});

test("confirmed Ark hard-limit enables only the pinned model and reports actual protection",async()=>{const env={ARK_API_KEY:"dummy-not-real",ARK_LIMIT_400000_CONFIRMED:"true"};const st=JSON.parse((await invoke("tools/call",{name:"models_status"},env)).result.content[0].text);assert.equal(st.doubao.ready,true);assert.equal(st.doubao.liveQuotaProbe,false);assert.ok(st.doubao.protection.includes("非安心体验模式"));const r=await invoke("tools/call",{name:"doubao_ask",arguments:{prompt:"test"}},env,async(url,init)=>{assert.equal(JSON.parse(init.body).model,"coze-2-2-turbo-261215");return Response.json({output:[{type:"message",role:"assistant",content:[{type:"output_text",text:"ok"}]}]});});assert.equal(JSON.parse(r.result.content[0].text).answer,"ok");});

const extraEnv={OPENROUTER_API_KEY:"dummy-not-real",OPENROUTER_EXPANDED_FREE_CONFIRMED:"true",NVIDIA_TRIAL_TERMS_CONFIRMED:"true"};
const models={
 nemotron_ultra:"nvidia/nemotron-3-ultra-550b-a55b:free",
 nemotron_lightning:"nvidia/nemotron-3.5-lightning:free",
 nemotron_super_vl:"nvidia/nemotron-3.5-super-vl:free",
 glm_53:"z-ai/glm-5.3:free",
 intellect_4:"prime-intellect/intellect-4:free",
 particle_1:"particle-ai/particle-1:free",
 flint_11:"recursive/flint-v1.1:free",
 liquid_lfm3:"liquid/lfm-3-1.7b:free",
 nemotron_nano_omni:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
};
for(const [name,model] of Object.entries(models)){
 test(name+" checks zero credit + current pricing, then calls pinned free model",async()=>{
 let calls=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},extraEnv,async(url,init)=>{
 calls++;if(calls===1){assert.equal(url,"https://openrouter.ai/api/v1/key");return Response.json({data:{limit:0,limit_remaining:0}})}
 if(calls===2){assert.equal(url,"https://openrouter.ai/api/v1/models");assert.ok(!init.headers);return Response.json({data:[{id:model,pricing:{prompt:"0",completion:"0",request:"0"}}]})}
 if(calls===3){assert.equal(url,"https://openrouter.ai/api/v1/models/"+model+"/endpoints");return Response.json({data:{endpoints:[{pricing:{prompt:"0",completion:"0",discount:0},status:0,uptime_last_30m:100}]}})}
 assert.equal(url,"https://openrouter.ai/api/v1/chat/completions");const payload=JSON.parse(init.body);
 assert.equal(payload.model,model);assert.equal(payload.provider.allow_fallbacks,false);assert.deepEqual(payload.provider.max_price,{prompt:0,completion:0,request:0,image:0});assert.equal(payload.tools,undefined);assert.equal(payload.plugins,undefined);
 return Response.json({model,choices:[{message:{content:"ok"},finish_reason:"stop"}],usage:{cost:0,prompt_tokens:4,completion_tokens:2}})
 });assert.equal(calls,4);assert.equal(JSON.parse(r.result.content[0].text).answer,"ok");assert.equal(JSON.parse(r.result.content[0].text).usage.costUSD,0)
 })
}
test("missing terms blocks NVIDIA external requests",async()=>{let n=0;const r=await invoke("tools/call",{name:"nemotron_ultra_ask",arguments:{prompt:"test"}},{...extraEnv,NVIDIA_TRIAL_TERMS_CONFIRMED:"false"},()=>{n++;throw 1});assert.equal(r.result.isError,true);assert.equal(n,0)});
test("paid key blocks before inference",async()=>{let n=0;const r=await invoke("tools/call",{name:"glm_53_ask",arguments:{prompt:"test"}},extraEnv,async()=>{n++;return Response.json({data:{limit:1,limit_remaining:1}})});assert.equal(r.result.isError,true);assert.equal(n,1)});
for(const pricing of [{prompt:"0.01",completion:"0"},{prompt:"0",completion:"0.001"},{prompt:"0",completion:"0",request:"0.1"},{prompt:"0",completion:"0",overrides:[{x:1}]},{}]){
 test("blocks missing or paid pricing "+JSON.stringify(pricing),async()=>{let n=0;const r=await invoke("tools/call",{name:"glm_53_ask",arguments:{prompt:"test"}},extraEnv,async()=>{n++;return Response.json(n===1?{data:{limit:0,limit_remaining:0}}:{data:[{id:models.glm_53,pricing}]})});assert.equal(r.result.isError,true);assert.equal(n,2)})
}
test("unlisted free model does not substitute",async()=>{let n=0;const r=await invoke("tools/call",{name:"intellect_4_ask",arguments:{prompt:"test"}},extraEnv,async()=>{n++;return Response.json(n===1?{data:{limit:0,limit_remaining:0}}:{data:[{id:"some/other:free",pricing:{prompt:"0",completion:"0"}}]})});assert.equal(r.result.isError,true);assert.equal(n,2)});
test("inference fails once, no fallback and no credentials leaked",async()=>{let n=0;const r=await invoke("tools/call",{name:"intellect_4_ask",arguments:{prompt:"test"}},extraEnv,async()=>{n++;if(n===1)return Response.json({data:{limit:0,limit_remaining:0}});if(n===2)return Response.json({data:[{id:models.intellect_4,pricing:{prompt:"0",completion:"0"}}]});if(n===3)return Response.json({data:{endpoints:[{pricing:{prompt:"0",completion:"0"},status:0}]}});return new Response("dummy-not-real",{status:429})});assert.equal(r.result.isError,true);assert.equal(n,4);assert.ok(!JSON.stringify(r).includes("dummy-not-real"))});

for(const [name,model] of [["gemma_26","gemma-4-26b-a4b-it"]]){
 test(name+" uses only confirmed free Google project",async()=>{let n=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},{GEMINI_API_KEY:"dummy-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"},async(url,init)=>{n++;assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent");assert.equal(init.headers["x-goog-api-key"],"dummy-not-real");assert.equal(JSON.parse(init.body).tools,undefined);return Response.json({candidates:[{content:{parts:[{text:"ok"}]}}]})});assert.equal(n,1);assert.equal(JSON.parse(r.result.content[0].text).model,model)})
 test(name+" blocks if Google free project not confirmed",async()=>{let n=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},{GEMINI_API_KEY:"dummy-not-real"},async()=>{n++;throw 1});assert.equal(n,0);assert.equal(r.result.isError,true)})
}
test("down provider is blocked before generation",async()=>{let n=0;const r=await invoke("tools/call",{name:"nemotron_ultra_ask",arguments:{prompt:"test"}},extraEnv,async()=>{n++;return Response.json(n===1?{data:{limit:0,limit_remaining:0}}:n===2?{data:[{id:models.nemotron_ultra,pricing:{prompt:"0",completion:"0"}}]}:{data:{endpoints:[{pricing:{prompt:"0",completion:"0"},status:-5,uptime_last_30m:0}]}})});assert.equal(n,3);assert.equal(r.result.isError,true);assert.ok(r.result.content[0].text.includes("没有健康"))});
test("daily quota guards before generation",async()=>{let n=0;const r=await invoke("tools/call",{name:"glm_53_ask",arguments:{prompt:"test"}},extraEnv,async()=>{n++;return Response.json({data:{limit:0,limit_remaining:0,free_model_daily_requests:{remaining:0}}})});assert.equal(n,1);assert.equal(r.result.isError,true);assert.ok(r.result.content[0].text.includes("今日免费请求已用尽"))});
test("live free status exposes budget metadata, never prompts or keys",async()=>{let n=0;const r=await invoke("tools/call",{name:"free_models_status"},extraEnv,async(url,init)=>{n++;assert.ok(!init.body);return Response.json(n===1?{data:{label:"dummy-not-real",limit:0,limit_remaining:0,usage:0,free_model_daily_requests:{used:2,limit:50,remaining:48}}}:{data:[{id:models.glm_53,pricing:{prompt:"0",completion:"0"}}]})});assert.equal(n,2);const result=JSON.parse(r.result.content[0].text);assert.equal(result.dailyFreeRequests.remaining,48);assert.ok(result.zeroDollarLimit);assert.ok(!JSON.stringify(r).includes("dummy-not-real"))});

for(const [name,model,provider] of [
 ["qwen_38","qwen/qwen3.8-27b","GROQ"],
 ["gpt_oss_120b","openai/gpt-oss-120b","GROQ"],
 ["gpt_oss_20b","openai/gpt-oss-20b","GROQ"]
]){
 test(name+" uses confirmed direct free account and pinned model",async()=>{let n=0;const env={[provider+"_API_KEY"]:"dummy-not-real",[provider+"_FREE_TIER_CONFIRMED"]:"true"};const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},env,async(url,init)=>{n++;assert.equal(url,provider==="ZAI"?"https://api.z.ai/api/paas/v4/chat/completions":"https://api.groq.com/openai/v1/chat/completions");const payload=JSON.parse(init.body);assert.equal(payload.model,model);assert.equal(payload.tools,undefined);assert.equal(payload.plugins,undefined);assert.equal(init.headers.Authorization,"Bearer dummy-not-real");return Response.json({choices:[{message:{content:"ok"}}],usage:{prompt_tokens:2,completion_tokens:3}})});assert.equal(n,1);assert.equal(JSON.parse(r.result.content[0].text).model,model)})
 test(name+" refuses unconfirmed tier",async()=>{let n=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},{[provider+"_API_KEY"]:"dummy-not-real"},async()=>{n++;throw 1});assert.equal(r.result.isError,true);assert.equal(n,0)})
}

const cfTestEnv={CLOUDFLARE_ACCOUNT_ID:"00000000000000000000000000000000",CLOUDFLARE_API_TOKEN:"mock-token-never-real-0000000000",CLOUDFLARE_FREE_TIER_CONFIRMED:"true"};
for(const [name,model] of [["cf_llama_33","@cf/meta/llama-3.3-70b-instruct-fp8-fast"],["cf_mistral_small","@cf/mistralai/mistral-small-3.1-24b-instruct"],["cf_qwen_coder","@cf/qwen/qwen2.5-coder-32b-instruct"],["glm_47_flash","@cf/zai-org/glm-4.7-flash"]]){
 test(name+" uses pinned direct Cloudflare model",async()=>{const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},cfTestEnv,async(url,init)=>{assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+cfTestEnv.CLOUDFLARE_ACCOUNT_ID+"/ai/run/"+model);assert.equal(init.headers.Authorization,"Bearer "+cfTestEnv.CLOUDFLARE_API_TOKEN);assert.deepEqual(JSON.parse(init.body),{messages:[{role:"user",content:"test"}],stream:false,max_tokens:1024});assert.equal(init.redirect,"manual");return Response.json({success:true,result:{response:"MCP_OK",usage:{prompt_tokens:3,completion_tokens:4,cost_usd:0}}})});assert.equal(JSON.parse(r.result.content[0].text).answer,"MCP_OK");});
 test(name+" stops without free confirmation or valid account",async()=>{for(const env of [{...cfTestEnv,CLOUDFLARE_FREE_TIER_CONFIRMED:"false"},{...cfTestEnv,CLOUDFLARE_ACCOUNT_ID:"../../abc"}]){const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},env,()=>{throw Error("unexpected network")});assert.equal(r.result.isError,true)}});
}
test("Cloudflare 429 no retry or paid fallback",async()=>{let requests=0;const r=await invoke("tools/call",{name:"cf_llama_33_ask",arguments:{prompt:"test"}},cfTestEnv,async()=>{requests++;return new Response("private upstream details",{status:429})});assert.equal(requests,1);assert.equal(r.result.isError,true);assert.ok(!JSON.stringify(r).includes("private upstream details"));});

for(const [name,model,extra] of [["gemma_4","Gemma-4-31B-IT",{}],["amd_glm_53_flash","GLM-5.3-Flash",{reasoning_effort:"low"}]]){
 test(name+" uses pinned AMD model with its own parameters, zero cost and no paid fallback",async()=>{
 let count=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},amdEnv,async(url,init)=>{
 count++;assert.equal(url,"https://developer.amd.com.cn/radeon/api/v1/chat/completions");assert.equal(init.headers.Authorization,"Bearer "+amdEnv.AMD_API_KEY);assert.equal(init.redirect,"manual");assert.deepEqual(JSON.parse(init.body),{model,messages:[{role:"user",content:"test"}],max_tokens:name==="amd_glm_53_flash"?2048:1024,...extra,stream:false});
 return Response.json({model:"self-dploy/"+model,choices:[{message:{content:"MCP_OK"}}],usage:{prompt_tokens:4,completion_tokens:2}});
 });assert.equal(count,1);assert.equal(JSON.parse(r.result.content[0].text).model,model);assert.equal(JSON.parse(r.result.content[0].text).usage.costUSD,0);
 });
 test(name+" requires AMD consent and does not accept another model",async()=>{
 let count=0;const params={name:name+"_ask",arguments:{prompt:"test"}};
 assert.ok((await invoke("tools/call",params,{AMD_API_KEY:amdEnv.AMD_API_KEY},()=>{count++;throw 1})).result.isError);assert.equal(count,0);
 assert.ok((await invoke("tools/call",params,amdEnv,async()=>Response.json({model:"DeepSeek-V4.1-Flash",choices:[{message:{content:"ok"}}]}))).result.isError);
 });
}

const nimEnv={NVIDIA_API_KEY:"nvapi-test-only-not-real-key",NVIDIA_DIRECT_FREE_CONFIRMED:"true"};
for(const [name,model] of [
 ["nim_minimax_m31","minimaxai/minimax-m3.1-flash"],
 ["nim_step5","stepfun-ai/step-5-preview"],
 ["nim_inkling_small","thinkingmachines/inkling-2-small"],
 ["nim_inkling_mini","thinkingmachines/inkling-2-mini"],
 ["nim_bolt","nvidia/nemotron-3.5-bolt-e4b"],
 ["nim_ultra","nvidia/nemotron-3-ultra-550b-a55b"],
 ["nim_lightning","nvidia/nemotron-3.5-lightning-30b-a3b"],
 ["nim_super_vl","nvidia/nemotron-3.5-super-vl-120b-a12b"],
 ["nim_nano_omni","nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"]
]){
 test(name+" pinned official developer endpoint and model; no fallback or tools",async()=>{
  let n=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},nimEnv,async(url,init)=>{
   n++;assert.equal(url,"https://integrate.api.nvidia.com/v1/chat/completions");assert.equal(init.headers.Authorization,"Bearer "+nimEnv.NVIDIA_API_KEY);assert.equal(init.redirect,"manual");
   const body=JSON.parse(init.body),streaming=["nim_minimax_m31","nim_step5","nim_inkling_small","nim_bolt","nim_super_vl"].includes(name);
   assert.equal(body.model,name==="nim_bolt"?"stg/"+model:model);assert.equal(body.tools,undefined);assert.equal(body.stream,streaming);
   assert.equal(body.max_tokens,["nim_minimax_m31","nim_step5"].includes(name)?4096:2048);
   if(streaming){
    assert.equal(init.headers.Accept,"text/event-stream");assert.deepEqual(body.stream_options,name==="nim_step5"?undefined:{include_usage:true});
    if(name==="nim_inkling_small")assert.equal(body.reasoning_effort,"low");
    if(name==="nim_super_vl")assert.equal(body.reasoning_effort,"none");
    return new Response([JSON.stringify({model,choices:[{index:0,delta:{reasoning_content:"NOT THE ANSWER"}}]}),JSON.stringify({model,choices:[{index:0,delta:{content:"MCP_OK"},finish_reason:"stop"}]}),JSON.stringify({model,choices:[],usage:{prompt_tokens:2,completion_tokens:3}}),"[DONE]"].map(x=>"data: "+x+"\n\n").join(""),{headers:{"Content-Type":"text/event-stream"}});
   }
   return Response.json({model,choices:[{message:{content:"MCP_OK"},finish_reason:"stop"}],usage:{prompt_tokens:2,completion_tokens:3}});
  });assert.equal(n,1);assert.equal(JSON.parse(r.result.content[0].text).answer,"MCP_OK");
 });
}
test("NIM isolated confirmation, invalid key and anonymous identity never dispatch",async()=>{
 const params={name:"nim_bolt_ask",arguments:{prompt:"test"}};let n=0;const f=()=>{n++;throw Error("unexpected")};
 for(const env of [{NVIDIA_API_KEY:nimEnv.NVIDIA_API_KEY,NVIDIA_TRIAL_TERMS_CONFIRMED:"true"},{NVIDIA_DIRECT_FREE_CONFIRMED:"true",NVIDIA_API_KEY:"wrong-key"},{}])
  assert.ok((await invoke("tools/call",params,env,f)).result.isError);
 assert.ok((await invoke("tools/call",params,nimEnv,f,false)).result.isError);assert.equal(n,0);
});
test("NIM mismatched model, empty answer, 429 and error object stop without retry or key leakage",async()=>{
 const p={name:"nim_bolt_ask",arguments:{prompt:"test"}};
 for(const f of [()=>new Response(nimEnv.NVIDIA_API_KEY,{status:429}),()=>Response.json({model:"another",choices:[{message:{content:"ok"}}]}),()=>Response.json({model:"nvidia/nemotron-3.5-bolt-e4b",choices:[{message:{content:""}}]}),()=>Response.json({error:nimEnv.NVIDIA_API_KEY})]){
  let n=0;const r=await invoke("tools/call",p,nimEnv,()=>{n++;return f()});assert.equal(n,1);assert.ok(r.result.isError);assert.ok(!JSON.stringify(r).includes(nimEnv.NVIDIA_API_KEY));
 }
});

for(const [name,model,effort,max] of [
 ["amd_qwen4","Qwen4-35B-A3B","none",1024],
 ["amd_qwen_flash","Qwen3.8-Flash-Next","none",1024],
 ["amd_mimo","MiMo-V2.6-Flash","low",4096],
 ["amd_hy","Hy4.1-flash","none",1024],
 ["amd_muse","Muse-Glimmer-1.5-30B","low",4096]
]){
 test(name+" validates current AMD free catalog, pins model and effort",async()=>{
  let n=0;const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},amdEnv,async(url,init)=>{
   n++;assert.equal(init.headers.Authorization,"Bearer "+amdEnv.AMD_API_KEY);assert.equal(init.redirect,"manual");
   if(n===1){assert.equal(url,"https://developer.amd.com.cn/radeon/api/v1/models");assert.equal(init.body,undefined);return Response.json({data:[{id:model,free:false,pricing:{prompt:"0.000000035",completion:"0.00000007"},architecture:{input_modalities:["text"],output_modalities:["text"]}}]})}
   if(n===2){assert.equal(url,"https://developer.amd.com.cn/radeon/api/v1/usage?include_recent=false");assert.equal(init.body,undefined);return Response.json({daily_cost_limit_usd:10,daily_cost_remaining_usd:9,daily_cost_used_usd:1,daily_reset_timezone:"Asia/Shanghai"})}
   assert.equal(url,"https://developer.amd.com.cn/radeon/api/v1/chat/completions");assert.deepEqual(JSON.parse(init.body),{model,messages:[{role:"user",content:"test"}],max_tokens:max,reasoning_effort:effort,stream:false});
   return Response.json({model:(name==="amd_qwen_flash"?"amd/":"self-dploy/")+model,choices:[{message:{content:"MCP_OK"}}],usage:{prompt_tokens:11,completion_tokens:4}});
  });assert.equal(n,3);assert.equal(JSON.parse(r.result.content[0].text).answer,"MCP_OK");
 });
}
test("AMD new models refuse absent/free-false/invalid catalog before inference without retry",async()=>{
 for(const data of [[],[{id:"Qwen4-35B-A3B",free:false,architecture:{input_modalities:["text"],output_modalities:["text"]}}],[{id:"Qwen4-35B-A3B",free:true}]]){
 let n=0;const r=await invoke("tools/call",{name:"amd_qwen4_ask",arguments:{prompt:"test"}},amdEnv,async(url)=>{n++;assert.ok(url.endsWith("/models"));return Response.json({data})});assert.equal(n,1);assert.equal(r.result.isError,true);
 }
});
for(const [name,model] of [["gemini_helium","gemini-helium"],["gemini_hydrogen","gemini-4-hydrogen"]]){
 test(name+" calls verified free Google project with LOW thinking, no tools",async()=>{
 const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},{GEMINI_API_KEY:"dummy-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"},async(url,init)=>{
  assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent");
  assert.equal(init.redirect,"manual");assert.deepEqual(JSON.parse(init.body),{contents:[{role:"user",parts:[{text:"test"}]}],generationConfig:{maxOutputTokens:2048,thinkingConfig:{thinkingLevel:"LOW"}}});
  return Response.json({candidates:[{content:{parts:[{text:"thinking",thought:true},{text:"MCP_OK"}]}}],usageMetadata:{promptTokenCount:3,candidatesTokenCount:4}});
 });assert.equal(JSON.parse(r.result.content[0].text).answer,"MCP_OK");
 });
}
for(const [name,model] of [["cf_llama4","@cf/meta/llama-4-scout-17b-16e-instruct"],["cf_granite","@cf/ibm-granite/granite-4.0-h-micro"]]){
 test(name+" uses existing confirmed Cloudflare scoped free account",async()=>{
 const r=await invoke("tools/call",{name:name+"_ask",arguments:{prompt:"test"}},cfTestEnv,async(url,init)=>{
 assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+cfTestEnv.CLOUDFLARE_ACCOUNT_ID+"/ai/run/"+model);assert.equal(init.redirect,"manual");assert.equal(JSON.parse(init.body).tools,undefined);
 return Response.json({success:true,result:{response:"MCP_OK",usage:{prompt_tokens:3,completion_tokens:4,cost_usd:0}}});});assert.equal(JSON.parse(r.result.content[0].text).answer,"MCP_OK");
 });
}
test("read-only free status reports only safe pinned AMD catalog flags, never inference",async()=>{
 const env={...amdEnv,OPENROUTER_API_KEY:"dummy-not-real",OPENROUTER_EXPANDED_FREE_CONFIRMED:"true"};let n=0;
 const result=await invoke("tools/call",{name:"free_models_status"},env,async(url,init)=>{
 n++;assert.notEqual(init?.method,"POST");if(url.endsWith("/api/v1/key"))return Response.json({data:{limit:0,limit_remaining:0,usage:0}});
 if(url==="https://openrouter.ai/api/v1/models")return Response.json({data:[]});
 if(url.endsWith("/usage?include_recent=false"))return Response.json({daily_cost_limit_usd:10,daily_cost_remaining_usd:9,daily_cost_used_usd:1,daily_reset_timezone:"Asia/Shanghai"});
 assert.equal(url,"https://developer.amd.com.cn/radeon/api/v1/models");
 return Response.json({data:[{id:"self-dploy/Qwen4-35B-A3B",free:true,architecture:{input_modalities:["text"],output_modalities:["text"]},description:"PRIVATE_UPSTREAM_VALUE"}]});
 });
 assert.equal(n,4);const d=JSON.parse(result.result.content[0].text);assert.equal(d.amdCatalog.quota.remainingPoints,9);assert.deepEqual(d.amdCatalog.entries.find(x=>x.model==="Qwen4-35B-A3B"),{model:"Qwen4-35B-A3B",listed:true,exactId:false,freeFlag:true,inputText:true,outputText:true});assert.ok(!JSON.stringify(result).includes("PRIVATE_UPSTREAM_VALUE"));
});

test("AMD daily point quota exhausted or unknown blocks inference",async()=>{
 for(const quota of [{daily_cost_limit_usd:10,daily_cost_remaining_usd:0,daily_cost_used_usd:10,daily_reset_timezone:"Asia/Shanghai"},{daily_cost_limit_usd:10,daily_cost_remaining_usd:9,daily_cost_used_usd:1,daily_reset_timezone:"unknown"},{}]){
 let n=0;const r=await invoke("tools/call",{name:"amd_qwen4_ask",arguments:{prompt:"test"}},amdEnv,async url=>{n++;if(url.endsWith("/models"))return Response.json({data:[{id:"Qwen4-35B-A3B",free:false,pricing:{prompt:"0.000000035",completion:"0.00000007"},architecture:{input_modalities:["text"],output_modalities:["text"]}}]});assert.ok(url.endsWith("/usage?include_recent=false"));return Response.json(quota)});
 assert.equal(n,2);assert.equal(r.result.isError,true);
 }
});

test("AMD only accepts alternate reported IDs mapped to selected model in official catalog",async()=>{
 for(const same of [true,false]){
 let n=0;const r=await invoke("tools/call",{name:"amd_qwen_flash_ask",arguments:{prompt:"test"}},amdEnv,async url=>{n++;if(url.endsWith("/models"))return Response.json({data:[{id:"Qwen3.8-Flash-Next",free:false,pricing:{prompt:"0.000000035",completion:"0.00000007"},architecture:{input_modalities:["text"],output_modalities:["text"]},providers:[{externalId:"self-dploy/Qwen3.8-Flash-Next-1129"}]}]});if(url.endsWith("/usage?include_recent=false"))return Response.json({daily_cost_limit_usd:5,daily_cost_remaining_usd:4,daily_cost_used_usd:1,daily_reset_timezone:"Asia/Shanghai"});return Response.json({model:same?"self-dploy/Qwen3.8-Flash-Next-1129":"Qwen4-35B-A3B",choices:[{message:{content:"ok"}}]})});
 assert.equal(n,3);assert.equal(!!r.result.isError,!same);
 }
});
const orcaId="deepseek/deepseek-v4.1-flash-1214-free",orcaEnv={ORCAROUTER_API_KEY:"synthetic-orca-key",ORCAROUTER_FREE_TIER_CONFIRMED:"true"};
const orcaCall={name:"ask_model",arguments:{model:"orca_deepseek",provider:"orcarouter",prompt:"Synthetic test"}};
test("Orca requires confirmed credentials and exact zero-request catalog, never sends prompts or key in preflight",async()=>{
 const requests=[];
 const result=await invoke("tools/call",orcaCall,orcaEnv,async(url,init)=>{
  requests.push(url);assert.equal(init.redirect,"manual");
  if(url.endsWith("/v1/models")){assert.equal(init.headers,undefined);assert.equal(init.body,undefined);return Response.json({data:[{id:orcaId,pricing:{request:"0.000000"}}]});}
  assert.equal(url,"https://api.orcarouter.ai/v1/chat/completions");assert.equal(init.headers.Authorization,"Bearer "+orcaEnv.ORCAROUTER_API_KEY);assert.equal(init.headers["X-OrcaRouter-Include-Cost"],"true");
  const body=JSON.parse(init.body);assert.deepEqual(body,{model:orcaId,messages:[{role:"user",content:"Synthetic test"}],max_tokens:1024,stream:false});
  return Response.json({model:orcaId,choices:[{message:{content:"OK"}}],usage:{prompt_tokens:3,completion_tokens:4,cost_usd:0}});
 });
 assert.equal(JSON.parse(result.result.content[0].text).answer,"OK");assert.equal(requests.length,2);
 for(const pricing of [{request:"0.001"},{request:0,prompt:0},{request:""},{request:null},undefined]){
  let calls=0;const denied=await invoke("tools/call",orcaCall,orcaEnv,async()=>{calls++;return Response.json({data:[{id:orcaId,pricing}]})});
  assert.equal(calls,1);assert.equal(denied.result.isError,true);
 }
 let n=0;const blocked=await invoke("tools/call",orcaCall,{ORCAROUTER_API_KEY:orcaEnv.ORCAROUTER_API_KEY},()=>{n++;throw Error()});assert.equal(n,0);assert.equal(blocked.result.isError,true);
});
test("Orca never retries or leaks upstream errors; mismatched model is rejected",async()=>{
 for(const reply of [()=>new Response(orcaEnv.ORCAROUTER_API_KEY,{status:429}),()=>Response.json({model:orcaId.replace("-free",""),choices:[{message:{content:"unexpected"}}]}),()=>Response.json({model:orcaId,usage:{cost_usd:0.01},choices:[{message:{content:"unexpected"}}]}),()=>Response.json({model:"unrelated/model",usage:{cost_usd:0},choices:[{message:{content:"unexpected"}}]}),()=>Response.json({model:orcaId,usage:{cost_usd:0},choices:[{message:{content:"unexpected"}}]},{headers:{"X-Orca-Fallback-Level":"1"}})]){
  let n=0;const r=await invoke("tools/call",orcaCall,orcaEnv,async()=>++n===1?Response.json({data:[{id:orcaId,pricing:{request:0}}]}):reply());
  assert.equal(n,2);assert.equal(r.result.isError,true);assert.ok(!JSON.stringify(r).includes(orcaEnv.ORCAROUTER_API_KEY));
 }
});

test("Orca accepts only the matching upstream identity with explicit zero cost",async()=>{
 for(const id of [orcaId,orcaId.replace("-free",""),orcaId.split("/").at(-1),orcaId.split("/").at(-1).replace("-free","")]){
 let n=0;const r=await invoke("tools/call",orcaCall,orcaEnv,async()=>++n===1?Response.json({data:[{id:orcaId,pricing:{request:0}}]}):Response.json({model:id,usage:{cost_usd:0},choices:[{message:{content:"OK"}}]}));
 assert.equal(n,2);assert.equal(JSON.parse(r.result.content[0].text).answer,"OK");
 }
});

test("NIM streaming rejects wrong model, truncated stream and reasoning-only results; no retries",async()=>{
 const model="thinkingmachines/inkling-2-small",p={name:"nim_inkling_small_ask",arguments:{prompt:"test"}};
 const line=x=>"data: "+JSON.stringify(x)+"\n\n";
 const valid={model,choices:[{delta:{content:"OK"},finish_reason:"stop"}]};
 for(const frames of [line({...valid,model:"unknown"})+"data: [DONE]\n\n",line(valid),line({model,choices:[{delta:{reasoning_content:"private reasoning"},finish_reason:"stop"}]})+"data: [DONE]\n\n"]){
  let n=0;const r=await invoke("tools/call",p,nimEnv,()=>{n++;return new Response(frames,{headers:{"Content-Type":"text/event-stream"}})});
  assert.equal(n,1);assert.ok(r.result.isError);assert.ok(!JSON.stringify(r).includes("private reasoning"));
 }
});
test("SiliconFlow requires opt-in and pins the free model without retries",async()=>{
 const env={SILICONFLOW_API_KEY:"sk-fakeOnly123456789"};
 let calls=0;
 const ask=()=>invoke("tools/call",{name:"sf_qwen3_8b_ask",arguments:{prompt:"test"}},env,async(url,options)=>{
  calls++;
  assert.equal(url,"https://api.siliconflow.cn/v1/chat/completions");
  assert.equal(JSON.parse(options.body).model,"Qwen/Qwen3-8B");
  assert.equal(options.redirect,"error");
  return calls===1?Response.json({model:"Qwen/Qwen3-8B",choices:[{message:{content:"ok"}}]}):new Response(env.SILICONFLOW_API_KEY,{status:429});
 });
 assert.equal((await ask()).result.isError,true);
 assert.equal(calls,0);
 env.SILICONFLOW_FREE_CONFIRMED="true";
 assert.match(JSON.stringify(await ask()),/SiliconFlow/);
 const failure=await ask();
 assert.equal(failure.result.isError,true);
 assert.equal(JSON.stringify(failure).includes(env.SILICONFLOW_API_KEY),false);
 assert.equal(calls,2);
});

test("modern MCP metadata, version mismatch and notification do not dispatch inference",async()=>{
 let calls=0;const env={GEMINI_API_KEY:"dummy-test-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"};
 const post=(body,headers={})=>mcp(new Request("https://test.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"test",...headers},body:JSON.stringify(body)}),env,async()=>{calls++;return Response.json({candidates:[{content:{parts:[{text:"test"}]}}]})});
 const modern="2026-07-28",meta={"io.modelcontextprotocol/protocolVersion":modern,"io.modelcontextprotocol/clientCapabilities":{}};
 const request=(method,id=1,params={})=>({jsonrpc:"2.0",method,id,params:{...params,_meta:meta}});
 const discovered=(await (await post({jsonrpc:"2.0",id:1,method:"server/discover"})).json()).result;
 assert.equal(discovered.resultType,"complete");assert.equal(discovered.ttlMs,0);assert.equal(discovered.cacheScope,"private");assert.equal(discovered._meta["io.modelcontextprotocol/serverInfo"].version,"2.3.0");
 const modernList=(await (await post(request("tools/list"),{"MCP-Protocol-Version":modern,"Mcp-Method":"tools/list"})).json()).result;
 assert.equal(modernList.resultType,"complete");assert.equal(modernList.cacheScope,"private");assert.equal(modernList.tools.length,4);
 const legacyList=(await (await post({jsonrpc:"2.0",id:1,method:"tools/list"})).json()).result;
 assert.equal(legacyList.resultType,undefined);
 assert.equal((await (await post(request("tools/list"),{"MCP-Protocol-Version":"2025-11-25"})).json()).error.code,-32020);
 assert.equal((await (await post(request("tools/list"),{"MCP-Protocol-Version":modern,"Mcp-Method":"ping"})).json()).error.code,-32020);
 const unknown={...request("tools/call",2,{name:"ask_model",arguments:{model:"gemini",prompt:"synthetic"}})};
 unknown.params._meta={...meta,"io.modelcontextprotocol/protocolVersion":"2099-01-01"};
 const unsupported=(await (await post(unknown)).json()).error;assert.equal(unsupported.code,-32022);assert.ok(unsupported.data.supportedVersions.includes(modern));
 const noMeta=await (await post({jsonrpc:"2.0",id:3,method:"tools/call",params:{name:"ask_model",arguments:{model:"gemini",prompt:"synthetic"}}},{"MCP-Protocol-Version":modern})).json();assert.equal(noMeta.error.code,-32602);
 const notification={jsonrpc:"2.0",method:"tools/call",params:{name:"ask_model",arguments:{model:"gemini",prompt:"synthetic"}}};
 const ignored=await post(notification);assert.equal(ignored.status,202);assert.equal(await ignored.text(),"");assert.equal(calls,0);
 const wrongID=await (await post({...notification,id:null})).json();assert.equal(wrongID.error.code,-32600);assert.equal(calls,0);
 const valid=await (await post(request("tools/call",4,notification.params),{"MCP-Protocol-Version":modern,"Mcp-Method":"tools/call","Mcp-Name":"ask_model"})).json();
 assert.equal(valid.result.resultType,"complete");assert.equal(calls,1);
});

test("tool catalogue and offline capabilities agree in every feature combination",async()=>{
 for(const img of [false,true])for(const asyncEnabled of [false,true]){
  const env={MCP_LEGACY_PER_MODEL_TOOLS:"false",SOLAR_LOCAL_QUOTAS:"off",...(img?{SILICONFLOW_API_KEY:"sk-synthetic-not-real",SILICONFLOW_PAID_CONFIRMED:"true",SILICONFLOW_FREE_CONFIRMED:"true"}:{}),...(asyncEnabled?{SOLAR_ASYNC_JOBS:"true",SOLAR_ASYNC_ENCRYPTION_KEY:"b".repeat(64),DB:{prepare(){return {bind(){return this},all:async()=>({results:[]})}}},SOLAR_ASYNC_SCHEDULER:{schedule:async()=>{throw Error("must not schedule")}}}:{})};
  const names=(await invoke("tools/list",{},env)).result.tools;
  for(const t of names)assert.deepEqual(Object.keys(t.annotations).sort(),["destructiveHint","idempotentHint","openWorldHint","readOnlyHint"]);
  assert.equal(names.find(t=>t.name==="models_status").annotations.readOnlyHint,true);assert.equal(names.find(t=>t.name==="ask_model").annotations.idempotentHint,false);
  const status=await invoke("tools/call",{name:"models_status",arguments:{include_tools:true}},env);const payload=JSON.parse(status.result.content[0].text);
  assert.deepEqual(payload.service_tools.tools,names.map(t=>t.name));assert.equal(payload.service_tools.model_job,asyncEnabled);assert.equal(payload.service_tools.image_job,img&&asyncEnabled);
 }
});
