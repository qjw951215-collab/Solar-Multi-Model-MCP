import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {routes} from "../lib/config-schema.mjs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("public model table matches the pinned registry rather than deployed private availability",()=>{
 const found=new Map();
 for(const line of read("docs/MODELS.md").split("\n")){
  const m=line.match(/^\| ([a-z0-9_]+) \| ([a-z0-9_]+) \| (.+?) \| (stable|flaky|experimental) \| /);
  if(!m)continue;
  const [,id,provider,model,tier]=m;
  assert.ok(!found.has(id),"duplicate route "+id);
  found.set(id,{provider,model,tier});
 }
 assert.equal(found.size,Object.keys(routes).length);
 for(const [id,route] of Object.entries(routes)){
  assert.deepEqual(found.get(id),{provider:route.provider,model:route.model,tier:route.tier},id);
 }
 const n=Object.keys(routes).length;
 assert.match(read("README.md"),new RegExp(n+" model routes"));
 assert.match(read("docs/AI-DEPLOY.md"),new RegExp(n+" 个固定"));
 assert.match(read(".env.example"),/^SILICONFLOW_PAID_CONFIRMED=false$/m);
});
test("package and lockfile version agree",()=>{
 const p=JSON.parse(read("package.json")),lock=JSON.parse(read("package-lock.json"));
 assert.equal(lock.version,p.version);assert.equal(lock.packages[""].version,p.version);
});
