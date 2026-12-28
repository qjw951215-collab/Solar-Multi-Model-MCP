// Pure dashboard state helpers. The live poll is metadata-only; it never
// fabricates an event or writes a model answer or prompt.
const compareNewest=(a,b)=>b.started_at-a.started_at||String(b.id).localeCompare(String(a.id));
const rank=e=>["success","error","blocked","interrupted"].includes(e.state)?2:e.state==="running"?1:0;
const newer=(a,b)=>!b||a.updated_at>b.updated_at||a.updated_at===b.updated_at&&rank(a)>=rank(b);
const matching=(event,models)=>models.some(m=>m.tool+"_ask"===event.tool&&m.model===event.model&&m.provider===event.provider);
export function mergeEvents(base=[],updates=[],limit=160){
 const map=new Map(base.map(e=>[e.id,e]));
 for(const e of updates)if(newer(e,map.get(e.id)))map.set(e.id,e);
 return [...map.values()].sort(compareNewest).slice(0,limit);
}
export function mergeLatest(base=[],updates=[],models=[]){
 const all=mergeEvents(base,updates,Infinity).filter(e=>matching(e,models)),seen=new Set();
 return all.filter(e=>seen.has(e.tool)?false:(seen.add(e.tool),true));
}
export function mergeMonitorSnapshot(previous,next){
 const partial=next.view==="live"&&!Array.isArray(next.models);
 if(!previous&&partial)return null; // bootstrap from a summary first
 const stale=previous&&next.serverTime<previous.serverTime;
 const models=partial||stale?previous.models:next.models;
 const activeEvents=stale?previous.activeEvents:next.activeEvents;
 const recentCompleted=stale?previous.recentCompleted:next.recentCompleted;
 const lastClient=stale?previous.lastClient:next.lastClient;
 const incoming=[...(next.events??[]),...(next.latest??[]),...(next.activeEvents??[]),...(next.recentCompleted?[next.recentCompleted]:[])];
 // A real completion between polls is represented in recentCompleted even if
 // the request was too short to observe any active frame.
 const history=partial?previous.historyIncluded!==false:next.historyIncluded!==false;
 const historyBase=partial?previous.events:stale?previous.events:next.events;
 const events=mergeEvents(historyBase,partial?next.events:stale?next.events:[],history?160:40);
 const latest=mergeLatest(partial||stale?previous?.latest??[]:[],incoming,models);
 if(partial)return {...previous,events,latest,activeEvents,recentCompleted,lastClient,serverTime:Math.max(previous.serverTime,next.serverTime)};
 return {...(stale?previous:next),historyIncluded:history,events,latest,activeEvents,recentCompleted,lastClient,serverTime:Math.max(previous?.serverTime??0,next.serverTime)};
}
export function observedActive(snapshot){
 if(!snapshot)return [];
 const rows=snapshot.activeEvents??snapshot.latest??[];
 return rows.filter(e=>e.dispatched===1&&e.state==="running"&&matching(e,snapshot.models??[]));
}
export function modelDisplayState(model,event){
 const fixed={disabled_by_owner:"已关闭",disabled_by_tier:"未启用",cooldown:"冷却中",budget_exhausted:"预算不足",budget_unavailable:"预算未知",not_confirmed:"待确认",unconfigured:"未配置"};
 if(fixed[model.state])return fixed[model.state];
 if(event?.state==="checking")return "检查额度";
 if(event?.state==="running")return "调用中";
 if(!model.configured)return "未配置";
 // The dispatcher-ready flag isn't liveness. Expose uncertainty explicitly.
 const eventCurrent=event&&(event.updated_at??0)>=(model.health?.updated_at??0);
 if(eventCurrent&&event.state==="success"&&event.dispatched===1)return "已验证可用";
 if(eventCurrent&&["error","blocked","interrupted"].includes(event.state))return "上次失败/拦截 · 待验证";
 if(model.health?.last_status==="ok")return "已验证可用";
 if(model.health?.last_status||model.health?.consecutive_failures>0)return "上次失败 · 待验证";
 return "已就绪 · 未实测";
}
export const summaryInterval=45000;
export const liveInterval=hot=>hot?1800:4000;
