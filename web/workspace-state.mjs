import {modelMaker,makerAliases} from '../lib/model-makers.mjs';
import {modelDisplayState} from './monitor-state.mjs';
const tabs=new Set(['overview','models','siri','quota','history','settings']);
const aliases={home:'overview',tasks:'siri',task:'siri',balance:'quota',records:'history'};
export function parseTab(url){
 const u=new URL(url,'https://solar.invalid');
 const value=(u.searchParams.get('tab')??u.searchParams.get('page')??u.hash.slice(1)??'').toLowerCase();
 const id=aliases[value]??value;
 return tabs.has(id)?id:'overview';
}
export function modelRowVM(m,e){
 const maker=m.maker??modelMaker(m.tool);
 const state=m.catalogOnly&&m.state==='ready'?'待实测 · 目录已发现':modelDisplayState(m,e);
 const tone=state==='已验证可用'?'healthy':m.state==='cooldown'||state.includes('失败')||state.includes('拦截')?'caution':'';
 const name=(m.label||m.short||m.model).split(' · ')[0];
 const search=[name,m.short,m.model,m.tool,maker??'',makerAliases[maker]??'',m.provider,m.provider==='SiliconFlow'?'硅基流动':''].join(' ').toLowerCase();
 return {tool:m.tool,name,maker:maker??'开发者未确认',provider:m.provider,state,tone,ownerEnabled:m.ownerEnabled,configured:!!m.keyConfigured,paid:!!m.paid,warning:!!m.budget?.warning&&!m.budget?.exhausted,search};
}
export function sameRowVM(a,b){return a===b||Object.keys(a).every(k=>a[k]===b[k]);}
export function matchesModel(row,{query='',group='all',provider='',availability='',billing=''}={}){
 return (!query||row.search.includes(query.trim().toLowerCase()))&&
 (!provider||row.provider===provider)&&(!billing||(billing==='paid')===row.paid)&&
 (group==='all'||(group==='primary')===!!row.ownerEnabled)&&
 (!availability||(availability==='ready'?row.tone==='healthy':availability==='off'?!row.ownerEnabled:!!row.ownerEnabled&&row.tone!=='healthy'));
}
