import {test} from "node:test";
import assert from "node:assert/strict";
import {mergeMonitorSnapshot,observedActive,modelDisplayState,liveInterval,summaryInterval} from "../web/monitor-state.mjs";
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
