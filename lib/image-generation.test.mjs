import test from "node:test";
import assert from "node:assert/strict";
import {mcp} from "./gemini-mcp.mjs";
const env={SILICONFLOW_API_KEY:"sk-fake-test-only-0000",SILICONFLOW_FREE_CONFIRMED:"true",SILICONFLOW_PAID_CONFIRMED:"true",SOLAR_LOCAL_QUOTAS:"off"};
const model="sensenova/SenseNova-U1.6-8B-MoT";
const fixture={mime_type:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XH1sAAAAASUVORK5CYII="};
const args={provider:"siliconflow",model,prompt:"Synthetic abstract red circle",allow_paid:true,references:[fixture],allow_media:true};
async function call(params,options={}){
 const method=params?.name?"tools/call":"tools/list";
 const r=new Request("https://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",...(options.anonymous?{}:{"x-solar-verified-owner":"fixture"})},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
 return (await mcp(r,options.env??env,options.fetcher??(()=>{throw Error("Unexpected upstream")}))).json();
}
const tool=(arguments_ =args,options={})=>call({name:"generate_image",arguments:arguments_},options);
const result=r=>JSON.parse(r.result.content[0].text);
test("image generation is advertised only with owner-enabled paid provider and no local quota",async()=>{
 assert.ok((await call({})).result.tools.some(x=>x.name==="generate_image"));
 for(const overrides of [{SILICONFLOW_API_KEY:""},{SILICONFLOW_FREE_CONFIRMED:"false"},{SILICONFLOW_PAID_CONFIRMED:"false"},{SOLAR_LOCAL_QUOTAS:"on"}]){
  const disabled={...env,...overrides};
  assert.ok(!(await call({},{env:disabled})).result.tools.some(x=>x.name==="generate_image"));
  assert.equal(result(await tool(args,{env:disabled})).code,"IMAGE_PROVIDER_NOT_AUTHORIZED");
 }
});
test("must authorize references and costs; reject unknown routes and malformed images before dispatch",async()=>{
 let count=0;const opts={fetcher:()=>{count++;throw Error("unexpected")}};
 for(const bad of [{allow_paid:false},{allow_media:false},{provider:"other"},{model:"unknown"},{references:[{...fixture,data:"https://example.com/a.png"}]},{references:[{...fixture,mime_type:"image/jpeg"}]},{references:[fixture,fixture,fixture,fixture,fixture]},{model:"Qwen/Qwen-Image-Edit-2509",image_size:"2048x2048"},{model:"Qwen/Qwen-Image-Edit",references:[]},{seed:-1},{num_inference_steps:101},{image_size:"1x1"},{secret:"forbidden"}]){
  assert.equal((await tool({...args,...bad},opts)).error.code,-32602);
 }
 assert.equal((await tool(args,{...opts,anonymous:true})).result.isError,true);
 assert.equal(count,0);
});
test("direct reference passes exact inline bytes and single official endpoint; result only in owner's response",async()=>{
 let count=0;
 const r=await tool(args,{fetcher:async(url,init)=>{
  count++;assert.equal(url,"https://api.siliconflow.cn/v1/images/generations");
  assert.equal(init.redirect,"error");assert.equal(init.headers.Authorization,"Bearer "+env.SILICONFLOW_API_KEY);
  const body=JSON.parse(init.body);assert.deepEqual(body,{model,prompt:args.prompt,image_size:"2048x2048",images:[{url:"data:image/png;base64,"+fixture.data}]});
  assert.equal(init.headers["X-Enable-Watermark"],undefined);
  return Response.json({images:[{url:"https://example.com/generated.png"}],seed:42});
 }});
 assert.equal(count,1);assert.equal(result(r).ok,true);assert.deepEqual(result(r).images,[{url:"https://example.com/generated.png"}]);
 assert.equal(result(r).expires_in_seconds,3600);
 assert.ok(!JSON.stringify(r).includes(fixture.data)&&!JSON.stringify(r).includes(env.SILICONFLOW_API_KEY));
});
test("Qwen edit supports multiple references and omits unsupported size parameter",async()=>{
 let count=0;const r=await tool({...args,model:"Qwen/Qwen-Image-Edit-2509",references:[fixture,fixture,fixture]},{fetcher:async(_,init)=>{
  count++;const data=JSON.parse(init.body);assert.equal(data.images.length,3);assert.equal(data.image_size,undefined);return Response.json({images:[{url:"https://example.com/result.png"}]});
 }});assert.equal(result(r).ok,true);assert.equal(count,1);
});
test("network, billing, and malformed responses never retry nor expose provider raw messages",async()=>{
 for(const fetchResult of [()=>{throw Error("secret")},()=>new Response("secret",{status:429}),()=>new Response("secret",{status:503}),()=>Response.json({images:[{url:"http://example.com/unsafe"}]}),()=>Response.json({images:[]})]){
  let count=0;const r=await tool(args,{fetcher:async()=>{count++;return fetchResult()}});assert.equal(count,1);assert.equal(result(r).ok,false);assert.ok(!JSON.stringify(r).includes("secret"));
 }
});
