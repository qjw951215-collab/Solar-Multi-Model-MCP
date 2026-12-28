const units={points:'点',requests:'次',tokens:'Token',neurons:'Neurons'};
const icons=new Set('amd cloudflare siliconflow nvidia deepseek google gemini gemma qwen openai meta mistral minimax mimo muse liquid stepfun coze volcengine groq ibm zai kimi longcat hunyuan openrouter'.split(' '));
const icon=k=>icons.has(k)?'/assets/'+k+'.png':'';
const pad=n=>String(n).padStart(2,'0');
function beijing(t){if(typeof t!=='number'||!Number.isFinite(t))return '尚未核对';const d=new Date(t+28800000);return pad(d.getUTCMonth()+1)+'/'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes());}
function countdown(t){const sec=Math.max(0,Math.ceil(t/1000));return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(pad).join(':');}
const number=n=>n==null?'—':String(n);
function eventView(e){
 const status={success:'成功',error:'失败',running:'调用中',checking:'检查额度',blocked:'已拦截',interrupted:'中断'};
 const client={chatgpt:'GPT',gemini:'Gemini',siri:'Siri',solar:'Solar',claude:'Claude'};
 return {...e,time:beijing(e.started_at),stateLabel:status[e.state]||'未知',clientLabel:client[e.client_family]||'未识别客户端',duration:e.duration_ms==null?'—':e.duration_ms<1000?e.duration_ms+' ms':(e.duration_ms/1000).toFixed(2)+' s',tokens:e.input_tokens==null&&e.output_tokens==null?'未报告':number(e.input_tokens)+' / '+number(e.output_tokens)};
}
function overviewView(v){
 const models=(v.models||[]).map(m=>({...m,icon:icon(m.brand),enabled:m.ownerEnabled!==false&&m.enabledByTier!==false,ready:m.state==='ready'}));
 const enabled=models.filter(m=>m.enabled),ready=enabled.filter(m=>m.ready);
 return {models,enabled,ready,providerCount:new Set(enabled.map(m=>m.provider)).size,events:(v.events||[]).map(eventView),today:v.todayStats||{},failure:v.failureStats||{},sf:v.sfBalance||null,siri:v.settings&&v.settings.siri||{mode:'auto',reviewers:[]},serverTime:v.serverTime};
}
function quotaRows(v){
 return (v.providers||[]).map(q=>{
  const metric=q.metric||{},live=q.state==='live';
  return {...q,icon:icon(q.brand),primary:metric.value||'未知',status:metric.status||'待查询',checked:beijing(metric.checkedAt),open:false,timer:q.resetPlan?countdown(q.resetPlan.nextAt-v.serverTime):null,progress:live&&q.limit>0?Math.max(0,Math.min(100,100*q.remaining/q.limit)):null,unitLabel:units[q.unit]||'',officialRows:q.officialSnapshot&&q.officialSnapshot.rows||[],localUsage:q.local24h?((q.local24h.inputTokens==null&&q.local24h.outputTokens==null?'暂无已报告 Token':number((q.local24h.inputTokens||0)+(q.local24h.outputTokens||0))+' Token')+' · '+q.local24h.calls+' 次调用'):'暂无记录'};
 });
}
module.exports={beijing,countdown,overviewView,eventView,quotaRows,icon}
