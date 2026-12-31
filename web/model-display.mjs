// Presentation only. Exact vendor model IDs, tool values, and provider routes
// continue to come from the server. Never infer a generation from a route name.
const knownGoogleNames=Object.freeze({
 'gemini-3.5-flash-lite':'Gemini 3.5 Flash-Lite',
 'gemini-helium':'Gemini Helium',
 'gemini-4-hydrogen':'Gemini 4 Hydrogen',
 'gemma-4-31b-it':'Gemma 4 31B IT',
 'gemma-4-31b-it-free':'Gemma 4 31B IT',
 'gemma-4-26b-a4b-it':'Gemma 4 26B A4B IT'
});
const googleRoutes=new Set(['gemini','gemini_helium','gemini_hydrogen','gemma_4','gemma_26']);
export function displayModelName(m){
 if(!m)return '';
 const id=String(m.model??'');
 if(googleRoutes.has(m.tool)){
  const key=id.toLowerCase().replace(/^google\//,'');
  // These are explicit aliases from the configured Google/TackleKey/AIHubMix
  // catalog, not a heuristic for arbitrary future models.
  return Object.hasOwn(knownGoogleNames,key)?knownGoogleNames[key]:id||'型号未确认';
 }
 if(m.tool==='liquid_lfm3'&&id.toLowerCase()==='liquid/lfm-3-1.7b:free')return 'LFM3-1.7B';
 return String(m.label||id||m.short||'型号未确认').split(' · ')[0];
}
export function displayEventModelName(event,models){
 const match=models.find(m=>(event.tool===m.tool+'_ask'||event.tool===m.tool+'_probe')&&event.model===m.model&&event.provider===m.provider);
 return match?displayModelName(match):event.model||'型号未确认';
}
export function displayTaskModelName(route,model){
 return model&&route.route_id===model.tool&&route.model===model.model&&route.provider===model.provider?displayModelName(model):route.model;
}
// Match "Gemini4" and "Gemini 4" without conflating a decimal generation with
// a different integer generation. Search only; nothing is sent upstream.
export const compactModelSearch=value=>String(value??'').toLowerCase().replace(/\s+/g,'');
