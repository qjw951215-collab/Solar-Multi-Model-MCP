import {test} from "node:test";
import assert from "node:assert/strict";
import {appUpdateManifest,appReleaseRepository,readAppUpdate,updateAppRelease} from "./app-release.mjs";
import {createDB} from "./sqlite.mjs";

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
