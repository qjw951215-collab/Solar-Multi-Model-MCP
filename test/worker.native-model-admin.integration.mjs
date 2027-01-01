import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
const origin='https://models.synthetic.invalid',issuer='https://hub.synthetic.invalid',sub='synthetic-owner-id-only-test';
const E=new TextEncoder(),b64=v=>Buffer.from(v).toString('base64url');
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);jwk.kid=b64(await crypto.subtle.digest('SHA-256',E.encode(jwk.x+'.'+jwk.y)));
const now=Math.floor(Date.now()/1000);
async function proof(extra={}){
 const h=b64(E.encode(JSON.stringify({alg:'ES256',typ:'jt-native-admin+jwt',kid:jwk.kid})));
 const p=b64(E.encode(JSON.stringify({iss:issuer,sub,aud:'solar:native-admin',destination:origin,scope:'models:read',iat:now,exp:now+30,...extra})));
 const input=h+'.'+p;return input+'.'+b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,E.encode(input)));
}
let outbound=0;
const mf=new Miniflare(convertV4MiniflareOptions({outboundService:async()=>{outbound++;throw Error('No upstream calls')},workers:[
 {name:'hub-driver',modules:true,script:`export default {async fetch(req,env){try{return Response.json(await env.MODELS.models(await req.text()))}catch{return new Response('denied',{status:403})}}}`,compatibilityDate:'2026-12-24',serviceBindings:{MODELS:{name:'solar-native-fixture',entrypoint:'JTNativeModelAdmin'}}},
 {name:'solar-native-fixture',modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],bindings:{MCP_ACCESS_TOKEN:'synthetic-access-'+randomBytes(32).toString('hex'),MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),GEMINI_API_KEY:'synthetic-private-key-never-forward',GEMINI_FREE_TIER_CONFIRMED:'true',MCP_HUB_CLIENT_ID:'solar',MCP_HUB_ISSUER:issuer,MCP_HUB_OWNER_SUB:sub,PUBLIC_ORIGIN:origin,MCP_HUB_PUBLIC_URL:origin,JT_NATIVE_MODEL_ADMIN_ENABLED:'true',JT_NATIVE_HUB_PUBLIC_JWK:JSON.stringify(jwk)},serviceBindings:{ASSETS:async()=>new Response('not used',{status:404})}}
]}));
try{
 const db=await mf.getD1Database('DB','solar-native-fixture');
 for(const f of ['0000_mcp_invocation_monitor.sql','0001_solar_provider_settings.sql','0002_route_health.sql','0003_route_preferences.sql','0004_daily_route_budgets.sql']){
  const text=await readFile('drizzle/'+f,'utf8');for(const s of text.replaceAll('--> statement-breakpoint','').split(';'))if(s.trim())await db.prepare(s).run()
 }
 const r=await mf.dispatchFetch(issuer+'/models',{method:'POST',body:await proof()});assert.equal(r.status,200,await r.clone().text());const data=await r.json(),gemini=data.models.find(m=>m.id==='gemini');assert.ok(gemini.configured);assert.equal(gemini.state,'ready');assert.ok(!JSON.stringify(data).includes('synthetic-private-key'));
 assert.equal((await mf.dispatchFetch(issuer+'/models',{method:'POST',body:await proof({aud:'cloud-ops:native-admin'})})).status,403);
 const solar=await mf.getWorker('solar-native-fixture');assert.equal((await solar.fetch(origin+'/api/admin/solar/models')).status,404);
 assert.equal(outbound,0);console.log('PASS actual model Worker named RPC, exact proof, D1 model metadata, no public route/no external calls');
}finally{await mf.dispose()}
