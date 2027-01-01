import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {applyProviderChange,loadProviderSettings,publicProviderStatus,testHubModels,testTackleModels} from '../worker/provider-settings.mjs';
import {settingsBody} from '../worker/settings-page.mjs';
import {hubModels,hubPaid} from '../lib/aihubmix.mjs';
import {tackleModels} from '../lib/tacklekey.mjs';
import {isClaude} from '../lib/claude.mjs';
import {schema} from '../lib/siliconflow.mjs';
import {monitorModels,monitorSnapshot} from '../lib/mcp-monitor.mjs';
import {routeStatuses} from '../lib/config-schema.mjs';
import {readRouteHealth,recordRouteOutcome,providerHealthKey} from '../lib/route-health.mjs';
import {healthRank} from '../lib/selection.mjs';
import {modelAttention,modelAttentionSummary,modelStateRows,modelRowVM} from '../web/workspace-state.mjs';
import {modelDisplayState,mergeMonitorSnapshot,monitorNeedsSummary} from '../web/monitor-state.mjs';
const pending=new Set(['sf_hunyuan_mt','sf_glm_z1','sf_qwen3_8b']),glm='glm_47_flash';
const seed='sk-synthetic-only-not-real';
const form=(provider,key=seed)=>new URLSearchParams({provider,action:'save',confirmed:'yes',key});
const answer=async(url,init)=>Response.json({model:JSON.parse(init.body).model,choices:[{index:0,message:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:4,completion_tokens:1,total_tokens:5}});
async function fixture(t){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());
 for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
 const DB={prepare(sql){let args=[];const stmt=sqlite.prepare(sql);return{bind(...v){args=v;return this},async run(){return stmt.run(...args)},async all(){return{results:stmt.all(...args)}},async first(){return stmt.get(...args)}}},async batch(stmts){return Promise.all(stmts.map(s=>s.all()))}};
 await DB.prepare(schema).bind().run();
 const env={DB,MCP_SETTINGS_ENCRYPTION_KEY:'a'.repeat(64),SOLAR_PAID_ONLY:'true',SOLAR_LOCAL_QUOTAS:'off',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',SILICONFLOW_API_KEY:seed,SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_FREE_CONFIRMED:'true'};
 assert.deepEqual(await applyProviderChange(env,form('tacklekey')),{ok:true});assert.deepEqual(await applyProviderChange(env,form('aihubmix')),{ok:true});
 const tk=Object.keys(tackleModels).filter(i=>i!==glm),hub=Object.keys(hubModels).filter(i=>hubPaid(i)&&(!Object.hasOwn(tackleModels,i)||isClaude(i))&&!pending.has(i));
 for(const [ids,verify] of [[tk,testTackleModels],[hub,testHubModels]])for(let off=0;off<ids.length;off+=4){const r=await verify(env,ids.slice(off,off+4),answer);assert.equal(r.ok,true,JSON.stringify(r));assert.ok(r.results.every(x=>x.ok),JSON.stringify(r.results))}
 // Recreate the pre-scoped migration gap in a synthetic database only. The
 // managed verification list was really generated from the mocked provider API.
 await DB.prepare('DELETE FROM mcp_invocations').bind().run();await DB.prepare('DELETE FROM route_health').bind().run();
 const state=await loadProviderSettings(env),now=Date.now()+100;
 for(const m of monitorModels(state.env)){if(pending.has(m.tool))await recordRouteOutcome(DB,m.tool,400,false,now-20);else if(m.tool===glm){await recordRouteOutcome(DB,m.tool,503,false,now-20);await recordRouteOutcome(DB,providerHealthKey(glm,'tacklekey'),200,true,now)}else await recordRouteOutcome(DB,m.tool,200,true,now-20)}
 return {DB,env,state,now};
}
const request=(view)=>new Request('https://solar.test/api/monitor?view='+view,{headers:{'x-solar-verified-owner':'solar-owner'}});
test('pre-scoped managed probe history preserves 40 historical receipts but reports only 10 recent without manufacturing health, changing selection or writing historical receipts',async t=>{
 const {DB,env,state,now}=await fixture(t),health=await readRouteHealth(DB),models=monitorModels(state.env,health),rows=routeStatuses(state.env,health),summary=modelAttentionSummary(models,new Map(),now);
 assert.equal(models.length,43);assert.equal(summary.enabled,43);assert.equal(summary.verified,10);assert.equal(summary.pending.length,33);assert.deepEqual(summary.pending.filter(x=>!x.reason.includes('历史实测')).map(x=>x.model.tool).sort(),[...pending].sort());
 assert.equal(models.filter(m=>m.historicalVerification).length,30);assert.equal(rows.claude_fable_52.health.last_status,null);assert.equal(rows.claude_fable_52.health.updated_at,null);assert.equal(rows.claude_fable_52.historicalVerification.verified_at,null);assert.equal(healthRank(rows.claude_fable_52,now),1);
 const old=models.find(m=>m.tool==='claude_fable_52');assert.equal(modelDisplayState(old),'历史实测 · 时间未知');assert.match(modelStateRows(summary,'state-pending').find(x=>x.model===old).reason,/历史实测/);
 const gm=models.find(m=>m.tool===glm);assert.equal(gm.catalogOnly,true);assert.equal(gm.actualVerification.source,'actual_provider_success');assert.equal(modelRowVM(gm).state,'已验证可用');assert.equal(gm.actualVerification.verified_at,now);assert.match(modelStateRows(summary,'state-verified').find(x=>x.model===gm).reason,/真实调用成功/);
 const pub=publicProviderStatus(state,health,now),tk=pub.find(p=>p.id==='tacklekey');assert.equal(tk.verified.length,20);assert.deepEqual(tk.actualVerified,[glm]);const html=settingsBody(pub,state);assert.match(html,/后台短答验证 20\/21；真实调用验证补充 1；已知验证证据 21\/21/);assert.match(html,/已真实调用成功 · 可选单款重测/);assert.match(html,/value="glm_47_flash">重测/);assert.doesNotMatch(html,/value="glm_47_flash">单测/);
 const snapshot=await (await monitorSnapshot(request('summary'),state.env)).json();assert.equal(snapshot.models.filter(m=>m.historicalVerification).length,30);assert.deepEqual(await readRouteHealth(DB),health);assert.equal((await DB.prepare('SELECT count(*) n FROM mcp_invocations').bind().first()).n,0);assert.ok(!JSON.stringify(snapshot).includes(seed));
 // The same model ID verified only via manual env flag is not managed evidence.
 const manual={...env,TACKLEKEY_API_KEY:seed,TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:Object.keys(tackleModels)};assert.equal(routeStatuses(manual,health).claude_fable_52.historicalVerification,undefined);
});
test('exact identity, recent failure/unknown, wrong or changed provider key and live revision guard historical proof',async t=>{
 const {DB,env,state,now}=await fixture(t),health=await readRouteHealth(DB);const m=monitorModels(state.env,health).find(x=>x.tool==='claude_fable_52');const e={tool:m.tool+'_ask',provider:m.provider,model:m.model,state:'error',dispatched:1,updated_at:now,error_code:'HTTP_503'};
 assert.match(modelAttention(m,null,now).reason,/历史实测/);assert.equal(modelAttention(m,e,now).kind,'review');assert.equal(modelAttention(m,{...e,state:'unknown'},now).kind,'review');assert.match(modelAttention(m,{...e,provider:'Other'},now).reason,/历史实测/);assert.equal(modelAttention({...m,historicalVerification:{...m.historicalVerification,provider_id:'other'}},null,now).kind,'review');
 await recordRouteOutcome(DB,providerHealthKey(m.tool,'tacklekey'),429,false,now+1);const fail=routeStatuses(state.env,await readRouteHealth(DB),now+1)[m.tool];assert.equal(fail.primary.historicalVerification,undefined);assert.equal(fail.primary.state,'cooldown');assert.equal(fail.fallback?.provider_id,'aihubmix');
 const before=await (await monitorSnapshot(request('summary'),state.env)).json();const liveBefore=await (await monitorSnapshot(request('live'),env)).json();assert.equal(before.healthRevision,liveBefore.healthRevision);
 // Later key replacement clears exact managed verified IDs, and an older scoped
 // success cannot verify a new managed credential. Force distinct clock stamp.
 await new Promise(r=>setTimeout(r,150));await applyProviderChange(env,form('tacklekey','sk-new-synthetic-key-not-real'));const changed=await loadProviderSettings(env),after=await (await monitorSnapshot(request('summary'),changed.env)).json(),poll=await (await monitorSnapshot(request('live'),env)).json();assert.notEqual(before.healthRevision,poll.healthRevision);assert.equal(after.healthRevision,poll.healthRevision);assert.equal(monitorNeedsSummary(mergeMonitorSnapshot(mergeMonitorSnapshot(null,before),poll)),true);
 const g=after.models.find(x=>x.tool===glm);assert.equal(g.actualVerification,undefined);assert.equal(modelAttention(g,null,Date.now()).kind,'review');assert.ok(!publicProviderStatus(changed,await readRouteHealth(DB)).find(p=>p.id==='tacklekey').actualVerified.includes(glm));
});
