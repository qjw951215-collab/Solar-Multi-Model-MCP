import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {readSiriPreference,updateSiriPreference,defaultSiriPreference,parseSiriPreference} from './siri-preferences.mjs';
test('Siri preferences persist independently and reject prototype-only or disabled routes',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);
 const env={DB,MCP_ENABLED_TIERS:'all'};
 assert.deepEqual(await readSiriPreference(env),defaultSiriPreference);
 const config={mode:'custom',primary:'gpt_oss_120b',reviewers:['cf_llama_33','cf_mistral_small']};
 assert.equal((await updateSiriPreference(env,config)).ok,true);
 assert.deepEqual(await readSiriPreference(env),config);
 assert.equal((await updateSiriPreference(env,{...config,primary:'deepseek'})).ok,false);
 assert.equal(parseSiriPreference({...config,reviewers:['gpt_oss_120b']}),null);
 await DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,0,0,?)").bind("gpt_oss_20b",Date.now()).run();
 assert.equal((await updateSiriPreference(env,{...config,primary:'gpt_oss_20b'})).ok,false);
 assert.deepEqual(await readSiriPreference(env),config);
 assert.equal((await updateSiriPreference(env,defaultSiriPreference)).ok,true);
 assert.deepEqual(await readSiriPreference(env),defaultSiriPreference);
});

test('split Siri preference migrates old settings and saves quick/complex independently',async t=>{
 const {readSiriSettings}=await import('./siri-preferences.mjs');
 const {DB,close}=createDB(':memory:');t.after(close);
 const env={DB,MCP_ENABLED_TIERS:'all'};
 const old={mode:'custom',primary:'gpt_oss_120b',reviewers:['cf_llama_33','cf_mistral_small']};
 assert.equal((await updateSiriPreference(env,old)).ok,true);
 assert.deepEqual(await readSiriSettings(env),{version:2,quick:{...old,reviewers:[]},complex:old,native:{quick:false,complex:false}});
 const quick={mode:'custom',primary:'gpt_oss_20b',reviewers:[]};
 assert.equal((await updateSiriPreference(env,{section:'quick',...quick})).ok,true);
 assert.deepEqual(await readSiriSettings(env),{version:2,quick,complex:old,native:{quick:true,complex:false}});
 assert.equal((await updateSiriPreference(env,{section:'quick',...old})).ok,false);
 assert.equal((await updateSiriPreference(env,{section:'bad',...quick})).ok,false);
 const complex={mode:'custom',primary:'cf_llama_33',reviewers:['cf_mistral_small']};
 const saves=await Promise.all([updateSiriPreference(env,{section:'quick',...defaultSiriPreference}),updateSiriPreference(env,{section:'complex',...complex})]);
 assert.ok(saves.every(r=>r.ok));
 const expected={version:2,quick:defaultSiriPreference,complex,native:{quick:true,complex:true}};
 assert.deepEqual(await readSiriSettings(env),expected);
 assert.deepEqual(await readSiriPreference(env),complex);
 await DB.prepare("INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) VALUES(?,0,0,?)").bind("gpt_oss_20b",Date.now()).run();
 assert.equal((await updateSiriPreference(env,{section:'quick',...quick})).ok,false);
 assert.deepEqual(await readSiriSettings(env),expected);
 // Old whole-setting client maintains native activation for the already-activated
 // sections, but its shared settings continue to apply to both modes.
 assert.equal((await updateSiriPreference(env,old)).ok,true);
 assert.deepEqual(await readSiriSettings(env),{version:2,quick:{...old,reviewers:[]},complex:old,native:{quick:true,complex:true}});
});
