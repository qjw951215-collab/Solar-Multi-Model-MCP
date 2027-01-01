import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDB} from "./sqlite.mjs";
import {issueSFSkillChallenge,saveSFSkillConfirmation,loadSFSkillConfirmation,disableSFSkills} from "./sf-skill-confirmation.mjs";
import {availableSFSkills,SF_SKILL_MODELS} from "./sf-skills.mjs";
const ids=Object.values(SF_SKILL_MODELS),key="sk-just-synthetic-fixture-key";
const visible=ids.map(model_id=>({model_id,present:true}));
function fixture(t){const db=createDB(":memory:");t.after(()=>db.close());return {DB:db.DB,SILICONFLOW_API_KEY:key,SILICONFLOW_FREE_CONFIRMED:"true",MCP_SETTINGS_ENCRYPTION_KEY:"a".repeat(64)}}
function form(env,selected=ids,issued=Date.now()-1000){
 const c=issueSFSkillChallenge(env,visible,issued);
 const f=new URLSearchParams({...c,confirmed:"yes"});
 for(const id of selected)f.append("models",id);return f;
}
const providerFixture=fn=>async(url,init)=>{
 assert.equal(init.method,"GET");assert.equal(init.body,undefined);assert.equal(init.headers.Authorization,"Bearer "+key);
 const k=new URL(url).searchParams.get("sub_type"),j=["chat","speech-to-text","embedding","reranker"].indexOf(k);
 assert.ok(j>=0);return fn?fn(j):Response.json({data:[{id:ids[j]}]});
};
test("requires key, database, separate free confirmation, visible models; signed form does not contain key or fingerprint",t=>{
 const env=fixture(t),hash=createHash("sha256").update(key).digest("hex");
 for(const e of [{},{...env,SILICONFLOW_API_KEY:"invalid"},{...env,SILICONFLOW_FREE_CONFIRMED:"false"},{...env,MCP_SETTINGS_ENCRYPTION_KEY:undefined}])assert.equal(issueSFSkillChallenge(e,visible),null);
 assert.equal(issueSFSkillChallenge(env,[]),null);
 const c=issueSFSkillChallenge(env,visible);
 assert.ok(c);assert.doesNotMatch(JSON.stringify(c),new RegExp(key+"|"+hash));
});
test("form validates exact IDs, CSRF challenge, key binding, freshness and no duplicates before any GET",async t=>{
 const env=fixture(t);let calls=0;const opt={fetcher:()=>{calls++;throw Error("unexpected")}};
 const forms=[form(env,["paid/other"]),form(env,[ids[0],ids[0]]),form(env,[ids[0]],Date.now()-360000),form(env,[ids[0]],Date.now()+60000)];
 const wrong=form(env);wrong.set("challenge","0".repeat(64));forms.push(wrong);
 const no=form(env);no.delete("confirmed");forms.push(no);
 const raw=form(env);raw.append("key",key);forms.push(raw);
 for(const f of forms)assert.equal((await saveSFSkillConfirmation(env,f,opt)).ok,false);
 assert.equal((await saveSFSkillConfirmation({...env,SILICONFLOW_API_KEY:"sk-rotated-synthetic-fixture"},form(env),opt)).ok,false);assert.equal(calls,0);
});
test("confirmed exact visible subset persists only key digest, IDs and timestamp; key rotation invalidates, replay and older concurrent saves cannot overwrite",async t=>{
 const env=fixture(t);
 const old=form(env,[ids[0]],Date.now()-2000),fresh=form(env,[ids[2],ids[3]],Date.now()-1000);
 const result=await saveSFSkillConfirmation(env,fresh,{fetcher:providerFixture()});assert.deepEqual(result,{ok:true,models:[ids[2],ids[3]]});
 const loaded=await loadSFSkillConfirmation(env);assert.deepEqual(availableSFSkills(loaded).map(t=>t.name),["sf_embed","sf_rerank"]);
 const rotated=await loadSFSkillConfirmation({...env,SILICONFLOW_API_KEY:"sk-rotated-synthetic-key"});assert.equal(availableSFSkills(rotated).length,0);
 assert.equal((await saveSFSkillConfirmation(env,old,{fetcher:providerFixture()})).reason,"confirmation_already_replaced");
 assert.equal((await saveSFSkillConfirmation(env,fresh,{fetcher:providerFixture()})).reason,"confirmation_already_replaced");
 const stored=JSON.stringify((await env.DB.prepare("SELECT * FROM solar_sf_skill_confirmation").bind().all()).results);
 assert.doesNotMatch(stored,new RegExp(key));assert.ok(stored.includes(ids[2]));assert.ok(!stored.includes(ids[0]));
});
test("no provider directory proof, policy rejection, and changed key between GET and save leave DB empty",async t=>{
 const env=fixture(t);
 const f=form(env,[ids[1]]);
 const denied=await saveSFSkillConfirmation(env,f,{fetcher:providerFixture(j=>j===1?new Response(null,{status:403}):Response.json({data:[{id:ids[j]}]}))});assert.equal(denied.reason,"catalog_not_verified");
 const raced=await saveSFSkillConfirmation(env,f,{fetcher:providerFixture(),reload:async()=>({...env,SILICONFLOW_API_KEY:"sk-rotated-synthetic-key"})});assert.equal(raced.reason,"effective_key_changed");
 assert.equal((await env.DB.prepare("SELECT * FROM solar_sf_skill_confirmation").bind().all()).results.length,0);
});

test("one-click revoke leaves a tombstone; stale challenge cannot revive and old model settings survive",async t=>{
 const env=fixture(t),old=form(env,[ids[0]],Date.now()-1000);
 assert.equal((await saveSFSkillConfirmation(env,old,{fetcher:providerFixture()})).ok,true);
 assert.equal((await disableSFSkills(env)).ok,true);
 const state=await loadSFSkillConfirmation(env);assert.equal(availableSFSkills(state).length,0);assert.equal(state.SILICONFLOW_API_KEY,key);assert.equal(state.SILICONFLOW_FREE_CONFIRMED,"true");
 assert.equal((await saveSFSkillConfirmation(env,old,{fetcher:providerFixture()})).reason,"confirmation_already_replaced");
});

import {monitoredMcp} from "./mcp-monitor.mjs";
function invokeMonitored(env,method,params,fetcher){
 return monitoredMcp(new Request("https://synthetic.invalid/mcp",{method:"POST",headers:{"x-solar-verified-owner":"synthetic-owner"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}),env,fetcher);
}
const unpack=r=>JSON.parse(r.result.content[0].text);
test("missing DB binding or confirmation read outage hides and rejects skills despite live environment attestation; old tools/status unchanged",async t=>{
 const env=fixture(t);
 const confirmed={...env,SOLAR_SF_SKILLS_KEY_SHA256:createHash("sha256").update(key).digest("hex"),SOLAR_SF_SKILLS_CONFIRMED_MODELS:ids.join(","),SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:new Date().toISOString()};
 assert.equal(availableSFSkills(confirmed).length,4);
 let sent=0;
 const fetcher=()=>{sent++;return Response.json({});};
 const old={...env,DB:undefined};
 const select={name:"models_status",arguments:{include_tools:true}};
 const baseline=(await (await invokeMonitored(old,"tools/list",{},fetcher)).json()).result.tools;
 const baselineStatus=await (await invokeMonitored(old,"tools/call",select,fetcher)).json();
 const noDb={...confirmed,DB:undefined};
 assert.equal(availableSFSkills(await loadSFSkillConfirmation(noDb)).length,0);
 const brokenDb={...confirmed,DB:{...env.DB,prepare(sql){if(sql.includes("solar_sf_skill_confirmation"))throw Error("synthetic read outage");return env.DB.prepare(sql);}}};
 for(const bad of [noDb,brokenDb]){
  const tools=(await (await invokeMonitored(bad,"tools/list",{},fetcher)).json()).result.tools;
  assert.deepEqual(tools,baseline);
  const status=await(await invokeMonitored(bad,"tools/call",select,fetcher)).json();
  if(bad===noDb)assert.deepEqual(status,baselineStatus);
  else {const st=unpack(status);assert.deepEqual(st.service_tools.tools,baseline.map(t=>t.name));assert.equal(st.sf_embed,undefined);}
  for(const name of Object.keys(SF_SKILL_MODELS)){
   const call=await(await invokeMonitored(bad,"tools/call",{name,arguments:{provider:"siliconflow",model:SF_SKILL_MODELS[name],allow_external_data:true,input:["synthetic"]}},fetcher)).json();
   assert.equal(unpack(call).code,"SKILL_DISABLED_OR_PRICE_CONFIRMATION_STALE");
  }
 }
 assert.equal(sent,0);
 const oldCall={name:"gemini_ask",arguments:{prompt:"synthetic"}};
 const before=await(await invokeMonitored(old,"tools/call",oldCall,fetcher)).json();
 const after=await(await invokeMonitored(noDb,"tools/call",oldCall,fetcher)).json();
 assert.deepEqual(after,before);assert.equal(sent,0);
 const normal=(await(await invokeMonitored(confirmed,"tools/list",{},fetcher)).json()).result.tools;
 assert.equal(normal.filter(x=>Object.hasOwn(SF_SKILL_MODELS,x.name)).length,4);
 assert.deepEqual(normal.filter(x=>!Object.hasOwn(SF_SKILL_MODELS,x.name)),baseline);
});
