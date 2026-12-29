import test from 'node:test';
import assert from 'node:assert/strict';
import {modelMaker} from '../lib/model-makers.mjs';
import {routes,routeStatuses} from '../lib/config-schema.mjs';
import {effectiveTaskRoutes,preferredChoices,paidFailoverPlan,taskProfiles} from '../lib/selection.mjs';
import {modelRowVM,sameRowVM,matchesModel,parseTab} from '../web/workspace-state.mjs';
import {claudeIds} from '../lib/claude.mjs';
const key='sk-synthetic-only-abcdef';
const env={SOLAR_PAID_ONLY:'true',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',SILICONFLOW_API_KEY:key,SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_FREE_CONFIRMED:'true',TACKLEKEY_API_KEY:key,TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:[...claudeIds],AIHUBMIX_API_KEY:key,AIHUBMIX_CONFIRMED:'true',AIHUBMIX_VERIFIED_IDS:[...claudeIds],DB:{}};
test('task preview is the real automatic selection order for every class and skips ineligible routes',()=>{
 const now=Date.now(),shared={available:true,unlimited:true},health={sf_hy_flash:{last_status:'error',consecutive_failures:1,updated_at:now}};
 const status=routeStatuses(env,health,now,{},shared),profiles=effectiveTaskRoutes(status,now,env);
 for(const p of profiles){
  const rule=taskProfiles.find(t=>t.id===p.id),actual=paidFailoverPlan(preferredChoices(status,now,rule.example,env,rule.voice?{voice:true,quick:true}:{}));
  assert.equal(p.primary?.route_id,actual[0]?.id);assert.equal(p.backup?.route_id,actual[1]?.id);
  assert.ok(![p.primary,p.backup].filter(Boolean).some(v=>status[v.route_id].catalogOnly||!status[v.route_id].ownerEnabled));
 }
 const sonnet=profiles.find(p=>p.id==='general').primary;assert.equal(sonnet.route_id,'claude_sonnet_56');assert.equal(sonnet.provider,'TackleKey');assert.equal(sonnet.verified,false);assert.equal(sonnet.sameModelBackup,'aihubmix');
 assert.equal(profiles.find(p=>p.id==='translate').primary.route_id,'sf_qwen');
 const disabled={...env,ROUTE_PREFERENCES:{claude_sonnet_56:{enabled:false}}};
 assert.equal(effectiveTaskRoutes(routeStatuses(disabled,health,now,{},shared),now,disabled).find(p=>p.id==='general').primary.route_id,'sf_deepseek');
 assert.equal(effectiveTaskRoutes(status,now,{}),null);
});
test('catalog makers are developers, never the API reseller; no guessed unknown company',()=>{
 assert.equal(modelMaker('sf_glm'),'智谱 AI');assert.equal(modelMaker('claude_sonnet_56'),'Anthropic');assert.equal(modelMaker('sf_kimi_code'),'月之暗面');assert.equal(modelMaker('sf_qwen'),'阿里巴巴');assert.equal(modelMaker('sf_deepseek'),'深度求索');
 assert.equal(modelMaker('unknown-route'),null);
 for(const id of Object.keys(routes))assert.ok(modelMaker(id),id);
});
test('one row view determines displayed status, company search and filter, separately from enabled switch',()=>{
 const m={tool:'claude_sonnet_56',model:'anthropic/claude-sonnet-5.6',label:'Claude Sonnet 5.6',provider:'TackleKey',state:'ready',configured:true,keyConfigured:true,ownerEnabled:true,paid:true,health:{last_status:'ok'}};
 const vm=modelRowVM(m);
 for(const q of ['Anthropic','TackleKey','Sonnet','claude_sonnet'])assert.ok(matchesModel(vm,{query:q}));
 assert.ok(matchesModel(vm,{group:'primary',availability:'ready'}));assert.ok(!matchesModel(vm,{group:'backup'}));
 assert.ok(sameRowVM(vm,modelRowVM({...m,unused:'new'})));assert.ok(!sameRowVM(vm,modelRowVM({...m,provider:'AIHubMix'})));
 const off=modelRowVM({...m,state:'disabled_by_owner',ownerEnabled:false});assert.ok(matchesModel(off,{group:'backup',availability:'off'}));assert.equal(off.state,'已关闭');
 const untested=modelRowVM({...m,catalogOnly:true});assert.equal(untested.tone,'');assert.ok(!matchesModel(untested,{availability:'ready'}));
 assert.ok(matchesModel(modelRowVM({...m,tool:'sf_deepseek',maker:'深度求索',provider:'SiliconFlow'}),{query:'硅基流动'}));
});
test('old Siri id, query and hash deep links are preserved while readable aliases resolve',()=>{
 for(const url of ['https://solar.invalid/monitor?tab=siri','https://solar.invalid/monitor?page=siri','https://solar.invalid/monitor#siri','https://solar.invalid/monitor?tab=tasks'])assert.equal(parseTab(url),'siri');
 assert.equal(parseTab('/monitor?tab=balance'),'quota');assert.equal(parseTab('/monitor?tab=records'),'history');assert.equal(parseTab('/monitor?tab=unknown'),'overview');
});
