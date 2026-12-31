// Actual local Worker/D1 with twelve encrypted synthetic provider records.
// All network calls are intercepted. No production keys, model calls or deploy.
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {applyProviderChange,providerDefinitions} from '../worker/provider-settings.mjs';
const origin='https://solar.example',owner='test-only-'+randomBytes(32).toString('hex'),token=randomBytes(32).toString('hex'),key='sk-synthetic-only-not-a-real-key';
const bindings={MCP_ACCESS_TOKEN:owner,SOLAR_DIALOGUE_TOKEN:token,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),SOLAR_LOCAL_QUOTAS:'off',SOLAR_PAID_ONLY:'true',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',SOLAR_TEXT_MAX_CHARS:'1000000'};
let externalCalls=0;
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],bindings,outboundService:async()=>{externalCalls++;throw Error('synthetic benchmark: network forbidden')},serviceBindings:{ASSETS:async()=>new Response('synthetic')}}));
const call=(hint,body={mode:'status'},extra={})=>mf.dispatchFetch(origin+'/api/dialogue',{method:'POST',redirect:'manual',headers:{'content-type':'application/json',authorization:'Bearer '+token,'x-solar-dialogue-protocol':'2',...(hint?{'x-xt-client-hint':hint}:{}),...extra},body:JSON.stringify(body)});
const metric=s=>{s.sort((a,b)=>a-b);const pick=q=>+s[Math.ceil(q*s.length)-1].toFixed(3);return{n:s.length,p50_ms:pick(.5),p95_ms:pick(.95),max_ms:pick(1)}};
try{
 const db=await mf.getD1Database('DB');
 for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())for(const stmt of (await readFile('drizzle/'+f,'utf8')).replaceAll('--> statement-breakpoint','').replace(/^--[^\n]*\n/gm,'').split(';'))if(stmt.trim())await db.prepare(stmt).run();
 const env={...bindings,DB:db};
 for(const id of Object.keys(providerDefinitions)){
  const opts=['aihubmix','tacklekey','siliconflow'].includes(id)?{key,paid:'yes'}:id==='cloudflare'?{account:'a'.repeat(32),key}:id==='amd'?{key:'rc-'+key}:id==='nim'?{key:'nvapi-'+key}:{key};
  assert.deepEqual(await applyProviderChange(env,new URLSearchParams({provider:id,action:'save',confirmed:'yes',...opts})),{ok:true});
 }
 const encrypted=(await db.prepare('SELECT ciphertext FROM solar_provider_settings').all()).results;
 assert.equal(encrypted.length,12);assert.ok(!JSON.stringify(encrypted).includes(key));
 const a=await call(),b=await call('dialogue');
 assert.equal(a.status,200);assert.equal(b.status,200);
 const full=await a.json(),fast=await b.json();assert.deepEqual(full.capabilities,fast.capabilities);
 assert.ok(full.dialogue);assert.equal(fast.dialogue,undefined);assert.equal(fast.dialogue_capabilities,true);assert.equal(fast.voice_capabilities,undefined);
 assert.match(a.headers.get('Server-Timing'),/settings;dur=/);assert.doesNotMatch(b.headers.get('Server-Timing'),/settings;dur=/);assert.match(b.headers.get('Cache-Control'),/no-store/);
 assert.equal((await call('dialogue',undefined,{authorization:'Bearer '+'f'.repeat(64)})).status,401);
 assert.equal((await call('dialogue',undefined,{origin:'https://evil.example'})).status,403);
 assert.equal((await call('dialogue',{mode:'status',prompt:'unexpected'})).status,400);
 const oldTimes=[],fastTimes=[],sizes={};
 for(let i=0;i<46;i++)for(const hint of i%2?['dialogue',undefined]:[undefined,'dialogue']){
  const started=performance.now(),res=await call(hint),text=await res.text();assert.equal(res.status,200);
  if(i>=6){(hint?fastTimes:oldTimes).push(performance.now()-started);sizes[hint?'fast':'old']=Buffer.byteLength(text)}
 }
 assert.equal(externalCalls,0);assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM mcp_invocations').first()).n,0);
 console.log('XT_STATUS_BENCH '+JSON.stringify({runtime:'actual-local-worker-D1',providerRecords:encrypted.length,old:metric(oldTimes),fast:metric(fastTimes),responseBytes:sizes,externalCalls}));
 console.log('PASS: actual Worker auth, strict origin, exact status shape, no invocation or upstream request, equivalent transport capabilities; full status retained.');
}finally{await mf.dispose()}
