import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from '../lib/sqlite.mjs';
import {readFile} from 'node:fs/promises';
import {prepareNativeRouteIntent,nativeRouteIntentStatus,ownerRouteIntent,decideOwnerRouteIntent} from '../worker/native-model-route-intents.mjs';
const enc=new TextEncoder(),b64=x=>Buffer.from(x).toString('base64url'),now=Date.now();
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const key=await crypto.subtle.exportKey('jwk',pair.publicKey);key.kid=b64(await crypto.subtle.digest('SHA-256',enc.encode(key.x+'.'+key.y)));
const origin='https://models.synthetic.invalid',issuer='https://hub.synthetic.invalid',sub='synthetic-owner';
const envBase={JT_NATIVE_MODEL_ADMIN_ENABLED:'true',JT_NATIVE_MODEL_INTENTS_ENABLED:'true',MCP_HUB_CLIENT_ID:'solar',MCP_HUB_ISSUER:issuer,MCP_HUB_OWNER_SUB:sub,PUBLIC_ORIGIN:origin,MCP_HUB_PUBLIC_URL:origin,JT_NATIVE_HUB_PUBLIC_JWK:JSON.stringify(key),MCP_ACCESS_TOKEN:'synthetic-admin-token-for-fixture-only',MCP_ENABLED_TIERS:'all'};
const sign=async(scope,args,extra={})=>{
 const canonical=JSON.stringify(Object.fromEntries(Object.keys(args).sort().map(k=>[k,args[k]])));
 const args_hash=b64(await crypto.subtle.digest('SHA-256',enc.encode(canonical)));
 const h=b64(enc.encode(JSON.stringify({alg:'ES256',typ:'jt-native-admin+jwt',kid:key.kid})));
 const iat=Math.floor(now/1000),p=b64(enc.encode(JSON.stringify({iss:issuer,sub,aud:'solar:native-admin',destination:origin,scope,iat,exp:iat+30,args_hash,...extra})));
 const data=h+'.'+p;return data+'.'+b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,enc.encode(data)));
};
const fixture=async t=>{const {DB,close}=createDB(':memory:');t.after(close);for(const q of (await readFile(new URL('../drizzle/0021_native_model_route_intents.sql',import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'').split(';'))if(q.trim())await DB.prepare(q).bind().run();return {...envBase,DB}};
const input=over=>({route_id:'gemini',enabled:false,confirm_tier:false,revision:null,request_id:crypto.randomUUID(),...over});
const row=async env=>(await env.DB.prepare("SELECT * FROM route_preferences WHERE route_id='gemini'").bind().all()).results[0];

test('route intent preparation is exact owner-scoped, pending only, idempotent and independently disabled',async t=>{
 const env=await fixture(t),a=input(),proof=await sign('models:route:prepare',a);
 await assert.rejects(prepareNativeRouteIntent({...env,JT_NATIVE_MODEL_INTENTS_ENABLED:'false'},proof,a,now));
 await assert.rejects(prepareNativeRouteIntent(env,await sign('models:read',a),a,now));
 await assert.rejects(prepareNativeRouteIntent(env,await sign('models:route:prepare',a,{sub:'other-owner'}),a,now));
 await assert.rejects(prepareNativeRouteIntent(env,proof,{...a,enabled:true},now));
 const p=await prepareNativeRouteIntent(env,proof,a,now);
 assert.equal(p.state,'pending');assert.equal(await row(env),undefined);
 assert.equal((await prepareNativeRouteIntent(env,proof,a,now)).id,p.id);
 await assert.rejects(prepareNativeRouteIntent(env,await sign('models:route:prepare',{...a,enabled:true}),{...a,enabled:true},now));
 const status=await nativeRouteIntentStatus(env,await sign('models:route:status',{id:p.id}),{id:p.id},now);
 assert.equal(status.state,'pending');assert.equal(await row(env),undefined);
 await assert.rejects(nativeRouteIntentStatus(env,proof,{id:p.id},now));
});

test('exact owner confirmation atomically changes route once; stale revision, expiry and deny never write',async t=>{
 const env=await fixture(t),a=input(),b=input({enabled:true});
 const p=await prepareNativeRouteIntent(env,await sign('models:route:prepare',a),a,now);
 const q=await prepareNativeRouteIntent(env,await sign('models:route:prepare',b),b,now);
 const approved=await decideOwnerRouteIntent(env,p.id,'allow',now+10);
 assert.equal(approved.state,'approved');const first=await row(env);assert.equal(first.enabled,0);
 assert.deepEqual(await decideOwnerRouteIntent(env,p.id,'allow',now+100),approved);assert.deepEqual(await row(env),first);
 assert.equal((await decideOwnerRouteIntent(env,q.id,'allow',now+20)).state,'stale');assert.deepEqual(await row(env),first);
 const c=input({enabled:true,revision:first.updated_at});
 const r=await prepareNativeRouteIntent(env,await sign('models:route:prepare',c),c,now);
 assert.equal((await decideOwnerRouteIntent(env,r.id,'deny',now+30)).state,'denied');assert.deepEqual(await row(env),first);
 const d=input({enabled:true,revision:first.updated_at});
 const expired=await prepareNativeRouteIntent(env,await sign('models:route:prepare',d),d,now);
 assert.equal((await decideOwnerRouteIntent(env,expired.id,'allow',now+600001)).state,'expired');assert.deepEqual(await row(env),first);
});
