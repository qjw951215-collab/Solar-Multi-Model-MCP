import {migratedActive,migratedRoute} from './verified-providers.mjs';
import {routes} from "./config-schema.mjs";
import {canRouteFit} from "./route-budgets.mjs";

// Automatic selection only. Explicit requests retain the existing route guards.
export function healthRank(s,now=Date.now()){
 if(!s?.ready||s.budget?.exhausted||s.health?.cooldown_until>now)return Infinity;
 const h=s.health;
 if(!h?.consecutive_failures)return h?.last_status==="ok"?0:1;
 // Avoid a failed route on the next turn. After the cooldown, allow it
 // behind healthy candidates without probing it in the background.
 if(!h.updated_at||now-h.updated_at<600000)return Infinity;
 return 2;
}
export function stableChoices(statuses,now=Date.now(),prompt="x",env={}){
 const priority=["cf_llama_33","gpt_oss_20b","qwen_38","gemini","nim_bolt"];
 const score=r=>healthRank(statuses[r.id],now)*100+Number(!!statuses[r.id].budget?.warning)*20+
  (priority.includes(r.id)?priority.indexOf(r.id):priority.length);
 return Object.values(routes).filter(r=>r.tier==="stable"&&!statuses[r.id]?.paid&&canRouteFit(r,statuses[r.id],prompt,env)&&Number.isFinite(healthRank(statuses[r.id],now)))
  .sort((a,b)=>score(a)-score(b));
}

// Explicit equivalents only. Never substitute a different release or a derivative.
const equivalents=new Map([
 ["deepseek","sf_deepseek"],["amd_hy","sf_hy_flash"],["amd_glm_53_flash","sf_glm_flash"],
 ["glm_53","sf_glm"],["qwen_38","sf_qwen"],
 // No SiliconFlow equivalent. Keep one of the original providers per model.
 ["nim_ultra","nemotron_ultra"],["nim_super_vl","nemotron_super_vl"],
 ["nemotron_lightning","nim_lightning"],["nemotron_nano_omni","nim_nano_omni"]
]);
export function preferSF(env){
 return env.SOLAR_SF_PRIORITY==="paid"&&env.SILICONFLOW_PAID_CONFIRMED==="true"&&
  env.SILICONFLOW_FREE_CONFIRMED==="true"&&!!env.DB;
}
export function isDuplicate(id,env){return equivalents.has(id)&&preferSF(env)}
// Status projection can identify a verified same-model standby while the
// primary is cooled. Preserve that measured transport through selection.
export function effectiveProviderRoute(route,statuses,env){
 const actual=migratedRoute(route,env),s=statuses?.[route.id];
 return actual.provider==="tacklekey"&&s?.usingFallback===true&&s.fallback?.verified===true&&s.fallback.ready===true&&s.provider_id==="aihubmix"?{...actual,provider:"aihubmix",model:s.model}:actual;
}
export function preferredRoute(route,env){
 const id=equivalents.get(route?.id);
 return id&&preferSF(env)?routes[id]:route;
}
// Routing is local. No classification request or extra copy of the prompt.
// Order describes the intended specialists, not an instruction to call all of them.
const generalPaid=["claude_sonnet_56","sf_deepseek","sf_glm_flash","sf_qwen"];
const sfPaid=["sf_deepseek","sf_glm_flash","sf_hy_flash","sf_qwen","sf_glm","sf_kimi_26","sf_longcat","sf_kimi_code","sf_deepseek_pro"];
// The hint is not a permission and never changes native model settings. Only
// recognize clearly low-stakes standalone speech. A follow-up that includes
// previous turns, reference words, or ambiguous intent retains regular routing.
export function xtQuickConversation(prompt){
 const q=String(prompt??"").trim().replace(/[。！!？?，,、；;：:]+$/u,"").trim();
 if(!q||/此前同一会话|当前问题|\n|[。！？!?；;]/u.test(q))return false;
 return /^(?:(?:嘿[，, ]*)?(?:你好[呀啊]|你好|嗨|哈喽|早上好|早安|午安|下午好|晚上好|晚安|谢谢你|谢谢|感谢|你好吗|在吗|陪我聊聊天|聊聊天|你是谁|介绍一下你自己|今天吃什么|晚餐吃什么|早餐吃什么|午餐吃什么|推荐一道家常菜|讲个冷笑话|讲个笑话|讲一个笑话|说个笑话|给我讲个笑话|讲个小故事|讲一个小故事|我好开心|我很开心|我今天很开心|我今天心情不好|我有点累|我好累)|hello|hi|hey|good morning|good evening|good night|thank you|thanks|how are you)$/iu.test(q);
}
export function taskOrder(prompt,{voice=false,quick=false,hyHealthy=false,xtVoice=false}={}){
 const q=prompt??"";
 const code=/代码|编程|调试|修复.{0,8}(报错|故障)|重构|脚本|单元测试|算法|\b(code|coding|programming|debug|python|typescript|javascript|sql|refactor)\b/i.test(q);
 const complex=/复杂|高阶|大型|架构设计|系统设计|生产级|专业分析|全面分析|严谨分析|\b(complex|advanced|production-grade|architecture|expert analysis)\b/i.test(q);
 if(xtVoice&&xtQuickConversation(q))return ["sf_hy_flash","sf_glm_flash","claude_haiku_55","sf_deepseek","claude_sonnet_56"];
 if(voice&&quick)return ["claude_haiku_55","sf_deepseek","claude_sonnet_56"];
 if(/翻译|译成|翻成|\b(translate|translation)\b/i.test(q))return [...(hyHealthy?["sf_hy_flash","sf_qwen"]:["sf_qwen","sf_hy_flash"]),"claude_sonnet_56"];
 if(/智能体|工作流编排|自主规划|多步骤规划|深度推理|逻辑推理|复杂推理|\b(agentic|multi-agent|deep reasoning|autonomous planning)\b/i.test(q))return ["claude_fable_52","claude_opus_56","sf_deepseek_pro"];
 if(code&&complex)return ["claude_opus_56","sf_kimi_code","claude_sonnet_56","sf_deepseek_pro"];
 if(code)return ["sf_kimi_code","claude_sonnet_56","sf_deepseek_pro"];
 if(/数学|推导|证明|计算题|\b(math|calculate|prove|theorem|equation)\b/i.test(q))return ["sf_deepseek_pro","sf_glm","claude_fable_52"];
 if(/销售|市场分析|竞品|商业计划|商业分析|营销|客户跟进|\b(business|sales|marketing|market analysis)\b/i.test(q))return ["sf_glm","sf_qwen","claude_sonnet_56"];
 if(q.length>3000||/长文|长篇|文档摘要|会议纪要|\b(long document|meeting minutes)\b/i.test(q))return ["sf_qwen","sf_kimi_26","claude_sonnet_56"];
 if(complex||/深度分析|\b(deep analysis)\b/i.test(q))return ["claude_opus_56","sf_deepseek_pro","claude_fable_52"];
 if(/中国|国内|中文|汉语|普通话/.test(q))return ["sf_deepseek","sf_glm","sf_qwen","claude_sonnet_56"];
 if(/快速回答|简短回答|一句话|\b(quick answer|brief answer)\b/i.test(q))return ["claude_haiku_55","sf_deepseek","claude_sonnet_56"];
 return generalPaid;
}
function paidChoices(statuses,now,prompt,env,options){
 const rank=r=>healthRank(statuses[r.id],now);
 const hy=statuses.sf_hy_flash;
 const order=taskOrder(prompt,{...options,hyHealthy:hy?.health?.last_status==="ok"&&healthRank(hy,now)===0});
 const ids=[...new Set([...order,...generalPaid,...sfPaid,"claude_opus_56","claude_fable_52","claude_haiku_55",...Object.keys(routes)])];
 const ordered=ids.map(id=>routes[id]).filter(r=>{
  const s=statuses[r.id],migrated=migratedActive(env,r.id);
  // Only verified, owner-enabled paid transports. An untested catalog entry
  // can still be explicitly requested, but never becomes an automatic choice.
  return s?.paid===true&&!s.catalogOnly&&s.verified!==false&&
   (migrated&&["tacklekey","aihubmix"].includes(s.provider_id)||!migrated&&s.provider_id==="siliconflow"&&preferSF(env))&&
   canRouteFit(r,s,prompt,env)&&rank(r)<=2;
 })
 .map(r=>effectiveProviderRoute(r,statuses,env));
 // A verified same-model standby is a separate supplier candidate in the
 // automatic chain, only after a definite refusal by the primary suppliers.
 // Cross-check/Siri callers still de-duplicate by logical model.
 const standby=ordered.filter(r=>r.provider==="tacklekey"&&statuses[r.id].fallback?.verified===true&&statuses[r.id].fallback.ready===true&&healthRank(statuses[r.id].fallback,now)<=2)
   .map(r=>({...r,provider:"aihubmix",model:statuses[r.id].fallback.model}));
 // A failed route whose cooldown and recovery window have elapsed can serve a
 // NEW explicitly requested automatic task, never a replay of the failed one.
 // Healthy/never-tested eligible routes at either primary remain preferred;
 // the backup supplier remains last, and paidFailoverPlan still allows one
 // attempt per authorized supplier. No inference is sent by selection itself.
 const recovered=r=>{
  const s=statuses[r.id];
  const providerState=s?.provider_id!==r.provider&&s?.fallback?.provider_id===r.provider?s.fallback:s;
  return Number(healthRank(providerState,now)>1);
 };
 return [...ordered,...standby].sort((a,b)=>Number(a.provider==="aihubmix")-Number(b.provider==="aihubmix")||recovered(a)-recovered(b));
}
// One healthy candidate per provider, in task order. Never send the same
// request to two models at the same supplier or retry an uncertain charge.
export function paidFailoverPlan(choices){
 const seen=new Set();
 return choices.filter(r=>{
  if(!["siliconflow","tacklekey","aihubmix"].includes(r.provider)||seen.has(r.provider))return false;
  seen.add(r.provider);return true;
 });
}
export function preferredChoices(statuses,now,prompt,env,options={}){
 if(env.SOLAR_PAID_ONLY==="true")return paidChoices(statuses,now,prompt,env,options);
 const regular=stableChoices(statuses,now,prompt,env);
 const hub=Object.values(routes).filter(r=>migratedActive(env,r.id)&&canRouteFit(r,statuses[r.id],prompt,env)&&Number.isFinite(healthRank(statuses[r.id],now))).sort((a,b)=>Number(!statuses[a.id].paid)-Number(!statuses[b.id].paid)||healthRank(statuses[a.id],now)-healthRank(statuses[b.id],now)).map(r=>effectiveProviderRoute(r,statuses,env));
 if(!preferSF(env))return [...hub,...regular.filter(r=>!migratedActive(env,r.id))];
 const order=[];
 const preferred=[...new Set([...order,"sf_deepseek","sf_glm_flash","sf_hy_flash","sf_qwen","sf_glm","sf_kimi_26","sf_longcat","sf_kimi_code","sf_deepseek_pro","sf_qwen3_8b","sf_glm_z1","sf_hunyuan_mt"])]
  .filter(id=>!migratedActive(env,id)).map(id=>routes[id]).filter(r=>canRouteFit(r,statuses[r.id],prompt,env)&&Number.isFinite(healthRank(statuses[r.id],now)))
  .sort((a,b)=>{
    const rank=r=>healthRank(statuses[r.id],now);
    return Number(rank(a)>1)-Number(rank(b)>1)||Number(order.includes(b.id))-Number(order.includes(a.id))||rank(a)-rank(b);
  });
 return [...preferred.filter(r=>statuses[r.id].paid),...hub.filter(r=>statuses[r.id].paid),...preferred.filter(r=>!statuses[r.id].paid),...hub.filter(r=>!statuses[r.id].paid),...regular.filter(r=>r.provider!=="siliconflow"&&!equivalents.has(r.id)&&!migratedActive(env,r.id))];
}

// The dashboard describes exactly these local classifier profiles, evaluated
// by the same preferredChoices function used by dispatch; no model calls.
export const taskProfiles=Object.freeze([
 {id:"general",label:"日常问答",example:"请介绍量子计算"},
 {id:"domestic",label:"中文日常",example:"中国国内生活建议"},
 {id:"code",label:"普通编程",example:"编写 Python 脚本"},
 {id:"advanced",label:"高阶编程 / 分析",example:"复杂代码架构设计"},
 {id:"agent",label:"复杂任务 / 推理",example:"智能体自主规划"},
 {id:"math",label:"数学推理",example:"数学定理证明"},
 {id:"business",label:"商业分析",example:"市场分析和销售计划"},
 {id:"long",label:"长文处理",example:"整理会议纪要"},
 {id:"translate",label:"翻译",example:"翻译成中文"},
 {id:"voice",label:"Siri 快速语音",example:"你好",voice:true}
]);
export function effectiveTaskRoutes(statuses,now,env){
 if(env.SOLAR_PAID_ONLY!=="true")return null;
 const entry=r=>{
  if(!r)return null;
  const s=statuses[r.id],effective=r.provider==="aihubmix"&&s.provider_id!==r.provider?s.fallback:s;
  return {route_id:r.id,model:r.model,provider:effective?.provider??s.provider,provider_id:r.provider,
   verified:effective?.health?.last_status==="ok"&&healthRank(effective,now)===0,
   sameModelBackup:r.provider==="tacklekey"&&s.fallback?.ready===true?s.fallback.provider_id:null};
 };
 return taskProfiles.map(({id,label,example,voice})=>{
  const [primary,backup]=paidFailoverPlan(preferredChoices(statuses,now,example,env,voice?{voice:true,quick:true}:{}));
  return {id,label,primary:entry(primary),backup:entry(backup)};
 });
}
