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

import {nativeModelsDetails} from '../worker/native-admin-model-details.mjs';
import {recordOfficialQuotaSnapshot} from '../lib/official-quota-snapshots.mjs';
import {recordSFBalance} from '../lib/sf-balance.mjs';
import {createHash,createHmac} from 'node:crypto';

test('native detail RPC is independently disabled, strictly owner-authorized, and never loads on denial',async()=>{
 const proof=await sign();let loads=0;const load=async()=>{loads++;throw Error('unexpected load')};
 const cfg={...env,MCP_ACCESS_TOKEN:'synthetic-admin-token-for-fixture-only'};
 for(const [candidate,token] of [
  [cfg,proof],[{...cfg,JT_NATIVE_MODEL_DETAILS_ENABLED:'false'},proof],
  [{...cfg,JT_NATIVE_MODEL_DETAILS_ENABLED:'true',MCP_ACCESS_TOKEN:''},proof],
  [{...cfg,JT_NATIVE_MODEL_DETAILS_ENABLED:'true'},await sign({scope:'models:write'})],
  [{...cfg,JT_NATIVE_MODEL_DETAILS_ENABLED:'true'},await sign({aud:'cloud-ops:native-admin'})],
  [{...cfg,JT_NATIVE_MODEL_DETAILS_ENABLED:'true'},await sign({sub:'foreign-owner'})],
  [{...cfg,JT_NATIVE_MODEL_DETAILS_ENABLED:'true',JT_NATIVE_MODEL_ADMIN_ENABLED:'false'},proof],
 ]){
   await assert.rejects(nativeModelsDetails(candidate,token,{now:()=>now,load}),/denied/);
 }
 assert.equal(loads,0);
});

test('details returns real local metadata only and excludes other owners, notes, payloads, IDs and unknown billing',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);
 const cfg={...env,DB,MCP_ACCESS_TOKEN:'synthetic-admin-token-for-fixture-only',GEMINI_API_KEY:'synthetic-model-secret-private',GEMINI_FREE_TIER_CONFIRMED:'true',JT_NATIVE_MODEL_DETAILS_ENABLED:'true',SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:'a'.repeat(64)};
 const scope=createHash('sha256').update('mcp-monitor-v1:solar-owner').digest('hex');
 const jobScope=createHmac('sha256',Buffer.from(cfg.SOLAR_ASYNC_ENCRYPTION_KEY,'hex')).update('owner-v1:solar-owner:'+cfg.MCP_ACCESS_TOKEN).digest('hex');
 const jobOtherScope=createHmac('sha256',Buffer.from(cfg.SOLAR_ASYNC_ENCRYPTION_KEY,'hex')).update('owner-v1:foreign-owner:'+cfg.MCP_ACCESS_TOKEN).digest('hex');
 await DB.prepare("INSERT INTO dialogue_preferences(id,config_json,updated_at) VALUES(1,?,?)").bind(JSON.stringify({mode:'fixed',model:'gemini',fallback:false}),now).run();
 await DB.prepare("INSERT INTO siri_preferences(id,config_json,updated_at) VALUES(1,?,?)").bind(JSON.stringify({version:2,quick:{mode:'custom',primary:'gemini',reviewers:[]},complex:{mode:'auto',primary:null,reviewers:[]},native:{quick:true,complex:false}}),now).run();
 await recordOfficialQuotaSnapshot(cfg,{provider:'aihubmix',source:'official_api',rows:[{label:'总可用余额',value:'$1.25'},{label:'账户累计使用',value:'$0.75'},{label:'备注',value:'private-owner-note'}]},now);
 await recordOfficialQuotaSnapshot(cfg,{provider:'groq',source:'official_console',rows:[{label:'日上限',value:'100 次'},{label:'剩余',value:'官方未公布'}]},now-86400000);
 await recordSFBalance(cfg,{balance:'2.30…'},now);
 const inv=DB.prepare("INSERT INTO mcp_invocations(id,scope,tool,model,provider,state,started_at,updated_at,dispatched,duration_ms,input_tokens,output_tokens,cost_usd,http_status,error_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
 for(let i=0;i<27;i++)await inv.bind('private-invocation-id-'+i,scope,i===0?'gemini_ask':i===1?'gemini_probe':i===2?'private-custom-model_ask':'gemini_ask','private-model-name','private-provider-name',i===0?'running':'success',now-200000-i,i===0?now-150000:now-i,1,200,10,20,null,200,'private-raw-error').run();
 await inv.bind('foreign-invocation-id','foreign-scope','gemini_ask','foreign-model','foreign-provider','success',now,now,1,100,999,999,17,200,null).run();
 const job=DB.prepare("INSERT INTO solar_async_jobs(id,owner,fingerprint,state,created_at,updated_at,expires_at,kind,total_steps,admitted_steps,settled_steps,cancel_requested) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
 await job.bind('private-job-id',jobScope,'private-job-fingerprint','running',now-1000,now-500,now+10000,'workflow',3,2,1,1).run();
 await job.bind('expired-job-id',jobScope,'expired-fingerprint','queued',now-1000,now-500,now-1,'image',1,0,0,0).run();
 await job.bind('foreign-job-id',jobOtherScope,'foreign-fingerprint','running',now,now,now+100000,'image',77,77,77,0).run();
 await DB.prepare('INSERT INTO solar_async_payloads(job_id,kind,seq,iv,ciphertext) VALUES(?,?,?,?,?)').bind('private-job-id','request',0,'private-IV','private-ciphertext').run();
 const seen=[];const readDB={prepare(sql){seen.push(sql);assert.match(sql,/^SELECT /i);return DB.prepare(sql)}};
 const guarded={...cfg,DB:readDB};
 const proof=await sign(),result=await nativeModelsDetails(guarded,proof,{now:()=>now,load:async e=>({env:e,settings:{},error:null})});
 assert.equal(result.source,'configuration_and_local_history_only');
 assert.equal(result.providers.find(p=>p.id==='gemini').configured,true);
 assert.equal(result.settings.dialogue.model,'gemini');assert.equal(result.settings.siri.quick.primary,'gemini');assert.equal(result.settings.siri.native.quick,true);
 assert.deepEqual(result.balances.find(p=>p.providerId==='aihubmix').rows,[{label:'总可用余额',value:'$1.25'},{label:'账户累计使用',value:'$0.75'}]);
 assert.deepEqual(result.balances.find(p=>p.providerId==='groq').rows,[{label:'日上限',value:'100 次'}]);
 assert.equal(result.balances.find(p=>p.providerId==='groq').stale,true);
 assert.equal(result.balances.find(p=>p.providerId==='siliconflow').rows[0].value,'¥2.30…');
 assert.equal(result.history.available,true);assert.equal(result.history.events.length,25);
 assert.equal(result.history.events[0].state,'unknown');assert.equal(result.history.events[0].billingUncertain,true);
 assert.equal(result.history.events[0].costUSD,null);assert.equal(result.history.events[1].kind,'probe');assert.equal(result.history.events[2].routeId,null);
 assert.equal(result.jobs.available,true);assert.equal(result.jobs.events.length,2);
 assert.equal(result.jobs.events[0].totalSteps,3);assert.equal(result.jobs.events[0].cancelRequested,true);
 assert.equal(result.jobs.events[1].stale,true);assert.ok(seen.every(s=>!s.includes('solar_async_payloads')));
 assert.ok(!/private-|foreign-|synthetic-model-secret|synthetic-admin-token/.test(JSON.stringify(result)));
 const missing=await nativeModelsDetails({...guarded,SOLAR_ASYNC_JOBS:'false'},proof,{now:()=>now,load:async e=>({env:e,settings:{},error:null})});
 assert.deepEqual(missing.jobs,{source:'local_async_metadata',available:false,events:[]});
 // If read took longer than the proof's lifetime, return nothing.
 let calls=0;await assert.rejects(nativeModelsDetails(guarded,proof,{now:()=>++calls<3?now:now+31000,load:async e=>({env:e,settings:{},error:null})}),/denied/);
});

test('details represents absent ledger/snapshots or invalid settings as unavailable rather than zero quota',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);
 await DB.prepare("INSERT INTO siri_preferences(id,config_json,updated_at) VALUES(1,?,?)").bind('{invalid-json',now).run();
 const cfg={...env,DB:{prepare(sql){if(/official_quota_snapshots|mcp_invocations/.test(sql))throw Error('fixture read failure');return DB.prepare(sql)}},MCP_ACCESS_TOKEN:'synthetic-admin-token-for-fixture-only',JT_NATIVE_MODEL_DETAILS_ENABLED:'true'};
 const result=await nativeModelsDetails(cfg,await sign(),{now:()=>now,load:async e=>({env:e,settings:{},error:null})});
 assert.equal(result.settings.siri,null);assert.equal(result.balancesAvailable,false);assert.deepEqual(result.balances,[]);
 assert.equal(result.history.available,false);assert.deepEqual(result.history.events,[]);
 assert.equal(result.jobs.available,false);
});

test('XT native metadata is aggregate, read-only and fails closed on unavailable storage',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);
 const cfg={...env,DB,MCP_ACCESS_TOKEN:'synthetic-admin-token-for-fixture-only',JT_NATIVE_MODEL_DETAILS_ENABLED:'true',XT_CONNECTION_CODE_V2_ONLY:'true',SOLAR_APP_RELEASE_REPOSITORY:'example-owner/example-app'};
 const insert=DB.prepare('INSERT INTO dialogue_connection_codes(id,label,token_hash,created_at,revoked_at,format_version) VALUES(?,?,?,?,?,?)');
 await insert.bind('fixture-1','private-label','private-hash-1',now-100,null,2).run();
 await insert.bind('fixture-2','private-label','private-hash-2',now-90,null,1).run();
 await insert.bind('fixture-3','private-label','private-hash-3',now-80,now,2).run();
 await DB.prepare('INSERT INTO app_release_manifest(id,manifest_json,updated_at) VALUES(1,?,?)').bind(JSON.stringify({version:'1.2.3',build:17,download_url:'https://github.com/example-owner/example-app/releases/download/v1.2.3/example.ipa',sha256:'a'.repeat(64),size_bytes:12345,release_notes:'private-notes'}),now).run();
 const queries=[];const wrapped={prepare(sql){queries.push(sql);assert.match(sql,/^SELECT /i);assert.doesNotMatch(sql,/token_hash|label/);return DB.prepare(sql)}};
 const proof=await sign(),result=await nativeModelsDetails({...cfg,DB:wrapped},proof,{now:()=>now,load:async e=>({env:e,settings:{},error:null})});
 assert.deepEqual(result.xt,{source:'local_xt_configuration',connection:{available:true,activeCount:1,newestCreatedAt:now-100,versionOnly:true,endpointPath:'/api/dialogue'},release:{configured:true,manifest:{version:'1.2.3',build:17,sizeBytes:12345}}});
 assert.doesNotMatch(JSON.stringify(result.xt),/private-|fixture-|example-owner|download_url|sha256/);
 const unavailable=await nativeModelsDetails({...cfg,DB:{prepare(sql){if(sql.includes('dialogue_connection_codes'))throw Error('fixture unavailable');return DB.prepare(sql)}}},proof,{now:()=>now,load:async e=>({env:e,settings:{},error:null})});
 assert.equal(unavailable.xt.connection.available,false);assert.equal(unavailable.xt.connection.activeCount,null);
});
