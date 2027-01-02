import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHmac,createHash} from 'node:crypto';
const origin='https://models.synthetic.invalid',issuer='https://hub.synthetic.invalid',sub='synthetic-owner-id-only-test';
const E=new TextEncoder(),b64=v=>Buffer.from(v).toString('base64url');
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);jwk.kid=b64(await crypto.subtle.digest('SHA-256',E.encode(jwk.x+'.'+jwk.y)));
const now=Math.floor(Date.now()/1000);
async function proof(extra={}){
 const h=b64(E.encode(JSON.stringify({alg:'ES256',typ:'jt-native-admin+jwt',kid:jwk.kid})));
 const p=b64(E.encode(JSON.stringify({iss:issuer,sub,aud:'solar:native-admin',destination:origin,scope:'models:read',iat:now,exp:now+30,...extra})));
 const input=h+'.'+p;return input+'.'+b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,E.encode(input)));
}
const token='synthetic-access-'+randomBytes(32).toString('hex'),asyncKey=randomBytes(32).toString('hex');
let outbound=0;
const mf=new Miniflare(convertV4MiniflareOptions({outboundService:async()=>{outbound++;throw Error('No upstream calls')},workers:[
 {name:'hub-driver',modules:true,script:`export default {async fetch(req,env){try{const text=await req.text();return Response.json(new URL(req.url).pathname==='/details'?await env.MODELS.details(text):await env.MODELS.models(text))}catch{return new Response('denied',{status:403})}}}`,compatibilityDate:'2026-12-24',serviceBindings:{MODELS:{name:'solar-native-fixture',entrypoint:'JTNativeModelAdmin'}}},
 {name:'solar-native-fixture',modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],bindings:{MCP_ACCESS_TOKEN:token,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),GEMINI_API_KEY:'synthetic-private-key-never-forward',GEMINI_FREE_TIER_CONFIRMED:'true',MCP_HUB_CLIENT_ID:'solar',MCP_HUB_ISSUER:issuer,MCP_HUB_OWNER_SUB:sub,PUBLIC_ORIGIN:origin,MCP_HUB_PUBLIC_URL:origin,JT_NATIVE_MODEL_ADMIN_ENABLED:'true',JT_NATIVE_MODEL_DETAILS_ENABLED:'true',SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:asyncKey,JT_NATIVE_HUB_PUBLIC_JWK:JSON.stringify(jwk)},serviceBindings:{ASSETS:async()=>new Response('not used',{status:404})}}
]}));
try{
 const db=await mf.getD1Database('DB','solar-native-fixture');
 for(const f of ['0000_mcp_invocation_monitor.sql','0001_solar_provider_settings.sql','0002_route_health.sql','0003_route_preferences.sql','0004_daily_route_budgets.sql','0007_siri_preferences.sql','0008_official_quota_snapshots.sql','0014_dialogue_preferences.sql','0016_async_jobs.sql','0017_async_workflow_progress.sql']){
  const text=await readFile('drizzle/'+f,'utf8');for(const s of text.replace(/^\s*--.*$/gm,'').split(';'))if(s.trim())await db.prepare(s).run()
 }
 const r=await mf.dispatchFetch(issuer+'/models',{method:'POST',body:await proof()});assert.equal(r.status,200,await r.clone().text());const data=await r.json(),gemini=data.models.find(m=>m.id==='gemini');assert.ok(gemini.configured);assert.equal(gemini.state,'ready');assert.ok(!JSON.stringify(data).includes('synthetic-private-key'));
 assert.equal((await mf.dispatchFetch(issuer+'/models',{method:'POST',body:await proof({aud:'cloud-ops:native-admin'})})).status,403);
 const stamp=Date.now(),scope=createHash('sha256').update('mcp-monitor-v1:solar-owner').digest('hex');
 const jobScope=createHmac('sha256',Buffer.from(asyncKey,'hex')).update('owner-v1:solar-owner:'+token).digest('hex');
 await db.prepare("INSERT INTO dialogue_preferences(id,config_json,updated_at) VALUES(1,?,?)").bind(JSON.stringify({mode:'fixed',model:'gemini',fallback:false}),stamp).run();
 await db.prepare("INSERT INTO siri_preferences(id,config_json,updated_at) VALUES(1,?,?)").bind(JSON.stringify({version:2,quick:{mode:'custom',primary:'gemini',reviewers:[]},complex:{mode:'auto',primary:null,reviewers:[]},native:{quick:true,complex:false}}),stamp).run();
 await db.prepare("INSERT INTO official_quota_snapshots(provider,rows_json,source,checked_at) VALUES(?,?,?,?)").bind('aihubmix',JSON.stringify([{label:'账户余额',value:'$1.26'},{label:'备注',value:'worker-private-note'}]),'official_api',stamp).run();
 const inv=db.prepare("INSERT INTO mcp_invocations(id,scope,tool,model,provider,state,started_at,updated_at,dispatched) VALUES(?,?,?,?,?,?,?,?,?)");
 await inv.bind('private-owner-invocation',scope,'gemini_ask','private-model','private-provider','success',stamp,stamp,1).run();
 await inv.bind('foreign-invocation','foreign-scope','gemini_ask','foreign-model','foreign-provider','running',stamp,stamp,1).run();
 const job=db.prepare("INSERT INTO solar_async_jobs(id,owner,fingerprint,state,created_at,updated_at,expires_at,kind,total_steps,admitted_steps,settled_steps) VALUES(?,?,?,?,?,?,?,?,?,?,?)");
 await job.bind('private-job-id',jobScope,'private-fingerprint','running',stamp,stamp,stamp+50000,'workflow',2,1,1).run();
 await job.bind('foreign-job-id','foreign-scope','foreign-fingerprint','queued',stamp,stamp,stamp+50000,'image',2,2,2).run();
 await db.prepare("INSERT INTO solar_async_payloads(job_id,kind,seq,iv,ciphertext) VALUES(?,?,?,?,?)").bind('private-job-id','request',0,'private-iv','private-payload').run();
 const details=await mf.dispatchFetch(issuer+'/details',{method:'POST',body:await proof()});assert.equal(details.status,200,await details.clone().text());const detail=await details.json();
 assert.equal(detail.source,'configuration_and_local_history_only');assert.equal(detail.providers.find(x=>x.id==='gemini').configured,true);
 assert.equal(detail.settings.dialogue.model,'gemini');assert.equal(detail.settings.siri.quick.primary,'gemini');
 assert.deepEqual(detail.balances.find(x=>x.providerId==='aihubmix').rows,[{label:'账户余额',value:'$1.26'}]);
 assert.equal(detail.history.available,true);assert.equal(detail.history.events.length,1);assert.equal(detail.history.events[0].routeId,'gemini');
 assert.equal(detail.jobs.available,true);assert.equal(detail.jobs.events.length,1);assert.equal(detail.jobs.events[0].totalSteps,2);
 assert.ok(!/private-|foreign-|synthetic-access-/g.test(JSON.stringify(detail)));
 assert.equal((await mf.dispatchFetch(issuer+'/details',{method:'POST',body:await proof({scope:'models:write'})})).status,403);
 assert.equal((await mf.dispatchFetch(issuer+'/details',{method:'POST',body:await proof({sub:'other-owner'})})).status,403);
 assert.equal((await db.prepare("SELECT count(*) n FROM solar_async_payloads").first()).n,1);
 const solar=await mf.getWorker('solar-native-fixture');assert.equal((await solar.fetch(origin+'/api/admin/solar/models')).status,404);
 assert.equal((await solar.fetch(origin+'/api/admin/solar/details')).status,404);
 assert.ok([401,403].includes((await solar.fetch(origin+'/setup/save',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'token=synthetic&provider=gemini'})).status));
 assert.equal(outbound,0);console.log('PASS actual model Worker named RPCs, exact proofs, D1 settings/official snapshots and scoped history, no writes/public route/external calls');
}finally{await mf.dispose()}
