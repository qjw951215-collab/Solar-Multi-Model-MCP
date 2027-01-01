import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from '../lib/sqlite.mjs';
import {authorizeNativeModels,nativeModelProjection,nativeModelsOverview} from '../worker/native-admin-models.mjs';
import {routeStatuses} from '../lib/config-schema.mjs';
const enc=new TextEncoder(),b64=x=>Buffer.from(x).toString('base64url'),now=Date.now();
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const key=await crypto.subtle.exportKey('jwk',pair.publicKey);key.kid=b64(await crypto.subtle.digest('SHA-256',enc.encode(key.x+'.'+key.y)));
const origin='https://models.synthetic.invalid',issuer='https://hub.synthetic.invalid',sub='synthetic-owner';
const env={JT_NATIVE_MODEL_ADMIN_ENABLED:'true',MCP_HUB_CLIENT_ID:'solar',MCP_HUB_ISSUER:issuer,MCP_HUB_OWNER_SUB:sub,PUBLIC_ORIGIN:origin,MCP_HUB_PUBLIC_URL:origin,JT_NATIVE_HUB_PUBLIC_JWK:JSON.stringify(key)};
const sign=async(extra={},header={})=>{
 const h=b64(enc.encode(JSON.stringify({alg:'ES256',typ:'jt-native-admin+jwt',kid:key.kid,...header})));
 const iat=Math.floor(now/1000), p=b64(enc.encode(JSON.stringify({iss:issuer,sub,aud:'solar:native-admin',destination:origin,scope:'models:read',iat,exp:iat+30,...extra})));
 const data=h+'.'+p;return data+'.'+b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,enc.encode(data)));
};
test('native model read proof is exact, separate from cloud ops permissions and never a write capability',async()=>{
 const proof=await sign();assert.equal(await authorizeNativeModels(env,proof,now),true);
 for(const claims of [{aud:'cloud-ops:native-admin'},{scope:'models:write'},{sub:'another-owner'},{destination:'https://other.synthetic.invalid'},{iss:'https://other.synthetic.invalid'}])assert.equal(await authorizeNativeModels(env,await sign(claims),now),false);
 assert.equal(await authorizeNativeModels(env,await sign({}, {crit:['arbitrary']}),now),false);
 assert.equal(await authorizeNativeModels({...env,JT_NATIVE_MODEL_ADMIN_ENABLED:'false'},proof,now),false);
 assert.equal(await authorizeNativeModels(env,proof,now+31000),false);
});
test('metadata projection is bounded, preserves source/model identifiers and never exposes credentials',()=>{
 const output=nativeModelProjection([{tool:'fixture',label:'Fixture',model:'test-model',provider_id:'fixture-provider',provider:'Fixture',state:'ready',ownerEnabled:true,keyConfigured:true,health:{last_status:'ok',updated_at:now,secret:'never-send'},secret:'never-send'}],now);
 assert.equal(output.models[0].id,'fixture');assert.equal(output.models[0].health.observedAt,now);assert.equal(output.models[0].health.verifiedAt,null);assert.ok(!JSON.stringify(output).includes('never-send'));
 assert.throws(()=>nativeModelProjection(Array(129).fill({tool:'fixture'})));
});
test('real SQLite model configuration and health are returned with local reads only',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);
 const cfg={...env,DB,GEMINI_API_KEY:'test-only-secret-key',GEMINI_FREE_TIER_CONFIRMED:'true'};
 const proof=await sign();let loads=0;
 const load=async e=>{loads++;return {env:e,error:null}};
 await assert.rejects(nativeModelsOverview(cfg,'invalid',{now:()=>now,load}));assert.equal(loads,0);
 const first=await nativeModelsOverview(cfg,proof,{now:()=>now,load});
 const gemini=first.models.find(r=>r.id==='gemini');assert.ok(gemini);assert.equal(gemini.configured,true);assert.equal(gemini.state,routeStatuses(cfg).gemini.state);assert.ok(!JSON.stringify(first).includes(cfg.GEMINI_API_KEY));
 await DB.prepare('INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,?,?,?)').bind('gemini',0,0,now).run();
 const after=await nativeModelsOverview(cfg,proof,{now:()=>now,load});assert.equal(after.models.find(r=>r.id==='gemini').state,'disabled_by_owner');
});
