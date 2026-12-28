// Labels are a display preference, not a routing permission or health claim.
const preferred=["sf_deepseek","sf_glm_flash","sf_qwen","sf_hy_flash","sf_kimi_26","sf_deepseek_pro","sf_glm","sf_longcat","sf_kimi_code","sf_glm_z1","sf_qwen3_8b","sf_hunyuan_mt"];
const isSF=m=>m.provider==="SiliconFlow"||m.tool.startsWith("sf_");
const score=id=>{const i=preferred.indexOf(id);return i<0?preferred.length:i};
export function modelGroups(models){
 const groups={primary:[],backup:[]};
 for(const m of models)groups[m.ownerEnabled===true?"primary":"backup"].push(m);
 for(const rows of Object.values(groups))rows.sort((a,b)=>Number(!!b.paid)-Number(!!a.paid)||Number(isSF(b))-Number(isSF(a))||Number(["AIHubMix","TackleKey"].includes(b.provider))-Number(["AIHubMix","TackleKey"].includes(a.provider))||score(a.tool)-score(b.tool));
 return groups;
}
export function orbitPrimary(models){
 return modelGroups(models).primary;
}
// Page the whole enabled fleet; the first view includes actual in-flight calls.
// Disabled models leave main immediately; an in-flight call can still be seen
// until it completes. Do not imply a completed call is currently active.
export function orbitFleet(primary,otherActive,recent){
 const unique=new Map();
 const visible=[...otherActive,...(recent&&recent.ownerEnabled===true?[recent]:[]),...primary];
 for(const m of visible)if(!unique.has(m.tool))unique.set(m.tool,m);
 return [...unique.values()];
}
export function orbitVisible(primary,otherActive,recent,limit=8,page=0){return orbitFleet(primary,otherActive,recent).slice(page*limit,(page+1)*limit)}
