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

test("JT display names, stable SolarOS MCP identity, and public docs retain the verified native app and no retired native-client references",()=>{
 const paths=["README.md","SECURITY.md","ios/README.md",...readdirSync(new URL("../docs/",import.meta.url),{recursive:true}).filter(x=>x.endsWith(".md")).map(x=>"docs/"+x)];
 for(const path of paths){const text=read(path);assert.doesNotMatch(text,/IOS-USER-GUIDE|ios-appearance-preview|ios-auto-deploy|ios-v2\.2-development|Solar iPhone App|iOS Developer Preview/i,path);}
 for(const path of ["docs/IOS-USER-GUIDE.md","docs/ios-appearance-preview.jpg","ios/Native","ios/App/VoiceSamples","ios/App/OfflineVoiceStore.swift","ios/App/OfflineSynthesis.swift","ios/App/KokoroVoiceEngine.swift"]){assert.equal(existsSync(new URL("../"+path,import.meta.url)),false,path);}
 for(const path of ["ios/Package.swift","ios/README.md","ios/App/Speech.swift","ios/SolarDialogue.xcodeproj/project.pbxproj",".github/workflows/ios.yml","docs/DIALOGUE.md"]){assert.ok(existsSync(new URL("../"+path,import.meta.url)),path);}
 const version=JSON.parse(read("package.json")).version;
 assert.equal(version,"2.3.0");assert.match(read("lib/gemini-mcp.mjs"),/name:"SolarOS",version:"2\.3\.0"/);
 for(const path of ["README.md","web/index.html","lib/web-login.mjs"])assert.match(read(path),/JT 多模型 2\.3/,path);
 assert.match(read("lib/web-login.mjs"),/name="username" type="text" autocomplete="username" value="SolarOS"/);
 assert.match(read("lib/web-brand.mjs"),/JT 多模型/);
 assert.match(read("web/solar.tsx"),/import \{version as releaseVersion\} from "\.\.\/package\.json"/);
 assert.match(read("web/solar.tsx"),/<small>\{displayVersion\}<\/small>/);
 const home=read("README.md"),guide=read("docs/DIALOGUE.md"),native=read("ios/README.md");
 assert.match(home,/iPhone Safari/);assert.match(home,/Face ID/);assert.match(home,/docs\/SIRI\.md/);
 for(const doc of [home,guide,native]){
  assert.match(doc,/https:\/\/github\.com\/qjw951215-collab\/Solar-Multi-Model-MCP\/releases/);assert.doesNotMatch(doc,/releases\/tag\/solar-ios-v1\.[0-9]+\.[0-9]+/);
  assert.match(doc,/问问星语/);
  assert.match(doc,/未签名 IPA/);
  assert.match(doc,/自己.*(部署|签名|服务)/);
  assert.doesNotMatch(doc,/https:\/\/[^\s/`]+\.qjw951215\.workers\.dev/i);
 }
 assert.match(guide,/X-Solar-Dialogue-Protocol: 2/);assert.match(guide,/capabilities/);
 assert.match(guide,/SOLAR_DIALOGUE_TOKEN/);assert.match(guide,/api\/dialogue/);
 assert.match(guide,/2,000,000/);assert.match(guide,/8 MiB/);assert.match(guide,/transport_truncated/);
 assert.doesNotMatch(guide,/1–2000 字|单文件 512 KiB|图片最长边 2048 像素/);
 const project=read("ios/SolarDialogue.xcodeproj/project.pbxproj"),speech=read("ios/App/Speech.swift"),client=read("ios/Core/SiriClient.swift");
 // Reset the public marketing version for the first stable edition while
 // maintaining a unique monotonically increasing internal build. Downloads
 // point to the actual release index, not an unpublished candidate asset.
 const releaseBuild=/MARKETING_VERSION = 1\.0\.1; CURRENT_PROJECT_VERSION = 18;/g;
 assert.equal([...project.matchAll(releaseBuild)].length,2);
 assert.match(native,/XT 1\.0\.0（构建 17/);
 assert.match(native,/1\.0\.1 build 18 候选验收（尚未正式发布）/);
 assert.match(native,/双模式 Siri、快捷接入与原生工作台/);
 assert.match(native,/独立 API 直连/);
 assert.match(native,/让 Siri 问 XT/);
 assert.match(read("ios/App/Info.plist"),/<key>INAlternativeAppName<\/key><string>星语<\/string>/);
 assert.match(read("ios/App/AskXTIntent.swift"),/shortTitle: "问问星语"/);
 assert.match(read("ios/App/SolarDialogueApp.swift"),/XTShortcuts\.refreshRegistration\(\)/);
 assert.match(native,/请求安全与资源保护/);
 assert.match(project,/PRODUCT_BUNDLE_IDENTIFIER = org\.solar\.dialogue;/);
 assert.match(native,/版本号重启后的第一次升级/);
 assert.match(read("ios/App/Info.plist"),/<key>CFBundleDisplayName<\/key><string>XT<\/string>/);
 assert.match(read("ios/App/AskXTIntent.swift"),/AppShortcutsProvider/);
 assert.doesNotMatch(project,/onnxruntime|sherpa-onnx|BreezeVoiceBridge|VoiceSamples|VoiceLicenses|CoreML/);
 assert.match(speech,/AVSpeechSynthesizer/);assert.doesNotMatch(speech,/URLSession|huggingface\.co/);
 assert.match(client,/X-Solar-Dialogue-Protocol/);
 for(const dir of ["ios/App","ios/Core"]){
  for(const name of readdirSync(new URL("../"+dir+"/",import.meta.url)).filter(x=>x.endsWith(".swift"))){
   const source=read(dir+"/"+name);
   assert.doesNotMatch(source,/Bearer [a-fA-F0-9]{64}|https:\/\/[^\s/"']+\.workers\.dev\b|sk-[a-zA-Z0-9_-]{24,}/,dir+"/"+name);
  }
 }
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
