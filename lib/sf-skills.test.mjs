import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mcp} from "./gemini-mcp.mjs";
import {availableSFSkills} from "./sf-skills.mjs";
const models={sf_ocr:"PaddlePaddle/PaddleOCR-VL-1.5",sf_transcribe:"FunAudioLLM/SenseVoiceSmall",sf_embed:"BAAI/bge-m3",sf_rerank:"BAAI/bge-reranker-v2-m3"};
const key="sk-synthetic-test-not-a-real-key";
const digest=createHash("sha256").update(key).digest("hex");
const base={SILICONFLOW_API_KEY:key,SOLAR_SF_SKILLS_KEY_SHA256:digest,SILICONFLOW_FREE_CONFIRMED:"true",SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:new Date().toISOString(),SOLAR_SF_SKILLS_CONFIRMED_MODELS:Object.values(models).join(",")};
const image={mime_type:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/c0AAAAASUVORK5CYII="};
const wav=Buffer.alloc(46);wav.write("RIFF",0);wav.writeUInt32LE(38,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(2,40);
const audio={mime_type:"audio/wav",data:wav.toString("base64")};
const payloads={sf_ocr:{image},sf_transcribe:{audio},sf_embed:{input:["synthetic alpha","synthetic beta"]},sf_rerank:{query:"synthetic alpha",documents:["beta","alpha"],top_n:2}};
const args=(name,extra)=>({provider:"siliconflow",model:models[name],allow_external_data:true,...payloads[name],...extra});
const fakeError=()=>{throw Error("Unexpected real request")};
async function rpc(method,params,env=base,f=fakeError,owner=true,signal){
 return (await mcp(new Request("https://synthetic.invalid/mcp",{method:"POST",headers:owner?{"x-solar-verified-owner":"synthetic-owner"}:{},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal}),env,f)).json()
}
const call=(name,over,env,f,owner,signal)=>rpc("tools/call",{name,arguments:args(name,over)},env,f,owner,signal);
const data=r=>JSON.parse(r.result.content[0].text);
const vector=(n)=>Array.from({length:1024},(_,i)=>i===0?n:0);
const fixtures={
 sf_ocr:{model:models.sf_ocr,choices:[{finish_reason:"stop",message:{content:"SYNTHETIC TEXT"}}]},
 sf_transcribe:{text:"Synthetic transcript"},
 sf_embed:{model:models.sf_embed,object:"list",data:[{object:"embedding",index:1,embedding:vector(.2)},{object:"embedding",index:0,embedding:vector(.1)}]},
 sf_rerank:{id:"synthetic",results:[{index:1,relevance_score:.9,document:{text:"not returned"}},{index:0,relevance_score:.1}]}
};
test("default off, per-exact-id confirmation, stale or future pricing attestation never exposes new tools",async()=>{
 for(const env of [{},{SILICONFLOW_API_KEY:key,SILICONFLOW_FREE_CONFIRMED:"true"},{...base,SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:"2020-01-01T00:00:00Z"},{...base,SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:"2099-01-01T00:00:00Z"},{...base,SOLAR_SF_SKILLS_CONFIRMED_MODELS:"Pro/BAAI/bge-m3"},{...base,SILICONFLOW_FREE_CONFIRMED:"false"},{...base,SILICONFLOW_API_KEY:"invalid"},{...base,SOLAR_SF_SKILLS_KEY_SHA256:undefined},{...base,SOLAR_SF_SKILLS_KEY_SHA256:"a".repeat(64)},{...base,SILICONFLOW_API_KEY:"sk-rotated-synthetic-key"}])assert.equal(availableSFSkills(env).length,0);
 assert.deepEqual(availableSFSkills({...base,SOLAR_SF_SKILLS_CONFIRMED_MODELS:models.sf_embed}).map(t=>t.name),["sf_embed"]);
 const legacy=(await rpc("tools/list",{},{})).result.tools;
 const current=(await rpc("tools/list",{},base)).result.tools;
 assert.deepEqual(current.filter(t=>!Object.hasOwn(models,t.name)),legacy);
 assert.deepEqual(current.filter(t=>Object.hasOwn(models,t.name)).map(t=>t.name),Object.keys(models));
 const info=data(await rpc("tools/call",{name:"models_status",arguments:{include_tools:true}},base));
 assert.ok(JSON.stringify(info).includes('"sf_embed"'));
 assert.equal(Object.hasOwn(info,"sf_embed"),false,"specialists are not chat routes");
});
for(const name of Object.keys(models)){
 test(name+" exact endpoint, single invocation, no external references, safe result",async()=>{
  let sent=0;
  const result=await call(name,{},base,async(url,init)=>{
   sent++;
   assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.headers.Authorization,"Bearer "+key);
   assert.ok(/^[0-9a-f-]{36}$/.test(init.headers["X-Trace-Id"]));
   const expected={sf_ocr:"/chat/completions",sf_transcribe:"/audio/transcriptions",sf_embed:"/embeddings",sf_rerank:"/rerank"};
   assert.equal(url,"https://api.siliconflow.cn/v1"+expected[name]);
   if(name==="sf_transcribe"){assert.equal(init.headers["Content-Type"],undefined);assert.equal(init.body.get("model"),models[name]);assert.deepEqual(Buffer.from(await init.body.get("file").arrayBuffer()),wav);}
   else{
    const b=JSON.parse(init.body);assert.equal(b.model,models[name]);
    if(name==="sf_ocr"){assert.equal(b.stream,false);assert.equal(b.max_tokens,undefined);assert.equal(b.messages[0].content[0].image_url.url,"data:image/png;base64,"+image.data);assert.equal(b.messages[0].content[1].text,"OCR:");}
    if(name==="sf_embed"){assert.deepEqual(b.input,payloads.sf_embed.input);assert.equal(b.encoding_format,"float");assert.equal(b.truncate,undefined);}
    if(name==="sf_rerank"){assert.deepEqual(b.documents,payloads.sf_rerank.documents);assert.equal(b.return_documents,false);assert.equal(b.top_n,2);assert.equal(b.max_chunks_per_doc,undefined);}
   }
   return Response.json(fixtures[name]);
  });
  assert.equal(sent,1);assert.equal(result.result.isError,undefined);const d=data(result);assert.equal(d.ok,true);assert.equal(d.model,models[name]);assert.ok(!JSON.stringify(d).includes(key));assert.ok(!JSON.stringify(d).includes("not returned"));
  if(name==="sf_embed")assert.deepEqual(d.embeddings,[vector(.1),vector(.2)]);
  if(name==="sf_rerank")assert.deepEqual(d.results,[{index:1,relevance_score:.9},{index:0,relevance_score:.1}]);
 });
 test(name+" rejects anonymous, disabled, consent absent, alternate supplier/model and unknown fields before any POST",async()=>{
  let sent=0;const f=()=>{sent++;return Response.json({})};
  const configs=[[{},base,false],[{},{},true],[{allow_external_data:undefined},base,true],[{allow_external_data:false},base,true],[{provider:"aihubmix"},base,true],[{model:"Pro/"+models[name]},base,true],[{model:"other"},base,true],[{file_id:"private"},base,true],[{allow_paid:true},base,true]];
  for(const [over,env,owner] of configs){const r=await call(name,over,env,f,owner);assert.equal(r.result.isError,true)}
  assert.equal(sent,0);
 });
 test(name+" status/transport failures return controlled metadata and never retry",async()=>{
  for(const status of [400,401,403,404,429,500,503,504]){
   let sent=0;const r=await call(name,{},base,async()=>{sent++;return new Response(key,{status})});assert.equal(sent,1);assert.equal(data(r).code,"SKILL_HTTP_ERROR_NO_RETRY");assert.equal(data(r).http_status,status);assert.equal(data(r).retry,false);assert.ok(!JSON.stringify(r).includes(key));
  }
  let sent=0;const unknown=await call(name,{},base,async()=>{sent++;throw Error(key)});assert.equal(sent,1);assert.equal(data(unknown).code,"SKILL_DISPATCH_UNKNOWN_NO_RETRY");assert.ok(!JSON.stringify(unknown).includes(key));
  const wrong=await call(name,{},base,()=>Response.json({...fixtures[name],model:"other"}));assert.equal(data(wrong).code,"INVALID_SKILL_RESPONSE_NO_RETRY");
  const broken=await call(name,{},base,()=>new Response("bad "+key));assert.equal(data(broken).code,"SKILL_RESPONSE_UNKNOWN_NO_RETRY");assert.ok(!JSON.stringify(broken).includes(key));
 });
}
test("reject unsafe MIME/base64/URL, unknown fields, empty or malformed text, invalid top_n, nontext objects",async()=>{
 const cases=[
  ["sf_ocr",{image:{mime_type:"image/png",data:"https://example.invalid/image"}}],["sf_ocr",{image:{mime_type:"image/png",data:"data:image/png;base64,"+image.data}}],["sf_ocr",{image:audio}],["sf_ocr",{image:{...image,mime_type:"image/jpeg"}}],
  ["sf_transcribe",{audio:image}],["sf_transcribe",{audio:{mime_type:"audio/wav",data:"aGVsbG8gaGVsbG8="}}],["sf_transcribe",{audio:{...audio,url:"https://example.invalid"}}],
  ["sf_embed",{input:[]}],["sf_embed",{input:[" "]}],["sf_embed",{input:[{text:"synthetic"}]}],["sf_embed",{input:Array(65).fill("x")}],["sf_embed",{truncate:"right"}],
  ["sf_rerank",{documents:[]}],["sf_rerank",{query:" "}],["sf_rerank",{documents:[{text:"x"}]}],["sf_rerank",{top_n:0}],["sf_rerank",{top_n:3}],["sf_rerank",{return_documents:true}],
 ];
 let sent=0;for(const [name,over] of cases){const r=await call(name,over,base,()=>{sent++;return Response.json({})});assert.equal(data(r).code,"INVALID_SKILL_ARGUMENTS",JSON.stringify(over));}
 assert.equal(sent,0);
});
test("incomplete or incorrect structured result fails closed without partial output",async()=>{
 const cases=[
  ["sf_ocr",{...fixtures.sf_ocr,choices:[{finish_reason:"length",message:{content:"partial"}}]}],
  ["sf_ocr",{...fixtures.sf_ocr,choices:[{finish_reason:"stop",message:{tool_calls:[{}],content:"partial"}}]}],
  ["sf_transcribe",{text:{content:"wrong"}}],
  ["sf_embed",{...fixtures.sf_embed,data:[fixtures.sf_embed.data[0]]}],
  ["sf_embed",{...fixtures.sf_embed,data:[fixtures.sf_embed.data[0],fixtures.sf_embed.data[0]]}],
  ["sf_embed",{...fixtures.sf_embed,data:[{...fixtures.sf_embed.data[0],embedding:[0]},fixtures.sf_embed.data[1]]}],
  ["sf_rerank",{results:[{index:1,relevance_score:.1},{index:0,relevance_score:.9}]}],
  ["sf_rerank",{results:[{index:1,relevance_score:.9},{index:1,relevance_score:.1}]}],
  ["sf_rerank",{results:[{index:2,relevance_score:.9},{index:0,relevance_score:.1}]}],
 ];
 for(const [name,response] of cases){const r=await call(name,{},base,()=>Response.json(response));assert.equal(data(r).code,"INVALID_SKILL_RESPONSE_NO_RETRY");}
});
test("the four specialist IDs are not silently available via ordinary model route",async()=>{
 let sent=0;const f=()=>{sent++;return Response.json({})};
 for(const model of Object.values(models)){const r=await rpc("tools/call",{name:"ask_model",arguments:{model,provider:"siliconflow",prompt:"synthetic"}},base,f);assert.ok(r.error||r.result.isError);}
 assert.equal(sent,0);
});
test("pre-dispatch cancellation does not transmit the test payload",async()=>{
 const c=new AbortController();c.abort();let sent=0;
 const r=await call("sf_embed",{},base,()=>{sent++;return Response.json({})},true,c.signal);
 assert.equal(sent,0);assert.equal(data(r).code,"CANCELLED_BEFORE_DISPATCH");
});

test("attestation is bound to effective key: managed override, stale or malformed fingerprint fail closed; legacy tools unchanged",async()=>{
 const rotated={...base,SILICONFLOW_API_KEY:"sk-rotated-synthetic-key"};
 let sent=0;const f=()=>{sent++;return Response.json(fixtures.sf_embed)};
 const legacy=(await rpc("tools/list",{},{})).result.tools;
 for(const env of [rotated,{...base,SOLAR_SF_SKILLS_KEY_SHA256:undefined},{...base,SOLAR_SF_SKILLS_KEY_SHA256:"wrong"},{...base,SOLAR_SF_SKILLS_KEY_SHA256:"a".repeat(64)}]){
  const list=(await rpc("tools/list",{},env)).result.tools;
  assert.deepEqual(list,legacy);
  const result=await call("sf_embed",{},env,f);
  assert.equal(data(result).code,"SKILL_DISABLED_OR_PRICE_CONFIRMATION_STALE");assert.doesNotMatch(JSON.stringify(result),new RegExp(digest));
 }
 assert.equal(sent,0);
 const original=await call("sf_embed",{},base,f);assert.equal(data(original).ok,true);assert.equal(sent,1);
 const fresh={...rotated,SOLAR_SF_SKILLS_KEY_SHA256:createHash("sha256").update(rotated.SILICONFLOW_API_KEY).digest("hex")};
 assert.equal(data(await call("sf_embed",{},fresh,f)).ok,true);assert.equal(sent,2);
});
