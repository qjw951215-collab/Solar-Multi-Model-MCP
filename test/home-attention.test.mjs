import test from 'node:test';
import assert from 'node:assert/strict';
import {modelAttention,modelAttentionSummary,modelRowVM,matchesModel,modelStateRows,modelStateTabs,isModelStateTab,parseTab,navigationTab} from '../web/workspace-state.mjs';
const now=1000000;
const model=(tool,extra={})=>({tool,model:'model/'+tool,label:tool,provider:'Synthetic API',ownerEnabled:true,configured:true,state:'ready',health:{last_status:'ok',updated_at:now-1000},...extra});
const event=(m,state,extra={})=>({tool:m.tool+'_ask',model:m.model,provider:m.provider,state,updated_at:now,dispatched:1,...extra});
test('homepage count is exactly the actionable list; healthy, disabled and tier-excluded models do not appear',()=>{
 const healthy=model('healthy'),off=model('off',{ownerEnabled:false,health:{last_status:'upstream_error'}}),tier=model('tier',{ownerEnabled:false,state:'disabled_by_tier'}),cool=model('cool',{state:'cooldown',health:{last_status:'rate_limited',cooldown_until:now+130000}}),setup=model('setup',{state:'unconfigured',configured:false}),review=model('review',{health:{last_status:'upstream_error',consecutive_failures:2}}),untested=model('untested',{health:{}}),catalog=model('catalog',{catalogOnly:true});
 const summary=modelAttentionSummary([healthy,off,tier,cool,setup,review,untested,catalog],new Map(),now);
 assert.equal(summary.enabled,6);assert.equal(summary.verified,1);assert.equal(summary.pending.length,5);
 assert.deepEqual(summary.pending.map(x=>x.kind),['action','waiting','review','review','review']);
 assert.match(summary.pending.find(x=>x.model===cool).reason,/约剩余 3 分钟/);
 for(const row of summary.pending)assert.ok(matchesModel(modelRowVM(row.model),{availability:'issue'}),row.model.tool);
 assert.ok(matchesModel(modelRowVM(healthy),{availability:'ready'}));assert.ok(!matchesModel(modelRowVM(off),{availability:'issue'}));
});
test('cooldown expiry is not falsely shown as validated; locally blocked or upstream errors are distinguished',()=>{
 const cooling=model('cool',{state:'cooldown',health:{last_status:'rate_limited',cooldown_until:now+30000,consecutive_failures:1}});
 assert.match(modelAttention(cooling,null,now).reason,/约剩余 30 秒/);
 const expired=modelAttention(cooling,null,now+30001);assert.equal(expired.kind,'review');assert.match(expired.reason,/冷却已结束/);
 assert.match(modelAttention(model('auth',{health:{last_status:'auth_error'}}),null,now).reason,/鉴权失败/);
 const m=model('other');
 assert.match(modelAttention(m,event(m,'blocked',{dispatched:0,error_code:'PRECHECK_BLOCKED'}),now).reason,/请求被拦截/);
 assert.match(modelAttention(m,event(m,'error',{error_code:'HTTP_429'}),now).reason,/限流/);
 assert.match(modelAttention(model('legacy',{state:'cooldown',health:{cooldown_seconds:53}}),null,now).reason,/上次读取剩余 53 秒/);
});
test('real latest state updates automatically remove recovered routes; older, matching-identity and in-flight rules remain accurate',()=>{
 const m=model('recover',{health:{last_status:'upstream_error',consecutive_failures:1,updated_at:now-1000}});
 const withEvent=e=>modelAttentionSummary([m],new Map([[m.tool,e]]),now);
 assert.equal(withEvent(event(m,'running')).pending.length,1);
 assert.equal(withEvent(event(m,'success',{updated_at:now-2000})).pending.length,1);
 assert.equal(withEvent(event(m,'success',{provider:'different API'})).pending.length,1);
 assert.equal(withEvent(event(m,'success',{model:'other model'})).pending.length,1);
 assert.equal(withEvent(event(m,'success',{dispatched:0})).pending.length,1);
 const recovered=withEvent(event(m,'success'));assert.equal(recovered.pending.length,0);assert.equal(recovered.verified,1);
 const ready=model('ready');assert.equal(modelAttention(ready,event(ready,'running'),now),null);
 assert.equal(modelAttention(ready,event(ready,'error',{updated_at:now-2000}),now),null);
 assert.equal(modelAttention(ready,event(ready,'error',{error_code:'HTTP_503'}),now).kind,'review');
 assert.equal(modelAttention({...m,ownerEnabled:false},event(m,'error'),now),null);
});

test('state category rows use exactly the same snapshot subsets and filter only their own models',()=>{
 const good=model('good'),off=model('off',{ownerEnabled:false}),need=model('need',{health:{last_status:'upstream_error'}}),catalog=model('catalog',{catalogOnly:true}),cool=model('cool',{state:'cooldown',health:{cooldown_until:now+10000}});
 const summary=modelAttentionSummary([good,off,need,catalog,cool],new Map(),now);
 const all=modelStateRows(summary,'state-enabled'),verified=modelStateRows(summary,'state-verified'),pending=modelStateRows(summary,'state-pending');
 assert.equal(all.length,summary.enabled);assert.equal(verified.length,summary.verified);assert.equal(pending.length,summary.pending.length);
 assert.deepEqual(verified.map(r=>r.model.tool),['good']);
 assert.deepEqual(modelStateRows(summary,'state-enabled','need').map(r=>r.model.tool),['need']);
 assert.deepEqual(modelStateRows(summary,'state-verified','need'),[]);
 assert.deepEqual(modelStateRows(summary,'state-pending','good'),pending);
 assert.equal(pending.find(r=>r.model.tool==='need').reason,'上次上游异常');
 assert.equal(pending.find(r=>r.model.tool==='catalog').reason,'仅目录收录');
 assert.equal(pending.find(r=>r.model.tool==='catalog').badge,'待验证');
 assert.equal(pending.find(r=>r.model.tool==='cool').badge,'等待');
 for(const tab of modelStateTabs){assert.ok(isModelStateTab(tab));assert.equal(parseTab('/monitor?tab='+tab),tab);assert.equal(navigationTab(tab),'overview');}
 assert.equal(parseTab('/monitor?tab=forged-state'),'overview');assert.equal(navigationTab('models'),'models');assert.equal(parseTab('/monitor?tab=xt'),'xt');assert.equal(navigationTab('xt'),'xt');
});

test('unknown completion does not invent a new failure or verify previously untested configuration',()=>{
 const healthy=model('verified'),untested=model('untested',{health:{}}),failed=model('failed',{health:{last_status:'upstream_error',updated_at:now-1000,consecutive_failures:1}});
 const unknown=m=>event(m,'unknown',{error_code:'CLIENT_CANCELLED_UNKNOWN'});
 assert.match(modelAttention(healthy,unknown(healthy),now).reason,/上次结果未知/);
 assert.match(modelAttention(untested,unknown(untested),now).reason,/上次结果未知/);
 assert.match(modelAttention(failed,unknown(failed),now).reason,/上次结果未知/);
});

test('history ages without changing route readiness; newer unknown outranks old success',()=>{
 const current=model('recent'),old=model('old',{health:{last_status:'ok',updated_at:now-1000}}),later=now+86400000;
 assert.equal(modelAttention(old,null,now),null);assert.match(modelAttention(old,null,later).reason,/历史成功/);assert.equal(modelRowVM(old,null,null,later).state,'历史成功 · 待核对');assert.equal(old.state,'ready');assert.match(modelAttention(current,event(current,'error',{error_code:'HTTP_403'}),now).reason,/供应商拒绝/);
 assert.equal(modelRowVM(current,event(current,'unknown'),event(current,'unknown'),now).state,'上次结果未知 · 待核对');assert.equal(modelAttention(current,event(current,'unknown',{updated_at:now-5000}),now),null);
});
