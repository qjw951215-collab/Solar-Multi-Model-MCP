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
export function preferredRoute(route,env){
 const id=equivalents.get(route?.id);
 return id&&preferSF(env)?routes[id]:route;
}
// Routing is local. No classification request or extra copy of the prompt.
export function taskOrder(prompt){
 if(/翻译|译成|翻成|translate\b/i.test(prompt))return ["sf_hy_flash","sf_qwen"];
 if(/代码|编程|调试|修复.{0,8}(报错|故障)|重构|脚本|单元测试|\b(debug|python|typescript|javascript|sql|refactor)\b/i.test(prompt))return ["sf_kimi_code","sf_deepseek_pro"];
 if(/数学|推导|证明|深度分析|逻辑推理|复杂推理|\b(prove|theorem)\b/i.test(prompt))return ["sf_deepseek_pro","sf_glm"];
 if(/销售|市场分析|竞品|商业计划|商业分析|营销|客户跟进/.test(prompt))return ["sf_glm","sf_qwen"];
 if(prompt.length>3000||/长文|文档摘要|会议纪要/.test(prompt))return ["sf_qwen","sf_kimi_26"];
 return [];
}
export function preferredChoices(statuses,now,prompt,env){
 const regular=stableChoices(statuses,now,prompt,env);
 const hub=Object.values(routes).filter(r=>migratedActive(env,r.id)&&canRouteFit(r,statuses[r.id],prompt,env)&&Number.isFinite(healthRank(statuses[r.id],now))).sort((a,b)=>Number(!statuses[a.id].paid)-Number(!statuses[b.id].paid)||healthRank(statuses[a.id],now)-healthRank(statuses[b.id],now)).map(r=>migratedRoute(r,env));
 if(!preferSF(env))return [...hub,...regular.filter(r=>!migratedActive(env,r.id))];
 const order=env.SOLAR_PAID_ONLY==="true"?taskOrder(prompt):[];
 const preferred=[...new Set([...order,"sf_deepseek","sf_glm_flash","sf_hy_flash","sf_qwen","sf_glm","sf_kimi_26","sf_longcat","sf_kimi_code","sf_deepseek_pro","sf_qwen3_8b","sf_glm_z1","sf_hunyuan_mt"])]
  .filter(id=>!migratedActive(env,id)).map(id=>routes[id]).filter(r=>canRouteFit(r,statuses[r.id],prompt,env)&&Number.isFinite(healthRank(statuses[r.id],now)))
  .sort((a,b)=>{
    const rank=r=>healthRank(statuses[r.id],now);
    return Number(rank(a)>1)-Number(rank(b)>1)||Number(order.includes(b.id))-Number(order.includes(a.id))||rank(a)-rank(b);
  });
 return [...preferred.filter(r=>statuses[r.id].paid),...hub.filter(r=>statuses[r.id].paid),...preferred.filter(r=>!statuses[r.id].paid),...hub.filter(r=>!statuses[r.id].paid),...regular.filter(r=>r.provider!=="siliconflow"&&!equivalents.has(r.id)&&!migratedActive(env,r.id))];
}
