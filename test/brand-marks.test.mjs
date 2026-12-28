import test from "node:test";
import assert from "node:assert/strict";
import {routes} from "../lib/config-schema.mjs";
import {brandAssets} from "../web/brand-assets.mjs";
import {providerMark,modelMark,brandUri,brandInitials,modelMarks,clientMark} from "../web/brand-marks.mjs";
test("provider mark is always based on actual provider, model family is independently recognized",()=>{
 assert.deepEqual(modelMarks("sf_deepseek_ask","SiliconFlow"),{main:"deepseek",via:"siliconflow"});
 assert.deepEqual(modelMarks("orca_deepseek","OrcaRouter"),{main:"deepseek",via:"orcarouter"});
 assert.deepEqual(modelMarks("gpt_oss_120b","Groq"),{main:"openai",via:"groq"});
 assert.deepEqual(modelMarks("nim_lightning","NVIDIA NIM"),{main:"nvidia",via:null});
 assert.deepEqual(modelMarks("cf_qwen_coder","Cloudflare Workers AI"),{main:"qwen",via:"cloudflare"});
 assert.equal(modelMark("unknown","openrouter"),"openrouter");
 assert.equal(modelMark("unknown","unknown"),null);
 assert.equal(providerMark("Google AI Studio 免费项目"),"google");
 assert.equal(providerMark("__proto__"),null);
 for(const r of Object.values(routes)) assert.ok(brandUri(providerMark(r.provider)),r.id);
});
test("client recognition uses only explicit client family and asset URIs are self-contained",()=>{
 assert.equal(clientMark("chatgpt"),"openai"); assert.equal(clientMark("gemini"),"gemini");
 assert.equal(clientMark("solar"),null);assert.equal(clientMark("multi"),null);assert.equal(clientMark("other"),null);
 assert.equal(brandInitials("orcarouter","OrcaRouter"),"OR");
 assert.equal(brandUri("unknown"),null);
 for(const [name,{uri}] of Object.entries(brandAssets)){
  assert.match(uri,/^data:image\/(?:svg\+xml|png);base64,[A-Za-z0-9+/=]+$/,name);
  if(uri.startsWith("data:image/svg+xml")){
   const svg=Buffer.from(uri.split(",")[1],"base64").toString();
   assert.match(svg,/^<svg\b/);assert.doesNotMatch(svg,/<(?:script|foreignObject|iframe|object|embed)|\bon\w+\s*=|(?:href|src)\s*=\s*["'](?!#)|url\(\s*(?!#)/i,name);
  }
 }
});
