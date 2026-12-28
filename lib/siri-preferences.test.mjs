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
