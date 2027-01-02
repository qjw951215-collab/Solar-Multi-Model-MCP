import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {request as httpRequest} from "node:http";
import {makeServer} from "../server.mjs";
import {createDB} from "../lib/sqlite.mjs";
import {hubDestination,solarHubConfig} from "../lib/hub-link.mjs";
import {base64url,sha256} from "../lib/hub-rp.mjs";
const token="local-test-access-key-only-not-a-real-secret";
const issuer="https://hub.example.invalid",publicUrl="https://solar.example.invalid",owner="synthetic_owner_123456789";
const emergencyPassword="independent-synthetic-web-admin-password-000";
const config={MCP_ACCESS_TOKEN:token,SOLAR_WEB_ADMIN_PASSWORD:emergencyPassword,MCP_HUB_ISSUER:issuer,MCP_HUB_PUBLIC_URL:publicUrl,MCP_HUB_CLIENT_ID:"solar",MCP_HUB_CLIENT_SECRET:"a".repeat(64),MCP_HUB_SESSION_KEY:"b".repeat(64),MCP_HUB_OWNER_SUB:owner};
const E=new TextEncoder();
// Undici intentionally rewrites Host; use native loopback HTTP to model
// a trusted reverse proxy preserving the configured public Host.
function request(url,opt={}){
 return new Promise((resolve,reject)=>{
  const body=opt.body===undefined?null:String(opt.body);
  const req=httpRequest(url,{method:opt.method??"GET",headers:{...opt.headers,...(body?{"Content-Length":Buffer.byteLength(body),"Content-Type":opt.headers?.["content-type"]??"application/x-www-form-urlencoded"}:{})}},res=>{
   const chunks=[];res.on("data",c=>chunks.push(c));res.on("end",()=>{
    const headers=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)headers.append(res.rawHeaders[i],res.rawHeaders[i+1]);
    resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers}));
   });
  });req.on("error",reject);req.end(body);
 });
}
async function fixture(t,env,fetcher){
 const {DB,close}=createDB(":memory:");
 const s=makeServer(env,{DB,fetcher});s.listen(0,"127.0.0.1");await once(s,"listening");t.after(()=>{s.closeAllConnections();s.close();close()});
 return "http://127.0.0.1:"+s.address().port;
}
test("configured Hub address and credentials fail closed, no open redirect",()=>{
 for(const raw of [undefined,"","http://hub.example.invalid","https://hub.example.invalid/path","https://user:secret@hub.example.invalid","https://hub.example.invalid?token=secret","https://hub.example.invalid/#fragment","javascript:alert(1)","//hub.example.invalid"])assert.equal(hubDestination({MCP_HUB_ISSUER:raw}),null,raw);
 assert.equal(hubDestination(config),issuer+"/");assert.deepEqual(solarHubConfig({...config,MCP_ACCESS_TOKEN:"a".repeat(64)}),{});
 assert.deepEqual(solarHubConfig({...config,MCP_HUB_CLIENT_ID:"other"}),{});
});
test("real Node browser routes: Hub primary login, state/host/auth/audience/one-use code, local-only session and emergency login",async t=>{
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const jwk={...await crypto.subtle.exportKey("jwk",keys.publicKey),kid:"testkey",alg:"ES256",use:"sig"};
 let pending,used=new Set(),calls=[],audience="solar";
 const signed=async()=>{
  const now=Math.floor(Date.now()/1000);
  const h=base64url(E.encode(JSON.stringify({alg:"ES256",kid:jwk.kid,typ:"JWT"})));
  const p=base64url(E.encode(JSON.stringify({iss:issuer,aud:audience,sub:owner,nonce:pending.get("nonce"),iat:now,exp:now+120,auth_time:now,jti:"testjti"})));
  return h+"."+p+"."+base64url(new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},keys.privateKey,E.encode(h+"."+p))));
 };
 const f=async(url,opt)=>{
  calls.push(url);
  assert.equal(opt.redirect,"error");
  if(url===issuer+"/jwks")return Response.json({keys:[jwk]});
  if(url===issuer+"/connection/verify")return Response.json({ok:true});
  assert.equal(url,issuer+"/token");const form=new URLSearchParams(opt.body);
  assert.equal(opt.headers.Authorization,"Basic "+btoa("solar:"+config.MCP_HUB_CLIENT_SECRET));
  assert.equal(form.get("redirect_uri"),publicUrl+"/sso/callback");
  assert.equal(await sha256(form.get("code_verifier")),pending.get("code_challenge"));
  if(used.has(form.get("code")))return Response.json({error:"invalid_grant"},{status:400});
  used.add(form.get("code"));return Response.json({id_token:await signed(),token_type:"Bearer",scope:"openid",expires_in:120,access_token:"T".repeat(43)});
 };
 const base=await fixture(t,config,f),headers={host:"solar.example.invalid"};
 const page=await(await request(base+"/monitor",{headers})).text();assert.match(page,/href="\/sso\/login"/);assert.match(page,/<details class="fallback-login">/);assert.ok(!page.includes(config.MCP_HUB_CLIENT_SECRET));
 assert.equal((await request(base+"/sso/login",{redirect:"manual"})).status,400);
 const start=async(view)=>{
  const r=await request(base+"/sso/login"+(view?'?view='+view:''),{headers,redirect:"manual"});assert.equal(r.status,303);
  pending=new URL(r.headers.get("location")).searchParams;
  assert.equal(pending.get("client_id"),"solar");assert.equal(pending.get("code_challenge_method"),"S256");
  const cookie=r.headers.get("set-cookie");assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/i);return cookie.split(";")[0];
 };
 const callback=(cookie,code,state=pending.get("state"))=>request(base+"/sso/callback?"+new URLSearchParams({code,state,iss:issuer}),{headers:{...headers,cookie},redirect:"manual"});
 let jar=await start();
 assert.equal((await callback(jar,"A".repeat(43),"B".repeat(43))).status,400);assert.equal(calls.length,0);
 audience="other";let invalid=await callback(jar,"A".repeat(43));assert.equal(invalid.status,400);assert.ok(!invalid.headers.getSetCookie().some(c=>c.startsWith("__Host-solar_hub_session=")));
 audience="solar";jar=await start();
 const accepted=await callback(jar,"C".repeat(43));assert.equal(accepted.status,303,await accepted.clone().text());assert.equal(accepted.headers.get("location"),"/monitor");
 const cookies=accepted.headers.getSetCookie();assert.equal(cookies.length,2);const local=cookies.find(c=>c.startsWith("__Host-solar_hub_session="));assert.match(local,/HttpOnly; Secure; SameSite=Lax/);
 const auth={...headers,cookie:local.split(";")[0]};
 assert.deepEqual(await(await request(base+"/api/hub-link",{headers:auth})).json(),{configured:true});
 const setupPage=await(await request(base+"/setup",{headers:auth})).text();assert.equal((setupPage.match(/href="\/hub"/g)||[]).length,1);assert.match(setupPage,/admin-hub-link.*总控制台/);assert.match(setupPage,/admin-monitor-link/);
 const jump=await request(base+"/hub?next=https://evil.invalid",{headers:auth,redirect:"manual"});assert.equal(jump.status,303);assert.equal(jump.headers.get("location"),issuer+"/");assert.equal(jump.headers.get("referrer-policy"),"no-referrer");
 assert.equal((await request(base+"/mcp",{method:"POST",headers:{...auth,"content-type":"application/json"},body:"{}"})).status,401);
 assert.equal((await request(base+"/api/routes",{method:"POST",headers:{...auth,origin:"https://evil.invalid","content-type":"application/json"},body:"{}"})).status,403);
 assert.equal((await callback(jar,"C".repeat(43))).status,400);
 // Explicit module UI navigation only. No arbitrary URL/redirect parameter
 // survives either the initial login or the encrypted OIDC transaction.
 for(const q of ['?view=https://evil.invalid','?view=access&view=providers','?view=access&next=/secret','?next=//evil.invalid','?view=__proto__','?view='])assert.equal((await request(base+'/sso/login'+q,{headers,redirect:'manual'})).status,400,q);
 for(const [i,view] of ['models','tasks','balance','history','access','settings','providers'].entries()){
  const targeted=await start(view),landing=await callback(targeted,String.fromCharCode(68+i).repeat(43));
  assert.equal(landing.status,303,view);
  const expected={models:'/monitor?tab=models',tasks:'/monitor?tab=siri',balance:'/monitor?tab=quota',history:'/monitor?tab=history',access:'/monitor?tab=xt',settings:'/monitor?tab=settings',providers:'/setup'};
  assert.equal(landing.headers.get('location'),expected[view]);
  assert.ok(landing.headers.getSetCookie().some(c=>c.startsWith('__Host-solar_hub_session=')));
 }
 const badCookie=local.split(";")[0].replace(/.$/,"!");
 assert.equal((await request(base+"/api/hub-link",{headers:{...headers,cookie:badCookie}})).status,401);
 const logout=await request(base+"/logout",{method:"POST",headers:auth});assert.equal(logout.status,303);assert.ok(logout.headers.getSetCookie().some(c=>c.startsWith("__Host-solar_hub_session=;")&&c.includes("Max-Age=0")));
 assert.equal((await request(base+"/login",{method:"POST",headers:{"sec-fetch-site":"cross-site"},body:new URLSearchParams({token})})).status,403);

 assert.equal((await request(base+"/api/hub-link",{headers:{authorization:"Bearer "+token}})).status,401);
 assert.equal((await request(base+"/login",{method:"POST",body:new URLSearchParams({token})})).status,401);
 const emergency=await request(base+"/login",{method:"POST",body:new URLSearchParams({token:emergencyPassword}),redirect:"manual"});assert.equal(emergency.status,303);assert.match(emergency.headers.get("set-cookie"),/solar_session=.*Secure/);
 const hubOnly=await fixture(t,{...config,SOLAR_WEB_ADMIN_PASSWORD:undefined},()=>{throw Error("network forbidden")});
 const hubPage=await(await request(hubOnly+"/monitor")).text();assert.match(hubPage,/href="\/sso\/login"/);assert.doesNotMatch(hubPage,/name="token"/);
 assert.equal((await request(hubOnly+"/login",{method:"POST",body:new URLSearchParams({token})})).status,401);
 const independent=await fixture(t,{MCP_ACCESS_TOKEN:token,SOLAR_WEB_ADMIN_PASSWORD:emergencyPassword},()=>{throw Error("network forbidden")});
 assert.equal((await request(independent+"/login",{method:"POST",body:new URLSearchParams({token})})).status,401);
 assert.equal((await request(independent+"/login",{method:"POST",body:new URLSearchParams({token:emergencyPassword})})).status,303);
 const absent=await fixture(t,{MCP_ACCESS_TOKEN:token},()=>{throw Error("network forbidden")});
 const fallback=await(await request(absent+"/monitor")).text();assert.doesNotMatch(fallback,/href="\/sso\/login"/);assert.match(fallback,/name="token"/);
});
