import test from "node:test";
import assert from "node:assert/strict";
import {sfDocumentedMediaTypes,sfMediaContent,sfRequest,sfResponseDetailed} from "./siliconflow-transport.mjs";
import {parseSiriMedia} from "./siri-media.mjs";
const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=";
const image=parseSiriMedia({mime_type:"image/png",data:png});
const model="moonshotai/Kimi-K2.7-Code";
test("SiliconFlow exposes only documented exact image-capable model IDs (never verified automatically)",()=>{
 const ids=["moonshotai/Kimi-K2.7-Code","Pro/moonshotai/Kimi-K2.6","Qwen/Qwen3.8-27B","zai-org/GLM-5.3-Flash","deepseek-ai/DeepSeek-V4.1-Flash","tencent/Hy4.1-flash"];
 for(const id of ids)assert.deepEqual(sfDocumentedMediaTypes(id),["image"]);
 for(const id of ["moonshotai/Kimi-K2.6","sf_kimi_code","zai-org/GLM-5.3","deepseek-ai/DeepSeek-V4-Pro","meituan-longcat/LongCat-2.0","Qwen/Qwen3-8B","unrecognized"])assert.deepEqual(sfDocumentedMediaTypes(id),[]);
 assert.ok(Object.isFrozen(sfDocumentedMediaTypes(model)));
});
test("native image request uses one pinned provider POST and inline base64, keeps text and reasoning separate",async()=>{
 const controller=new AbortController();
 const request=sfRequest(model,"Synthetic image question","sk-test-not-real",null,"trace",controller.signal,true,image);
 assert.equal(request.url,"https://api.siliconflow.cn/v1/chat/completions");
 assert.equal(request.init.method,"POST");assert.equal(request.init.redirect,"error");assert.equal(request.init.signal,controller.signal);
 const body=JSON.parse(request.init.body);
 assert.deepEqual(body.messages,[{role:"user",content:[{type:"text",text:"Synthetic image question"},{type:"image_url",image_url:{url:"data:image/png;base64,"+png}}]}]);
 assert.equal(body.enable_thinking,true);assert.equal(body.max_tokens,undefined);assert.equal(body.stream,true);
 assert.ok(!request.url.includes(png));assert.equal(request.init.headers["X-Trace-Id"],"trace");
 const usage={prompt_tokens:240,completion_tokens:19,total_tokens:259};
 const frames=[{model,choices:[{delta:{reasoning_content:"PRIVATE_THINK"}}]},{model,choices:[{delta:{content:"Image answer"},finish_reason:"stop"}]},{model,choices:[],usage}];
 const res=new Response(frames.map(x=>"data: "+JSON.stringify(x)+"\n\n").join("")+"data: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream"}});
 const result=await sfResponseDetailed(res,model,{native:true});
 assert.deepEqual(result,{answer:"Image answer",usage});
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE_THINK|iVBOR/);
});
test("unsupported modality, external URLs, malformed and mismatched base64 fail before transport",()=>{
 for(const bad of [
  {...image,image:false},{mimeType:"image/png",image:true,data:"https://example.com/a.png"},
  {...image,data:"data:image/png;base64,"+png},{...image,data:"not valid base64"},
  {...image,mimeType:"image/jpeg"},{...image,mimeType:"image/gif"},
  {...image,mimeType:"video/mp4",image:false},{...image,mimeType:"application/pdf",image:false},
  {...image,mimeType:"audio/mp4",image:false}
 ])assert.throws(()=>sfRequest(model,"test","sk-test-not-real",null,"trace",undefined,true,bad),/未发起请求/);
 assert.throws(()=>sfMediaContent("zai-org/GLM-5.3","test",image),/未发起请求/);
 assert.equal(sfMediaContent(model,"Plain text",undefined),"Plain text");
 assert.equal(JSON.parse(sfRequest(model,"Plain text","sk-test-not-real",1024,"trace").init.body).messages[0].content,"Plain text");
});
