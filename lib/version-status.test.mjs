import {test} from "node:test";
import assert from "node:assert/strict";
import {versionStatus,PUBLIC_PACKAGE_URL,stableVersion} from "./version-status.mjs";
import {appUpdateManifest,appReleaseRepository,readAppUpdate,updateAppRelease} from "./app-release.mjs";
import {createDB} from "./sqlite.mjs";

test("version metadata is local by default and explicit source check is fixed, read-only",async()=>{
 let calls=0;const fetcher=async(url,init)=>{calls++;assert.equal(url,PUBLIC_PACKAGE_URL);assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.equal(new Headers(init.headers).get("authorization"),null);return Response.json({name:"solar-multi-model-mcp",version:"1.8.0",notes:"untrusted ignored"})};
 const local=await versionStatus({CF_VERSION_METADATA:{id:"synthetic-build"},API_KEY:"private-test-key"},"1.7.0",{fetcher});
 assert.equal(local.server_version,"1.7.0");assert.equal(local.server_build,"synthetic-build");assert.equal(local.source_check,"not_checked");assert.equal(local.source_version,null);assert.equal(calls,0);
 const update=await versionStatus({},"1.7.0",{checkLatest:true,fetcher});assert.equal(update.update_available,true);assert.equal(update.source_version,"1.8.0");assert.equal(update.server_build,null);assert.equal(calls,1);assert.ok(!JSON.stringify(update).includes("private-test-key"));
 assert.equal(update.chatgpt_refresh.url,"https://chatgpt.com/plugins");
 const older=await versionStatus({},"2.0.0",{checkLatest:true,fetcher});assert.equal(older.update_available,false);
 for(const invalid of [Response.json({name:"another-package",version:"99.0.0"}),Response.json({name:"solar-multi-model-mcp",version:"1.8.0-beta"}),new Response("x".repeat(17000)),Response.redirect("https://untrusted.invalid",302)]){
  const v=await versionStatus({},"1.7.0",{checkLatest:true,fetcher:async()=>invalid});assert.equal(v.source_check,"unavailable");assert.equal(v.update_available,null);
 }
 assert.equal((await versionStatus({},"1.7.0",{checkLatest:true,fetcher:async()=>{throw Error("network detail")}})).source_version,null);
 assert.equal(stableVersion("01.2.3"),false);
});
const env={SOLAR_APP_RELEASE_REPOSITORY:"example-owner/solar-dialogue-demo"};
const manifest={version:"1.4.0",build:5,download_url:"https://github.com/example-owner/solar-dialogue-demo/releases/download/v1.4.0/SolarDialogue.ipa",sha256:"a".repeat(64),size_bytes:123456,release_notes:"Synthetic release notes"};
test("release manifest is exact HTTPS repository scope, validated metadata only",async t=>{
 assert.equal(appReleaseRepository({}),null);assert.equal(appUpdateManifest(manifest,{}),null);assert.deepEqual(appUpdateManifest(manifest,env),manifest);
 for(const download_url of ["http://github.com/example-owner/solar-dialogue-demo/releases/download/v1.4.0/Test.ipa","https://evil.invalid/example-owner/solar-dialogue-demo/releases/download/v1.4.0/Test.ipa","https://github.com/another/solar-dialogue-demo/releases/download/v1.4.0/Test.ipa",manifest.download_url+"?token=secret",manifest.download_url+"#fragment",manifest.download_url.replace("/download/v1.4.0/","/download/%2e%2e/"),manifest.download_url.replace(".ipa",".zip")]){
  assert.equal(appUpdateManifest({...manifest,download_url},env),null);
 }
 for(const invalid of [{version:"1.4.0-rc"},{build:0},{build:1.2},{size_bytes:-1},{sha256:"bad"},{release_notes:"x".repeat(601)},{credentials:"not permitted"}])assert.equal(appUpdateManifest({...manifest,...invalid},env),null);
 const db=createDB(":memory:");t.after(()=>db.close());const config={...env,DB:db.DB};
 assert.equal(await readAppUpdate(config),null);
 assert.equal((await updateAppRelease(config,{action:"save",manifest,confirmed:false})).ok,false);
 assert.equal((await updateAppRelease(config,{action:"save",manifest,confirmed:true})).ok,true);
 assert.deepEqual(await readAppUpdate(config),manifest);assert.equal(await readAppUpdate({...config,SOLAR_APP_RELEASE_REPOSITORY:"other/repo"}),null);
 assert.equal((await updateAppRelease(config,{action:"clear",confirmed:true})).ok,true);assert.equal(await readAppUpdate(config),null);
});
