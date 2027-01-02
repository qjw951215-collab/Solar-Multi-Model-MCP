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
const adminPassword='synthetic-independent-owner-password-only-fixture';
const token='synthetic-access-'+randomBytes(32).toString('hex'),asyncKey=randomBytes(32).toString('hex');
let outbound=0;
const mf=new Miniflare(convertV4MiniflareOptions({outboundService:async()=>{outbound++;throw Error('No upstream calls')},workers:[
 {name:'hub-driver',routes:['hub.synthetic.invalid/*'],modules:true,script:`export default {async fetch(req,env){try{const text=await req.text(),path=new URL(req.url).pathname;if(path==='/prepare'||path==='/intent-status'){const {proof,args}=JSON.parse(text);return Response.json(path==='/prepare'?await env.MODELS.prepareRouteIntent(proof,args):await env.MODELS.routeIntentStatus(proof,args))}return Response.json(path==='/details'?await env.MODELS.details(text):await env.MODELS.models(text))}catch{return new Response('denied',{status:403})}}}`,compatibilityDate:'2026-12-24',serviceBindings:{MODELS:{name:'solar-native-fixture',entrypoint:'JTNativeModelAdmin'}}},
 {name:'solar-native-fixture',routes:['models.synthetic.invalid/*'],modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],bindings:{MCP_ACCESS_TOKEN:token,SOLAR_WEB_ADMIN_PASSWORD:adminPassword,JT_NATIVE_MODEL_INTENTS_ENABLED:'true',MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),GEMINI_API_KEY:'synthetic-private-key-never-forward',GEMINI_FREE_TIER_CONFIRMED:'true',MCP_HUB_CLIENT_ID:'solar',MCP_HUB_ISSUER:issuer,MCP_HUB_OWNER_SUB:sub,PUBLIC_ORIGIN:origin,MCP_HUB_PUBLIC_URL:origin,JT_NATIVE_MODEL_ADMIN_ENABLED:'true',JT_NATIVE_MODEL_DETAILS_ENABLED:'true',SOLAR_APP_RELEASE_REPOSITORY:'example-owner/example-app',XT_CONNECTION_CODE_V2_ONLY:'true',SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:asyncKey,JT_NATIVE_HUB_PUBLIC_JWK:JSON.stringify(jwk)},serviceBindings:{ASSETS:async()=>new Response('not used',{status:404})}}
]}));
try{
 const db=await mf.getD1Database('DB','solar-native-fixture');
 for(const f of ['0000_mcp_invocation_monitor.sql','0001_solar_provider_settings.sql','0002_route_health.sql','0003_route_preferences.sql','0004_daily_route_budgets.sql','0007_siri_preferences.sql','0008_official_quota_snapshots.sql','0014_dialogue_preferences.sql','0015_app_release_manifest.sql','0016_async_jobs.sql','0017_async_workflow_progress.sql','0018_dialogue_connection_codes.sql','0019_dialogue_code_version.sql','0021_native_model_route_intents.sql']){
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
 await db.prepare("INSERT INTO dialogue_connection_codes(id,label,token_hash,created_at,format_version) VALUES(?,?,?,?,?)").bind('private-code-id','private-code-label','private-code-hash',stamp,2).run();
 await db.prepare("INSERT INTO app_release_manifest(id,manifest_json,updated_at) VALUES(1,?,?)").bind(JSON.stringify({version:'1.2.3',build:17,download_url:'https://github.com/example-owner/example-app/releases/download/v1.2.3/example.ipa',sha256:'a'.repeat(64),size_bytes:12345,release_notes:'private-release-notes'}),stamp).run();
 const details=await mf.dispatchFetch(issuer+'/details',{method:'POST',body:await proof()});assert.equal(details.status,200,await details.clone().text());const detail=await details.json();
 assert.equal(detail.source,'configuration_and_local_history_only');assert.equal(detail.providers.find(x=>x.id==='gemini').configured,true);
 assert.equal(detail.settings.dialogue.model,'gemini');assert.equal(detail.settings.siri.quick.primary,'gemini');
 assert.deepEqual(detail.balances.find(x=>x.providerId==='aihubmix').rows,[{label:'账户余额',value:'$1.26'}]);
 assert.equal(detail.history.available,true);assert.equal(detail.history.events.length,1);assert.equal(detail.history.events[0].routeId,'gemini');
 assert.equal(detail.xt.connection.activeCount,1);assert.equal(detail.xt.release.manifest.version,'1.2.3');assert.equal(detail.xt.release.manifest.build,17);assert.equal(detail.xt.release.manifest.sizeBytes,12345);assert.ok(!JSON.stringify(detail.xt).includes('example-owner'));
 assert.equal(detail.jobs.available,true);assert.equal(detail.jobs.events.length,1);assert.equal(detail.jobs.events[0].totalSteps,2);
 assert.ok(!/private-|foreign-|synthetic-access-/g.test(JSON.stringify(detail)));
 assert.equal((await mf.dispatchFetch(issuer+'/details',{method:'POST',body:await proof({scope:'models:write'})})).status,403);
 assert.equal((await mf.dispatchFetch(issuer+'/details',{method:'POST',body:await proof({sub:'other-owner'})})).status,403);
 assert.equal((await db.prepare("SELECT count(*) n FROM solar_async_payloads").first()).n,1);
 const solar={fetch:(url,options={})=>mf.dispatchFetch(url,{redirect:'manual',...options})};assert.equal((await solar.fetch(origin+'/api/admin/solar/models')).status,404);
 assert.equal((await solar.fetch(origin+'/api/admin/solar/details')).status,404);
 assert.ok([401,403].includes((await solar.fetch(origin+'/setup/save',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'token=synthetic&provider=gemini'})).status));
 // A private named request can only prepare; a separate existing model
 // owner session and explicit same-origin CSRF page must commit the change.
 const routeArgs={route_id:'gemini',enabled:false,confirm_tier:false,revision:null,request_id:crypto.randomUUID()};
 const intentProof=async(scope,args)=>proof({scope,args_hash:b64(await crypto.subtle.digest('SHA-256',E.encode(JSON.stringify(Object.fromEntries(Object.keys(args).sort().map(k=>[k,args[k]]))))))});
 const native=(path,proof,args)=>mf.dispatchFetch(issuer+path,{method:'POST',body:JSON.stringify({proof,args})});
 assert.equal((await native('/prepare',await proof(),routeArgs)).status,403);
 const p=await native('/prepare',await intentProof('models:route:prepare',routeArgs),routeArgs);assert.equal(p.status,200,await p.clone().text());const intent=await p.json();assert.equal(intent.state,'pending');
 assert.equal((await db.prepare("SELECT count(*) n FROM route_preferences WHERE route_id='gemini'").first()).n,0);
 assert.equal((await native('/prepare',await intentProof('models:route:prepare',routeArgs),{...routeArgs,enabled:true})).status,403);
 const approval=origin+intent.confirmation_path;
 const unauth=await solar.fetch(approval);assert.equal(unauth.status,200);assert.doesNotMatch(await unauth.text(),/gemini/);
 assert.ok([401,403].includes((await solar.fetch(approval,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'decision=allow&confirm=yes'})).status));
 const login=await solar.fetch(origin+'/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded','Sec-Fetch-Site':'same-origin'},body:new URLSearchParams({token:adminPassword}),redirect:'manual'});assert.equal(login.status,303,await login.clone().text());const ownerCookie=login.headers.get('set-cookie').split(';')[0];
 const confirmation=await solar.fetch(approval,{headers:{Cookie:ownerCookie}});assert.equal(confirmation.status,200);const form=await confirmation.text();assert.match(form,/gemini/);const csrf=form.match(/name="csrf" value="([a-f0-9]{64})"/)?.[1];assert.ok(csrf);
 assert.equal((await solar.fetch(approval,{headers:{Cookie:ownerCookie,'Sec-Fetch-Dest':'iframe'}})).status,403);
 const decide=(csrfValue,originValue=origin,confirm='yes')=>solar.fetch(approval,{method:'POST',headers:{Cookie:ownerCookie,Origin:originValue,'Sec-Fetch-Site':'same-origin','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf:csrfValue,decision:'allow',confirm}),redirect:'manual'});
 assert.equal((await decide(csrf,'https://other.synthetic.invalid')).status,403);
 assert.equal((await decide('wrong')).status,403);assert.equal((await decide(csrf,origin,'no')).status,403);
 assert.equal((await db.prepare("SELECT count(*) n FROM route_preferences WHERE route_id='gemini'").first()).n,0);
 const decision=await decide(csrf);assert.equal(decision.status,200,await decision.clone().text());const first=await db.prepare("SELECT enabled,updated_at FROM route_preferences WHERE route_id='gemini'").first();assert.equal(first.enabled,0);
 assert.equal((await decide(csrf)).status,200);assert.deepEqual(await db.prepare("SELECT enabled,updated_at FROM route_preferences WHERE route_id='gemini'").first(),first);
 const statusArgs={id:intent.id},intentStatus=await native('/intent-status',await intentProof('models:route:status',statusArgs),statusArgs);assert.equal(intentStatus.status,200);assert.equal((await intentStatus.json()).state,'approved');
 console.log('PASS actual named model route intent + independent owner confirmation: no pre-approval mutation, wrong proof/Origin/CSRF denied, no replay.');
 assert.equal(outbound,0);console.log('PASS actual model Worker named RPCs, exact proofs, D1 settings/official snapshots and scoped history, no writes/public route/external calls');
}finally{await mf.dispose()}
