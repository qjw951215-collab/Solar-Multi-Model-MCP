// The orbit is a display preference only. Never regrade, enable, invoke or
// change a route, and never draw unavailable models as default main planets.
const preferred=["sf_deepseek","sf_glm_flash","sf_qwen","sf_hy_flash","sf_kimi_26","nim_inkling_mini","nim_lightning","nim_nano_omni","cf_llama_33","deepseek","gemini","cf_mistral_small","gpt_oss_20b","cf_qwen_coder"];
const score=id=>{const i=preferred.indexOf(id);return i<0?preferred.length:i};
export function orbitPrimary(models,latest,limit=5){
 const ready=models.filter(m=>m.configured===true&&m.state==="ready");
 const verified=m=>m.health?.last_status==="ok"||latest.get(m.tool)?.state==="success"&&latest.get(m.tool)?.dispatched===1;
 // Prefer known successful models over untested stable placeholders. Keep
 // a healthy verified preferred route steady even while a new call runs.
 const usable=ready.filter(m=>verified(m)||m.tier==="stable"&&!m.health?.consecutive_failures&&!["error","blocked","interrupted"].includes(latest.get(m.tool)?.state));
 return [...usable].sort((a,b)=>Number(verified(b))-Number(verified(a))||score(a.tool)-score(b.tool)||((latest.get(b.tool)?.updated_at??0)-(latest.get(a.tool)?.updated_at??0))||a.tool.localeCompare(b.tool)).slice(0,limit);
}
export function orbitVisible(primary,otherActive,recent,limit=8){
 const unique=new Map();
 for(const m of [...primary,...otherActive,...(recent?[recent]:[])])if(!unique.has(m.tool))unique.set(m.tool,m);
 return [...unique.values()].slice(0,limit);
}
