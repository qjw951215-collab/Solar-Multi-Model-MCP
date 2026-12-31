import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {createDB} from "./sqlite.mjs";
import {dialogueAuthorized,dialogueConfigured,dialogueCredentialKind,manageDialogueCodes} from "./dialogue-connection-codes.mjs";
import {siriApi} from "./siri-api.mjs";

const rand=()=>randomBytes(32).toString("hex");
const syntheticCustom="4b2d9ef16c05a73852fc9eb68134d2a0e81967fb240ac3d5a5ed8c2b1940376f";
const origin="https://xt.example.invalid",endpoint=origin+"/api/dialogue";
const request=(token,url=endpoint)=>new Request(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Solar-Dialogue-Protocol":"2","X-XT-Client-Hint":"voice"},body:'{"mode":"status"}'});
const fixture=t=>{const {DB,close}=createDB(":memory:");t.after(close);return {DB,MCP_ACCESS_TOKEN:rand(),SIRI_ACCESS_TOKEN:rand(),SOLAR_DIALOGUE_TOKEN:rand(),SOLAR_WEB_ADMIN_PASSWORD:rand()}};
const issue=(label="Jarvis iPhone",other={})=>({action:"issue",label,confirmed:true,...other});
const decode=code=>{assert.match(code,/^XT[12]\.[A-Za-z0-9_-]+$/);return JSON.parse(Buffer.from(code.slice(4),"base64url").toString("utf8"))};
const call=(env,body,o=origin)=>manageDialogueCodes(env,body,o);

test("independent XT pairing keys are one-time copy, scoped, hashed, revocable and legacy compatible",async t=>{
 const env=fixture(t);
 const a=await call(env,issue()),b=await call(env,issue("第二部手机"));assert.equal(a.status,200);assert.equal(b.status,200);
 const one=decode(a.body.code),two=decode(b.body.code);assert.deepEqual(Object.keys(one),["endpoint","token"]);assert.equal(one.endpoint,endpoint);assert.equal(two.endpoint,endpoint);
 assert.match(one.token,/^[a-f0-9]{64}$/);assert.match(two.token,/^[a-f0-9]{64}$/);assert.notEqual(one.token,two.token);assert.notEqual(one.token,env.SOLAR_DIALOGUE_TOKEN);
 const persisted=(await env.DB.prepare("SELECT * FROM dialogue_connection_codes").bind().all()).results;assert.equal(persisted.length,2);
 const hash=createHash("sha256").update("xt-dialogue-code-v1:"+one.token).digest("hex");
 assert.equal(persisted.find(x=>x.id===a.body.entry.id).token_hash,hash);
 const list=(await call(env,{action:"list"})).body;assert.equal(list.codes.length,2);assert.deepEqual(Object.keys(list.codes[0]),["id","label","created_at"]);
 for(const value of [a.body.code,b.body.code,one.token,two.token,env.SOLAR_DIALOGUE_TOKEN,env.MCP_ACCESS_TOKEN,hash]){
  assert.ok(!JSON.stringify(list).includes(value));
  if(value!==hash)assert.ok(!JSON.stringify(persisted).includes(value));
 }
 assert.equal(await dialogueCredentialKind(request(one.token),env),"issued");
 assert.equal(await dialogueCredentialKind(request(env.SOLAR_DIALOGUE_TOKEN),env),"legacy");
 for(const path of ["/mcp","/api/siri","/api/dialogue-codes","/api/monitor"])assert.equal(await dialogueAuthorized(request(one.token,origin+path),env),false);
 for(const wrong of [env.SIRI_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.SOLAR_WEB_ADMIN_PASSWORD,rand()])assert.equal(await dialogueAuthorized(request(wrong),env),false);
 const status=await siriApi(request(one.token),env,{dialogue:true,fetcher:()=>{throw Error("status must not infer")}});assert.equal(status.status,200);assert.equal((await status.json()).voice_capabilities,true);
 assert.equal((await call({...env,SOLAR_DIALOGUE_TOKEN:""},{action:"revoke",id:a.body.entry.id})).status,200); // can revoke while disabled
 assert.equal(await dialogueAuthorized(request(one.token),env),false);
 assert.equal(await dialogueAuthorized(request(two.token),env),true);
 assert.equal(await dialogueAuthorized(request(env.SOLAR_DIALOGUE_TOKEN),env),true);
 assert.equal((await call(env,{action:"list"})).body.codes.length,1);
 assert.equal(await dialogueAuthorized(request(two.token),{...env,SOLAR_DIALOGUE_TOKEN:""}),true); // independent of legacy
 assert.equal(await dialogueAuthorized(request(two.token),{...env,DB:null}),false);
 assert.equal(await dialogueAuthorized(request(env.SOLAR_DIALOGUE_TOKEN),{...env,DB:null}),true);
});

test("issuance rejects non-exact/nonpublic HTTPS origin, disabled service, malformed and low-entropy custom input",async t=>{
 const env={...fixture(t),SOME_API_KEY:syntheticCustom};
 for(const bad of ["http://xt.example.invalid","https://127.0.0.1","https://box.local","https://xt.example.invalid:444","https://xt.example.invalid/","https://xt.example.invalid?x=y","https://user@xt.example.invalid","https://xt.example.invalid#secret"])
  assert.equal((await call(env,issue("test"),bad)).body.reason,"https_origin_required",bad);
 for(const body of [{...issue(),confirmed:false},{...issue(),endpoint:"https://evil.invalid/api/dialogue"},{...issue(),label:"https://example.invalid"},{...issue(),label:"\u0000"}])
  assert.notEqual((await call(env,body)).status,200);
 for(const input of ["qjw951215","a".repeat(64),"0123456789abcdef".repeat(4),"0123".repeat(16),"f".repeat(63)+"a",123])
  assert.equal((await call(env,issue("test",{custom_token:input}))).body.reason,"invalid_custom_token");
 assert.equal((await call(env,issue("test",{custom_token:syntheticCustom.toUpperCase()}))).body.reason,"token_unavailable");
 assert.equal((await call({...env,MCP_ACCESS_TOKEN:""},issue())).body.reason,"dialogue_not_configured");
 assert.equal((await call(env,issue("qjw951215"))).status,200);
});

test("advanced custom independently random key is canonical, rejects active and revoked duplicates, no raw token retained",async t=>{
 const env=fixture(t);
 const result=await call(env,issue("custom",{custom_token:syntheticCustom.toUpperCase()}));assert.equal(result.status,200);
 const {token}=decode(result.body.code);assert.equal(token,syntheticCustom);
 const list=await call(env,{action:"list"});assert.ok(!JSON.stringify(list).includes(token));
 const body=issue("duplicate",{custom_token:token});
 assert.equal((await call(env,body)).body.reason,"token_unavailable");
 await call(env,{action:"revoke",id:result.body.entry.id});
 assert.equal(await dialogueAuthorized(request(token),env),false);
 assert.equal((await call(env,body)).body.reason,"token_unavailable");
});

test("fresh owner without legacy key issues first scoped code, activates status and revokes back to disabled",async t=>{
 const {SOLAR_DIALOGUE_TOKEN:unused,...env}=fixture(t);
 const fetcher=()=>{throw Error("no inference in activation check")};
 assert.equal(await dialogueConfigured(env),false);
 assert.equal((await siriApi(request(rand()),env,{dialogue:true,fetcher})).status,503);
 const initial=(await call(env,{action:"list"})).body;assert.equal(initial.configured,false);assert.equal(initial.can_issue,true);
 const result=await call(env,issue("fresh"));assert.equal(result.status,200);
 const {token}=decode(result.body.code);
 assert.equal(await dialogueConfigured(env),true);
 assert.equal((await siriApi(request(token),env,{dialogue:true,fetcher})).status,200);
 // A misconfigured/colliding legacy key cannot disable independent scopes
 // or accidentally turn an administrator/Siri token into the legacy route.
 const collided={...env,SOLAR_DIALOGUE_TOKEN:env.SIRI_ACCESS_TOKEN};
 assert.equal(await dialogueConfigured(collided),true);
 assert.equal(await dialogueAuthorized(request(env.SIRI_ACCESS_TOKEN),collided),false);
 assert.equal(await dialogueAuthorized(request(token),collided),true);
 assert.equal((await call(env,{action:"revoke",id:result.body.entry.id})).status,200);
 assert.equal(await dialogueConfigured(env),false);
 assert.equal((await siriApi(request(token),env,{dialogue:true,fetcher})).status,503);
});

test("XT2 arbitrary custom content mixes independent random material; owner cutover rejects all v1 and legacy credentials",async t=>{
 const env=fixture(t);
 const old=await call(env,issue("old",{custom_token:syntheticCustom}));
 assert.match(old.body.code,/^XT1\./);
 const retired=decode(old.body.code).token;
 const strict={...env,XT_CONNECTION_CODE_V2_ONLY:"true"};
 assert.equal(await dialogueConfigured(strict),false);
 assert.equal(await dialogueAuthorized(request(retired),strict),false);
 assert.equal(await dialogueAuthorized(request(env.SOLAR_DIALOGUE_TOKEN),strict),false);
 assert.equal((await call(strict,{action:"list"})).body.codes.length,0);
 assert.equal((await call(strict,issue("old",{custom_token:rand()}))).body.reason,"legacy_custom_token_disabled");
 for(const bad of ["","   ","\u0000","\u202e","x".repeat(129),123,null]){
  assert.equal((await call(strict,issue("custom",{custom_content:bad}))).body.reason,"invalid_custom_content");
 }
 const content="XT 自定义！ABC123";
 const a=await call(strict,issue("custom 1",{custom_content:content}));
 const b=await call(strict,issue("custom 2",{custom_content:content}));
 const c=await call(strict,issue("auto"));
 for(const result of [a,b,c]){
  assert.equal(result.status,200);assert.match(result.body.code,/^XT2\./);
  assert.equal(await dialogueCredentialKind(request(decode(result.body.code).token),strict),"issued");
 }
 assert.equal(new Set([a,b,c].map(x=>decode(x.body.code).token)).size,3);
 const rows=(await strict.DB.prepare("SELECT * FROM dialogue_connection_codes").bind().all()).results;
 assert.equal(rows.filter(r=>r.format_version===2).length,3);
 assert.equal(rows.filter(r=>r.format_version===1).length,1);
 assert.ok(!JSON.stringify(rows).includes(content));
 assert.ok(!JSON.stringify([a,b,c]).includes(content));
 assert.equal((await call(strict,{action:"list"})).body.codes.length,3);
 assert.equal((await call(strict,{action:"revoke",id:a.body.entry.id})).status,200);
 assert.equal(await dialogueAuthorized(request(decode(a.body.code).token),strict),false);
 assert.equal(await dialogueAuthorized(request(decode(b.body.code).token),strict),true);
 assert.equal(await dialogueAuthorized(request(env.MCP_ACCESS_TOKEN),strict),false);
 assert.equal(await dialogueAuthorized(request(env.SIRI_ACCESS_TOKEN),strict),false);
});
