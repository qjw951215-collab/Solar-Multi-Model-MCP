import assert from "node:assert/strict";
import {Miniflare,convertV4MiniflareOptions} from "miniflare";
import {readFile} from "node:fs/promises";
import {base64url,sha256} from "../lib/hub-rp.mjs";
const E=new TextEncoder(),origin="https://solar.example.invalid",issuer="https://hub.example.invalid",owner="synthetic_worker_owner_1234";
const mcpToken="synthetic-mcp-token-do-not-use-0000000000",adminPassword="synthetic-independent-admin-000000000000";
const clientSecret="a".repeat(64),stateKey="b".repeat(64);
const k=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
const jwk={...await crypto.subtle.exportKey("jwk",k.publicKey),kid:"testkey",alg:"ES256",use:"sig"};
let pending,used=new Set(),calls=0;
async function token(){
 const now=Math.floor(Date.now()/1000),h=base64url(E.encode(JSON.stringify({alg:"ES256",kid:jwk.kid}))),p=base64url(E.encode(JSON.stringify({iss:issuer,aud:"solar",sub:owner,nonce:pending.get("nonce"),iat:now,exp:now+120,auth_time:now,jti:"synthetictest"})));
 return h+"."+p+"."+base64url(new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},k.privateKey,E.encode(h+"."+p))));
}
const mf=new Miniflare(convertV4MiniflareOptions({
 modules:true,scriptPath:".worker-build/index.js",compatibilityDate:"2026-12-24",compatibilityFlags:["nodejs_compat"],kvNamespaces:["OAUTH_KV"],d1Databases:["DB"],
 bindings:{MCP_ACCESS_TOKEN:mcpToken,SOLAR_WEB_ADMIN_PASSWORD:adminPassword,MCP_SETTINGS_ENCRYPTION_KEY:"c".repeat(64),MCP_HUB_ISSUER:issuer,MCP_HUB_PUBLIC_URL:origin,MCP_HUB_CLIENT_ID:"solar",MCP_HUB_CLIENT_SECRET:clientSecret,MCP_HUB_SESSION_KEY:stateKey,MCP_HUB_OWNER_SUB:owner,PUBLIC_ORIGIN:origin},
 serviceBindings:{ASSETS:async req=>new Response(await readFile("dist"+new URL(req.url).pathname),{headers:{"Content-Type":"text/html"}})},
 outboundService:async req=>{
  calls++;const url=new URL(req.url);assert.equal(url.origin,issuer);
  if(url.pathname==="/jwks")return Response.json({keys:[jwk]});
  assert.equal(req.headers.get("authorization"),"Basic "+btoa("solar:"+clientSecret));
  if(url.pathname==="/connection/verify")return Response.json({ok:true});
  assert.equal(url.pathname,"/token");const f=new URLSearchParams(await req.text());
  assert.equal(f.get("redirect_uri"),origin+"/sso/callback");assert.equal(await sha256(f.get("code_verifier")),pending.get("code_challenge"));
  if(used.has(f.get("code")))return Response.json({error:"invalid_grant"},{status:400});
  used.add(f.get("code"));return Response.json({id_token:await token(),token_type:"Bearer",scope:"openid",expires_in:120,access_token:"T".repeat(43)});
 }
}));
const r=(path,opt={})=>mf.dispatchFetch(origin+path,{redirect:"manual",...opt});
try{
 const page=await(await r("/monitor")).text();assert.match(page,/href="\/sso\/login"/);assert.match(page,/fallback-login/);
 const start=await r("/sso/login");assert.equal(start.status,303);pending=new URL(start.headers.get("location")).searchParams;
 const stateCookie=start.headers.get("set-cookie").split(";")[0];
 const callback=state=>r("/sso/callback?"+new URLSearchParams({code:"A".repeat(43),state,iss:issuer}),{headers:{cookie:stateCookie}});
 assert.equal((await callback("B".repeat(43))).status,400);assert.equal(calls,0);
 const result=await callback(pending.get("state"));assert.equal(result.status,303,await result.clone().text());
 const cookies=result.headers.getSetCookie();assert.equal(cookies.length,2);
 const session=cookies.find(c=>c.startsWith("__Host-solar_hub_session="));assert.ok(session);assert.match(session,/HttpOnly; Secure; SameSite=Lax/);
 const headers={cookie:session.split(";")[0]};
 assert.equal((await r("/monitor",{headers})).status,200);const setupPage=await(await r("/setup",{headers})).text();assert.equal((setupPage.match(/href="\/hub"/g)||[]).length,1);assert.match(setupPage,/admin-hub-link.*总控制台/);assert.match(setupPage,/admin-monitor-link/);
 assert.deepEqual(await(await r("/api/hub-link",{headers})).json(),{configured:true});
 assert.equal((await r("/mcp",{method:"POST",headers:{...headers,"content-type":"application/json"},body:"{}"})).status,401);
 assert.equal((await r("/api/routes",{method:"POST",headers:{...headers,origin:"https://evil.invalid","content-type":"application/json"},body:"{}"})).status,403);
 assert.equal((await callback(pending.get("state"))).status,400);
 const callsBefore=calls;
 for(const q of ['?view=//evil.invalid','?view=access&view=providers','?next=/secret','?view=__proto__'])assert.equal((await r('/sso/login'+q)).status,400);
 assert.equal(calls,callsBefore);
 const targeted=await r('/sso/login?view=access');assert.equal(targeted.status,303);pending=new URL(targeted.headers.get('location')).searchParams;
 const targetedCookie=targeted.headers.get('set-cookie').split(';')[0];
 const targetResult=await r('/sso/callback?'+new URLSearchParams({code:'D'.repeat(43),state:pending.get('state'),iss:issuer}),{headers:{cookie:targetedCookie}});
 assert.equal(targetResult.status,303);assert.equal(targetResult.headers.get('location'),'/monitor?tab=xt');
 assert.ok(targetResult.headers.getSetCookie().some(c=>c.startsWith('__Host-solar_hub_session=')));
 const emergency=pass=>r("/login",{method:"POST",headers:{origin},body:new URLSearchParams({token:pass})});
 assert.equal((await emergency(mcpToken)).status,401);
 assert.equal((await emergency(adminPassword)).status,303);
 const logout=await r("/logout",{method:"POST",headers:{...headers,origin}});assert.equal(logout.status,303);assert.ok(logout.headers.getSetCookie().some(c=>c.startsWith("__Host-solar_hub_session=;")));
 console.log("Worker Hub SSO integration passed: exact issuer/audience / PKCE/state / replay / independent admin / MCP cookie rejection / CSRF / Hub navigation. All outbound mocked.");
}finally{await mf.dispose()}
