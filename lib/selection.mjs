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
