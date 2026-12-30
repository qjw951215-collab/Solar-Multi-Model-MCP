import {test} from "node:test";
import assert from "node:assert/strict";
import {mergeMonitorSnapshot,actualActiveAttempts,observedActive,modelDisplayState,liveInterval,summaryInterval,pollMode,monitorNeedsSummary,quotaCacheFresh,mergeQuotaOfficialSnapshots,quotaClock,dashboardChanged,createMonitorClock} from "../web/monitor-state.mjs";
const model={tool:"gemini",model:"gemini-3.5-flash-lite",provider:"Google AI Studio",state:"ready",configured:true,health:{last_status:null,consecutive_failures:0}};
const event=(id,state,started,updated,client_family="chatgpt",dispatched=1)=>({id,tool:"gemini_ask",model:model.model,provider:model.provider,state,started_at:started,updated_at:updated,client_family,dispatched});
const initial=(p={})=>({view:"summary",historyIncluded:false,models:[model],latest:[],events:[],activeEvents:[],recentCompleted:null,lastClient:null,stats:{calls:0},serverTime:1000,...p});
test("metadata poll sees instant completion without requiring an active frame or manual refresh",()=>{
 const e=event("instant","success",1200,1201,"gemini"),s=mergeMonitorSnapshot(initial(),{view:"live",events:[e],activeEvents:[],recentCompleted:e,lastClient:"gemini",serverTime:1500});
 assert.equal(s.recentCompleted.id,"instant");assert.equal(s.latest[0].id,"instant");assert.deepEqual(observedActive(s),[]);assert.equal(s.stats.calls,0);assert.equal(s.models.length,1);
 assert.equal(liveInterval(false),4000);assert.equal(liveInterval(true),1800);assert.equal(summaryInterval,45000);
});
test("concurrent same model old active remains independent of latest completed; actual client respected",()=>{
 const old=event("earlier","running",1100,1101,"chatgpt"),young=event("newer","success",1200,1300,"gemini");
 const s=mergeMonitorSnapshot(initial(),{view:"live",activeEvents:[old],events:[old,young],recentCompleted:young,lastClient:"gemini",serverTime:1400});
 assert.equal(s.latest[0].id,"newer");assert.equal(s.recentCompleted.id,"newer");assert.equal(observedActive(s).length,1);assert.equal(observedActive(s)[0].id,"earlier");assert.equal(observedActive(s)[0].client_family,"chatgpt");
 const completed=event("earlier","success",1100,1500,"chatgpt");
 const next=mergeMonitorSnapshot(s,{view:"live",activeEvents:[],events:[completed],recentCompleted:completed,lastClient:"gemini",serverTime:1600});
 assert.equal(observedActive(next).length,0);assert.equal(next.latest[0].id,"newer");assert.equal(next.recentCompleted.id,"earlier");assert.equal(next.events.find(e=>e.id==="earlier").state,"success");
});
test("precheck never emits connection line; stale HTTP response cannot resurrect finished call",()=>{
 const checked=event("checking","checking",1001,1002,"solar",0),done=event("earlier","success",1100,1300),running=event("earlier","running",1100,1200);
 const s=mergeMonitorSnapshot(initial(),{view:"live",activeEvents:[],events:[checked,done],recentCompleted:done,lastClient:"chatgpt",serverTime:1400});
 assert.equal(observedActive(s).length,0);
 const old=mergeMonitorSnapshot(s,{view:"live",activeEvents:[running,checked],events:[running],recentCompleted:null,lastClient:"solar",serverTime:1250});
 assert.equal(observedActive(old).length,0);assert.equal(old.recentCompleted.id,"earlier");assert.equal(old.events.find(e=>e.id==="earlier").state,"success");assert.equal(old.serverTime,1400);
});
test("older backend complete response and explicit full history remain compatible",()=>{
 const events=Array.from({length:70},(_,i)=>event("id"+i,"success",i,i+1));
 const legacy={models:[model],latest:[events.at(-1)],events,stats:{calls:70},serverTime:100};
 const s=mergeMonitorSnapshot(null,legacy);assert.equal(s.events.length,70);
 const overview=mergeMonitorSnapshot(s,initial({events:events.slice(-12),latest:[events.at(-1)],serverTime:110}));assert.equal(overview.events.length,12);
 const full=mergeMonitorSnapshot(overview,{...legacy,view:"history",historyIncluded:true,serverTime:120});assert.equal(full.events.length,70);
});
test("configuration ready is not claimed as verified; failure/expiry unknown remain distinct",()=>{
 assert.equal(modelDisplayState(model),"已就绪 · 未实测");
 assert.equal(modelDisplayState({...model,health:{last_status:"upstream_error",consecutive_failures:1,updated_at:1200}}),"上次失败 · 待验证");
 assert.equal(modelDisplayState({...model,health:{last_status:"ok",updated_at:1300}}),"已验证可用");
 assert.equal(modelDisplayState({...model,health:{last_status:"upstream_error",updated_at:1600}},event("old","success",1100,1200)),"上次失败 · 待验证");
 assert.equal(modelDisplayState(model,event("ok","success",1100,1200)),"已验证可用");
 assert.equal(modelDisplayState({...model,state:"budget_unavailable"}),"预算未知");
});

test("unchanged live polls preserve event and model references",()=>{
 const e=event("same","success",1100,1200);const base=initial({events:[e],latest:[e],recentCompleted:e});
 const next=mergeMonitorSnapshot(base,{view:"live",events:[{...e}],activeEvents:[],recentCompleted:{...e},lastClient:"chatgpt",serverTime:1600});
 assert.equal(next.events,base.events);assert.equal(next.latest,base.latest);assert.equal(next.recentCompleted,base.recentCompleted);assert.equal(next.models,base.models);assert.equal(next.activeEvents,base.activeEvents);
 const changed=mergeMonitorSnapshot(next,{view:"live",events:[{...e,state:"error",updated_at:1700}],activeEvents:[],recentCompleted:{...e,state:"error",updated_at:1700},serverTime:1800});
 assert.notEqual(changed.events,next.events);assert.equal(changed.events[0].state,"error");
});
test("fresh tab navigation avoids full reads, history still fetches on demand, live frequency unchanged",()=>{
 assert.equal(pollMode(null,"summary",0,false),"summary");assert.equal(pollMode(initial(),"summary",1000,false),"idle");assert.equal(pollMode(initial(),"summary",1000,true),"live");assert.equal(pollMode(initial(),"history",1000,true),"summary");assert.equal(pollMode(initial({historyIncluded:true}),"history",1000,true),"live");assert.equal(pollMode(initial(),"summary",summaryInterval,false),"summary");
});
test("quota cache stays in memory and countdown continues; no reuse across Beijing or UTC midnight",()=>{
 const value={serverTime:Date.parse("2026-12-28T15:59:30Z"),receivedAt:1000};
 assert.equal(quotaClock(value.serverTime,value.receivedAt,11000),value.serverTime+10000);
 assert.equal(quotaCacheFresh(value,11000),true);assert.equal(quotaCacheFresh(value,31000),false);assert.equal(quotaCacheFresh(value,121000),false);
 const utc={serverTime:Date.parse("2026-12-28T23:59:30Z"),receivedAt:1000};assert.equal(quotaCacheFresh(utc,31000),false)
});

test("idle live snapshots update the footer without invalidating dashboard content",()=>{
 const e=event("idle","success",10000,10000);
 let s=initial({events:[e],latest:[e],recentCompleted:e,lastClient:"chatgpt",serverTime:20000});
 const clock=createMonitorClock();let clockUpdates=0;const unsub=clock.subscribe(()=>clockUpdates++);
 let renders=0;
 for(let i=1;i<=60;i++){
   const n=mergeMonitorSnapshot(s,{view:"live",events:[{...e}],activeEvents:[],recentCompleted:{...e},lastClient:"chatgpt",serverTime:20000+i*4000});
   if(dashboardChanged(s,n))renders++;
   clock.set(n.serverTime);s=n;
 }
 assert.equal(renders,0);assert.equal(clockUpdates,60);assert.equal(clock.get(),260000);
 unsub();clock.set(264000);assert.equal(clockUpdates,60);
 const start=event("new","running",270000,270001);
 const n=mergeMonitorSnapshot(s,{view:"live",events:[start],activeEvents:[start],recentCompleted:e,lastClient:"chatgpt",serverTime:270002});
 assert.equal(dashboardChanged(s,n),true);
});

test("time-only live snapshots still invalidate on recent completion expiry and rolling history boundaries",()=>{
 const e=event("recent","success",10000,10000);
 const s=initial({events:[e],latest:[e],recentCompleted:e,lastClient:"chatgpt",serverTime:18500});
 assert.equal(dashboardChanged(s,{...s,serverTime:19000}),true);
 assert.equal(dashboardChanged({...s,serverTime:19000},{...s,serverTime:19500}),false);
 assert.equal(dashboardChanged({...s,serverTime:86409999},{...s,serverTime:86410001}),true);
 const pre=Date.parse("2026-12-28T15:59:59Z");
 assert.equal(dashboardChanged({...s,serverTime:pre},{...s,serverTime:pre+2000}),true);
});


test("fast official snapshot refresh preserves original full-read cache age and live quota, ignores old results",()=>{
 const snap=(checkedAt,stale=false)=>({source:"official_api",checkedAt,stale,rows:[{label:"账户余额",value:"$1"}]});
 const d={serverTime:1000,receivedAt:2000,providers:[{id:"aihubmix",state:"console",officialSnapshot:snap(10)},{id:"amd",state:"live",remaining:5}]};
 const next=mergeQuotaOfficialSnapshots(d,{serverTime:5000,providers:[{id:"aihubmix",officialSnapshot:snap(20)},{id:"amd",state:"pending_live"}]});
 assert.equal(next.serverTime,1000);assert.equal(next.receivedAt,2000);
 assert.strictEqual(next.providers[1],d.providers[1]);assert.equal(next.providers[0].officialSnapshot.checkedAt,20);
 assert.strictEqual(mergeQuotaOfficialSnapshots(next,{providers:[{id:"aihubmix",officialSnapshot:snap(10)}]}),next);
 assert.strictEqual(mergeQuotaOfficialSnapshots(next,{providers:[{id:"aihubmix",officialSnapshot:snap(20)}]}),next);
 const stale=mergeQuotaOfficialSnapshots(next,{providers:[{id:"aihubmix",officialSnapshot:snap(20,true)}]});
 assert.equal(stale.providers[0].officialSnapshot.stale,true);
});

test("route health revision immediately invalidates stale pending models without replacing summary state",()=>{
 const old={...model,state:"cooldown",health:{last_status:"rate_limited",updated_at:1000,cooldown_until:5000}};
 const base=initial({models:[old],healthRevision:"before",liveHealthRevision:"before"});
 const metadata={view:"live",events:[],activeEvents:[],recentCompleted:null,serverTime:1200,healthRevision:"after"};
 const changed=mergeMonitorSnapshot(base,metadata);
 assert.equal(changed.models[0],old);
 assert.equal(changed.healthRevision,"before");
 assert.equal(monitorNeedsSummary(changed),true);
 assert.equal(pollMode(changed,"summary",20,true),"summary");
 const recovered={...model,health:{last_status:"ok",updated_at:1200}};
 const summary=mergeMonitorSnapshot(changed,initial({models:[recovered],healthRevision:"after",serverTime:1300}));
 assert.equal(summary.models[0],recovered);
 assert.equal(monitorNeedsSummary(summary),false);
 assert.equal(pollMode(summary,"summary",20,true),"live");
 const stale=mergeMonitorSnapshot(summary,metadata);
 assert.equal(monitorNeedsSummary(stale),false);
 assert.equal(stale.models[0],recovered);
 assert.equal(monitorNeedsSummary(mergeMonitorSnapshot(base,{...metadata,healthRevision:undefined})),false);
});

test("actual backup and admin verification stay visible without pretending they match the current provider orbit",()=>{
 const primary=event("p","running",1100,1101),backup={...event("b","running",1100,1101),provider:"AIHubMix",model:"gemini-3.5-flash-lite"},probe={...event("v","running",1100,1101,"admin_probe"),tool:"gemini_probe"};
 const snapshot=initial({activeEvents:[primary,backup,probe]});
 assert.deepEqual(actualActiveAttempts(snapshot).map(x=>x.id),["p","b","v"]);
 assert.deepEqual(observedActive(snapshot).map(x=>x.id),["p"]);
 assert.equal(modelDisplayState(model,undefined),"已就绪 · 未实测");
});
