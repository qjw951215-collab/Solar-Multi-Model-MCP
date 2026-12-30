import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {mcp} from './gemini-mcp.mjs';
import {routeStatuses,routes} from './config-schema.mjs';
import {providerHealthKey,readRouteHealth,recordRouteOutcome} from './route-health.mjs';
import {preferredChoices} from './selection.mjs';
import {readRouteBudgets} from './route-budgets.mjs';

const id='claude_sonnet_56',tk='tacklekey',hub='aihubmix';
const answer=model=>Response.json({model,choices:[{message:{content:'synthetic answer'},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:2,total_tokens:5}});
function fixture(t,extra={}){
 const {DB,close}=createDB(':memory:');t.after(close);
 const env={DB,SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',MCP_ENABLED_TIERS:'all',
  TACKLEKEY_API_KEY:'sk-synthetic-tackle-key',TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:[id],
  AIHUBMIX_API_KEY:'sk-synthetic-hub-key-123',AIHUBMIX_CONFIRMED:'true',AIHUBMIX_VERIFIED_IDS:[id],...extra};
 const call=(name,args,fetcher)=>mcp(new Request('https://solar.invalid/mcp',{method:'POST',headers:{'x-solar-verified-owner':'synthetic'},body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}})}),env,fetcher).then(r=>r.json());
 const ask=(provider,fetcher,model=id)=>call('ask_model',{model,prompt:'synthetic question',...(provider?{provider}:{})},fetcher);
 const status=async()=>JSON.parse((await call('models_status',{include_disabled:true},()=>{throw Error('unexpected probe')})).result.content[0].text);
 return {DB,env,ask,status};
}
const sendOK=sent=>async(url,init)=>{sent.push(new URL(url).hostname);return answer(JSON.parse(init.body).model)};
const payload=r=>JSON.parse(r.result.content[0].text);
test('same-model automatic fallback keeps the actual primary refusal; pinned backup remains usable',async t=>{
 const {DB,ask,status}=fixture(t),sent=[];
 const first=await ask(undefined,async(url,init)=>{
  const host=new URL(url).hostname;sent.push(host);
  return host==='api.tacklekey.com'?new Response(null,{status:429,headers:{'Retry-After':'1800'}}):answer(JSON.parse(init.body).model);
 });
 assert.deepEqual(sent,['api.tacklekey.com','aihubmix.com']);
 assert.equal(payload(first).provider,'AIHubMix');
 const before=await readRouteHealth(DB),primary=before[providerHealthKey(id,tk)],backup=before[providerHealthKey(id,hub)];
 assert.equal(primary.last_error_code,429);assert.equal(primary.cooldown_until-primary.updated_at,1800000);
 assert.equal(backup.last_status,'ok');assert.equal(backup.cooldown_until,0);
 assert.equal(before[id],undefined);
 let state=(await status())[id];
 assert.equal(state.ready,true);assert.equal(state.provider_id,hub);assert.equal(state.usingFallback,true);
 assert.equal(state.primary.provider_id,tk);assert.equal(state.primary.state,'cooldown');assert.equal(state.primary.health.last_error_code,429);
 assert.equal(state.fallback.state,'ready');assert.equal(state.fallback.health.last_status,'ok');
 sent.length=0;
 assert.equal(payload(await ask(hub,sendOK(sent))).provider,'AIHubMix');
 assert.deepEqual(sent,['aihubmix.com']);assert.deepEqual((await readRouteHealth(DB))[providerHealthKey(id,tk)],primary);
 sent.length=0;
 assert.match((await ask(tk,sendOK(sent))).result.content[0].text,/route_cooldown/);
 assert.deepEqual(sent,[]);
 assert.equal(payload(await ask(undefined,sendOK(sent))).provider,'AIHubMix');
 assert.deepEqual(sent,['aihubmix.com']);
 await DB.prepare('UPDATE route_health SET cooldown_until=? WHERE route_id=?').bind(Date.now()-1,providerHealthKey(id,tk)).run();
 // Expiry permits an explicit recovery attempt, not a fabricated verified recovery.
 assert.equal((await status())[id].provider_id,hub);
 sent.length=0;assert.equal(payload(await ask(tk,sendOK(sent))).provider,'TackleKey');assert.deepEqual(sent,['api.tacklekey.com']);
 state=(await status())[id];assert.equal(state.provider_id,tk);assert.equal(state.usingFallback,false);assert.equal(state.primary.health.last_status,'ok');
});
test('a cooled backup cannot poison primary, and a cooled pair is blocked before dispatch',async t=>{
 const {DB,ask,status}=fixture(t),sent=[];
 const r=await ask(hub,async url=>{sent.push(new URL(url).hostname);return new Response(null,{status:429})});
 assert.equal(r.result.isError,true);assert.deepEqual(sent,['aihubmix.com']);
 sent.length=0;assert.equal(payload(await ask(tk,sendOK(sent))).provider,'TackleKey');assert.deepEqual(sent,['api.tacklekey.com']);
 const healthy=(await readRouteHealth(DB))[providerHealthKey(id,tk)];assert.equal(healthy.last_status,'ok');
 const cooled=(await status())[id];assert.equal(cooled.provider_id,tk);assert.equal(cooled.ready,true);assert.equal(cooled.fallback.state,'cooldown');assert.equal(cooled.primary.ready,true);
 sent.length=0;await ask(tk,async url=>{sent.push(new URL(url).hostname);return new Response(null,{status:429})});
 assert.deepEqual(sent,['api.tacklekey.com']);
 sent.length=0;assert.equal((await ask(undefined,sendOK(sent))).result.isError,true);assert.deepEqual(sent,[]);
 const both=(await status())[id];assert.equal(both.ready,false);assert.equal(both.primary.state,'cooldown');assert.equal(both.fallback.state,'cooldown');
});
test('legacy logical health stays unattributed and does not gate pinned provider or restored direct route',async t=>{
 const {DB,env,ask,status}=fixture(t),sent=[];
 await recordRouteOutcome(DB,id,429,false,Date.now(),1800);
 const old=(await readRouteHealth(DB))[id];
 let s=(await status())[id];
 assert.equal(s.legacyHealth.ambiguous,true);assert.equal(s.legacyHealth.provider_id,null);assert.equal(s.legacyHealth.last_error_code,429);
 assert.equal(s.health.last_status,null);
 assert.equal(payload(await ask(hub,sendOK(sent))).provider,'AIHubMix');assert.deepEqual(sent,['aihubmix.com']);
 assert.deepEqual((await readRouteHealth(DB))[id],old);
 const now=Date.now();await recordRouteOutcome(DB,providerHealthKey('gemini',hub),429,false,now);
 const directEnv={...env,SOLAR_PAID_ONLY:'false',TACKLEKEY_CONFIRMED:'false',AIHUBMIX_CONFIRMED:'false',GEMINI_API_KEY:'synthetic-gemini-api-key',GEMINI_FREE_TIER_CONFIRMED:'true'};
 await recordRouteOutcome(DB,'gemini',429,false,now); // genuinely unattributed
 s=routeStatuses(directEnv,await readRouteHealth(DB),now).gemini;
 assert.equal(s.ready,true);assert.equal(s.health.last_status,null);assert.equal(s.legacyHealth.last_error_code,429);
 // Fixed-provider legacy route uses the same stable key; no unnecessary reset.
 assert.equal(providerHealthKey('qwen_38','groq'),'qwen_38');
});
test('automatic plan explicitly chooses verified same-model backup when primary cooled',async t=>{
 const {DB,env,ask,status}=fixture(t),sent=[],now=Date.now();
 await recordRouteOutcome(DB,providerHealthKey(id,tk),429,false,now);
 const states=routeStatuses(env,await readRouteHealth(DB),now,await readRouteBudgets(DB,now,env));
 const chosen=preferredChoices(states,now,'日常问题',env);
 assert.equal(chosen[0].id,id);assert.equal(chosen[0].provider,hub);
 assert.equal(payload(await ask(undefined,sendOK(sent),'auto')).provider,'AIHubMix');
 assert.deepEqual(sent,['aihubmix.com']);
 const s=(await status())[id];assert.equal(s.primary.state,'cooldown');assert.equal(s.fallback.health.last_status,'ok');
});

test('automatic failover reaches a verified identical standby if no other eligible supplier exists',async t=>{
 const {DB,ask,status}=fixture(t),sent=[];
 const r=await ask(undefined,async(url,init)=>{
  const host=new URL(url).hostname;sent.push(host);
  return host==='api.tacklekey.com'?new Response(null,{status:429}):answer(JSON.parse(init.body).model);
 },'auto');
 assert.equal(payload(r).provider,'AIHubMix');
 assert.deepEqual(sent,['api.tacklekey.com','aihubmix.com']);
 const h=await readRouteHealth(DB);
 assert.equal(h[providerHealthKey(id,tk)].last_error_code,429);
 assert.equal(h[providerHealthKey(id,hub)].last_status,'ok');
 assert.equal((await status())[id].usingFallback,true);
});
