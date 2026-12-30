import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readdirSync,readFileSync} from "node:fs";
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

test("SolarOS 2.2 public docs expose only the current native client; old deployment client stays removed",()=>{
 const paths=["README.md","SECURITY.md",...readdirSync(new URL("../docs/",import.meta.url),{recursive:true}).filter(x=>x.endsWith(".md")).map(x=>"docs/"+x)];
 for(const path of paths){const text=read(path);assert.doesNotMatch(text,/IOS-USER-GUIDE|ios-appearance-preview|ios-auto-deploy|ios-v2\.2-development|Solar iOS App|Solar iPhone App|iOS Developer Preview/i,path);}
 for(const path of ["docs/IOS-USER-GUIDE.md","docs/ios-appearance-preview.jpg"]){assert.equal(existsSync(new URL("../"+path,import.meta.url)),false,path);}
 for(const path of ["ios/README.md","ios/SolarDialogue.xcodeproj/project.pbxproj",".github/workflows/ios.yml"]) assert.ok(existsSync(new URL("../"+path,import.meta.url)),path);
 assert.match(read("README.md"),/releases\/tag\/solar-ios-v1\.5\.1/);
 assert.match(read("docs/DIALOGUE.md"),/YOUR-WORKER\.workers\.dev\/api\/dialogue/);
 const version=JSON.parse(read("package.json")).version;
 assert.equal(version,"2.2.0");assert.match(read("lib/gemini-mcp.mjs"),/name:"SolarOS",version:"2\.2\.0"/);
 for(const path of ["README.md","web/index.html","lib/web-login.mjs"])assert.match(read(path),/SolarOS 2\.2/,path);
 assert.match(read("web/solar.tsx"),/import \{version as releaseVersion\} from "\.\.\/package\.json"/);
 assert.match(read("web/solar.tsx"),/<small>\{displayVersion\}<\/small>/);
 assert.match(read("README.md"),/iPhone Safari/);assert.match(read("README.md"),/Face ID/);assert.match(read("README.md"),/docs\/SIRI\.md/);
});

test("new user homepage and client compatibility guide link to real local docs",()=>{
  for(const filename of ["README.md","docs/CLIENTS.md"]){
    for(const m of read(filename).matchAll(/\]\(([^)\s]+)\)/g)){
      const target=m[1].split("#")[0];
      if(!target || /^[a-z]+:/i.test(target)) continue;
      assert.ok(existsSync(new URL(target,new URL("../"+filename,import.meta.url))),filename+" -> "+target);
    }
  }
  const home=read("README.md"), guide=read("docs/CLIENTS.md");
  assert.match(home,/https:\/\/deploy\.workers\.cloudflare\.com\/\?url=https:\/\/github\.com\/qjw951215-collab\/Solar-Multi-Model-MCP/);
  assert.match(home,/docs\/CLIENTS\.md/);
  assert.match(guide,/待实测/);
  assert.match(guide,/普通免费聊天/);
  assert.match(guide,/DCR/);
});
