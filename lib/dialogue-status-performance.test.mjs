import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {createDB} from './sqlite.mjs';
import {siriApi} from './siri-api.mjs';
import {loadProviderSettings,applyProviderChange,providerDefinitions} from '../worker/provider-settings.mjs';
import {makeServer} from '../server.mjs';
import {updateDialoguePreference} from './dialogue-preferences.mjs';
import {paidSF,schema} from './siliconflow.mjs';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';

const key='sk-synthetic-only-not-a-real-key';
const token='b'.repeat(64), owner='owner-fixture-'+ 'o'.repeat(48), origin='https://solar.invalid';
const config={MCP_ACCESS_TOKEN:owner,SOLAR_DIALOGUE_TOKEN:token,SIRI_ACCESS_TOKEN:'c'.repeat(64),
 SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',
 SILICONFLOW_API_KEY:key,SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_FREE_CONFIRMED:'true',
 TACKLEKEY_API_KEY:key,TACKLEKEY_CONFIRMED:'true',AIHUBMIX_API_KEY:key,AIHUBMIX_CONFIRMED:'true',
 GEMINI_API_KEY:key,GEMINI_FREE_TIER_CONFIRMED:'true',SOLAR_TEXT_MAX_CHARS:'1000000'};
const headers=(hint,extra={})=>({'content-type':'application/json',authorization:'Bearer '+token,'x-solar-dialogue-protocol':'2',...(hint?{'x-xt-client-hint':hint}:{}),...extra});
const request=(hint,body={mode:'status'},extra={},url=origin+'/api/dialogue')=>new Request(url,{method:'POST',headers:headers(hint,extra),body:JSON.stringify(body)});
const metric=(samples)=>{samples.sort((a,b)=>a-b);const pick=q=>+samples[Math.ceil(q*samples.length)-1].toFixed(3);return{n:samples.length,p50_ms:pick(.5),p95_ms:pick(.95),max_ms:pick(1)}};
const countDB=(db)=>{let calls=0;const wrap=(statement)=>({bind(...params){return wrap(statement.bind(...params))},async all(){calls++;return statement.all()},async run(){calls++;return statement.run()},async first(){calls++;return statement.first?statement.first():(await statement.all()).results[0]??null}});
 return{get calls(){return calls},reset(){calls=0},db:{prepare(sql){const s=db.prepare(sql);return{...wrap(s.bind()),bind:(...params)=>wrap(s.bind(...params))}},async batch(statements){calls+=statements.length;throw Error("batch unsupported by counted read-only fixture")}}}
};
async function fixture(t){const {DB,close}=createDB(':memory:');t.after(close);await DB.prepare(schema).bind().run();
 await DB.prepare(await readFile(new URL('../drizzle/0001_solar_provider_settings.sql',import.meta.url),'utf8')).bind().run();
 const counter=countDB(DB),env={...config,DB:counter.db,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex')};
 for(const id of Object.keys(providerDefinitions)){
  const opts=['aihubmix','tacklekey','siliconflow'].includes(id)?{key,paid:'yes'}:id==='cloudflare'?{account:'a'.repeat(32),key}:id==='amd'?{key:'rc-'+key}:id==='nim'?{key:'nvapi-'+key}:{key};
  assert.deepEqual(await applyProviderChange(env,new URLSearchParams({provider:id,action:'save',confirmed:'yes',...opts})),{ok:true});
 }
 return {env,DB,counter};
}
test('authenticated explicit dialogue status skips settings/catalog, retains old and voice semantics, same metadata',async t=>{
 const {env,counter,DB}=await fixture(t);let loads=0,external=0;
 const load=async e=>{loads++;return(await loadProviderSettings(e)).env};
 const fetcher=async()=>{external++;throw Error('external access prohibited in status test')};
 const call=(hint,body,extra,url)=>siriApi(request(hint,body,extra,url),env,{load,fetcher,dialogue:true});
 const old=await call();assert.equal(old.status,200);const oldJson=await old.json();assert.ok(oldJson.dialogue);assert.ok(oldJson.media);
 const fast=await call('dialogue');assert.equal(fast.status,200);const fastJson=await fast.json();
 assert.deepEqual(fastJson.capabilities,oldJson.capabilities);assert.equal(fastJson.dialogue_capabilities,true);
 assert.equal(fastJson.voice_capabilities,undefined);assert.equal(fastJson.dialogue,undefined);assert.equal(fastJson.media,undefined);assert.equal(fastJson.app_update,undefined);
 assert.match(fast.headers.get('Cache-Control'),/no-store/);assert.match(fast.headers.get('Server-Timing'),/admission;dur=.*total;dur=/);
 assert.equal(fast.headers.get('Server-Timing').includes('settings;'),false);
 const voice=await(await call('voice')).json();assert.equal(voice.voice_capabilities,true);assert.equal(voice.dialogue_capabilities,undefined);
 const oldProtocol=await call('dialogue',undefined,{'x-solar-dialogue-protocol':''});assert.equal(oldProtocol.status,400);
 const v1=request('dialogue');v1.headers.delete('x-solar-dialogue-protocol');
 assert.equal((await(await siriApi(v1,env,{load,fetcher,dialogue:true})).json()).dialogue_capabilities,undefined);
 const beforeLoads=loads;
 for(const [hint,body,extra,url,status] of [
 ['dialogue',undefined,{authorization:'Bearer '+'x'.repeat(64)},undefined,401],
 ['dialogue',undefined,{origin:'https://evil.invalid'},undefined,403],
 ['dialogue',undefined,{'content-type':'text/plain'},undefined,415],
 ['dialogue',undefined,{},origin+'/wrong',401],
 ['dialogue',{mode:'status',prompt:'synthetic invalid'},undefined,undefined,400],
 ['dialogue',{mode:'ask',prompt:''},undefined,undefined,400],
 ])assert.equal((await call(hint,body,extra,url)).status,status);
 assert.equal(loads,beforeLoads);assert.equal(external,0);
 // Same fixture, alternated order, warmup excluded; only DB/auth/software work.
 const oldTimes=[],fastTimes=[],counts={old:0,fast:0},sizes={old:0,fast:0};const n=80;
 for(let i=0;i<n+6;i++)for(const hint of i%2?['dialogue',undefined]:[undefined,'dialogue']){
  const which=hint?'fast':'old';counter.reset();const started=performance.now();
  const res=await call(hint),text=await res.text(),elapsed=performance.now()-started;
  assert.equal(res.status,200);if(i>=6){(hint?fastTimes:oldTimes).push(elapsed);counts[which]+=counter.calls;sizes[which]=Buffer.byteLength(text)}
 }
 assert.ok(counts.old>n);assert.equal(counts.fast,0);assert.equal(external,0);
 assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM mcp_invocations').bind().all()).results[0].n,0);
 console.log('XT_STATUS_BENCH '+JSON.stringify({runtime:'node-siriApi-worker-settings-adapter',old:metric(oldTimes),fast:metric(fastTimes),dbCalls:counts,responseBytes:sizes,externalCalls:external}));
});
test('ordinary hint never affects actual model dispatch, fixed route permission or revocation',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);await DB.prepare(schema).bind().run();
 const env={...config,DB};const sent=[];let loads=0;
 const fetcher=async(url,init)=>{if(init?.method==='POST'){const body=JSON.parse(init.body);sent.push(body.model);return Response.json({model:body.model,choices:[{message:{content:'synthetic answer'},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:2}})}throw Error('no external network')};
 const call=(hint,body={mode:'ask',model:'auto',prompt:'你好'},extra)=>siriApi(request(hint,body,extra),env,{dialogue:true,fetcher,load:async e=>{loads++;return e}});
 assert.equal((await call('dialogue',{mode:'status'})).status,200);assert.equal(loads,0);
 for(const hint of [undefined,'dialogue'])assert.equal((await call(hint)).status,200);
 assert.equal(sent.length,2);assert.equal(sent[0],sent[1]);assert.equal(loads,2);
 assert.equal((await updateDialoguePreference(env,{mode:'fixed',model:'sf_glm_flash',fallback:false})).ok,true);
 sent.length=0;
 for(const hint of [undefined,'dialogue'])assert.equal((await call(hint)).status,200);
 assert.deepEqual(sent,[paidSF.sf_glm_flash[0],paidSF.sf_glm_flash[0]]);
 await DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,0,0,?)").bind('sf_glm_flash',Date.now()).run();
 sent.length=0;assert.equal((await call('dialogue',{mode:'status'})).status,200);
 assert.equal((await call('dialogue')).status,503);assert.equal(sent.length,0);
 // A revoked/unknown issued token must not pass the fast path.
 const issued='d'.repeat(64),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('xt-dialogue-code-v1:'+issued));
 const hex=Buffer.from(hash).toString('hex');
 await DB.prepare("INSERT INTO dialogue_connection_codes(id,token_hash,label,created_at,revoked_at) VALUES(?,?,?,?,NULL)").bind('1'.repeat(32),hex,'synthetic',Date.now()).run();
 const auth={authorization:'Bearer '+issued};
 assert.equal((await call('dialogue',{mode:'status'},auth)).status,200);
 await DB.prepare("UPDATE dialogue_connection_codes SET revoked_at=? WHERE id=?").bind(Date.now(),'1'.repeat(32)).run();
 assert.equal((await call('dialogue',{mode:'status'},auth)).status,401);
 assert.equal(sent.length,0);
});
test('actual Node HTTP entry preserves auth and has identical old/new negotiated capability payload',async t=>{
 let external=0;
 const server=makeServer({...config,DB_PATH:':memory:'},{fetcher:async()=>{external++;throw Error('no external network')}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close()});
 const url='http://127.0.0.1:'+server.address().port+'/api/dialogue',old=[],fast=[];const sizes={};
 const invoke=hint=>fetch(url,{method:'POST',headers:headers(hint),body:JSON.stringify({mode:'status'})});
 const a=await(await invoke()).json(),b=await(await invoke('dialogue')).json();
 assert.deepEqual(a.capabilities,b.capabilities);assert.equal(b.dialogue_capabilities,true);
 for(let i=0;i<36;i++)for(const hint of i%2?['dialogue',undefined]:[undefined,'dialogue']){
  const started=performance.now(),r=await invoke(hint),txt=await r.text();assert.equal(r.status,200);
  if(i>=6){(hint?fast:old).push(performance.now()-started);sizes[hint?'fast':'old']=Buffer.byteLength(txt)}
 }
 assert.equal(external,0);console.log('XT_STATUS_BENCH '+JSON.stringify({runtime:'node-actual-http',old:metric(old),fast:metric(fast),responseBytes:sizes,externalCalls:external}));
});
