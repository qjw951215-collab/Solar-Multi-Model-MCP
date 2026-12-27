import assert from 'node:assert/strict';
import test from 'node:test';
import {siriCrossCheckTargets} from './config-schema.mjs';
test('Siri default is unchanged unless explicitly configured',()=>{
 assert.equal(siriCrossCheckTargets({}),undefined);
 assert.deepEqual(siriCrossCheckTargets({SIRI_CROSS_CHECK_TARGETS:'cf_llama_33, gpt_oss_20b'}),['cf_llama_33','gpt_oss_20b']);
 assert.deepEqual(siriCrossCheckTargets({SIRI_CROSS_CHECK_TARGETS:'cf_llama_33,gpt_oss_20b'},['gemini','cf_llama_33']),['gemini','cf_llama_33']);
});
test('Invalid or non-stable Siri route pairs fail closed',()=>{
 for(const value of ['qwen_38,gpt_oss_20b','gemini,gemini','deepseek,gemini','gemini,unknown','gemini','gemini,cf_llama_33,gpt_oss_20b'])assert.equal(siriCrossCheckTargets({SIRI_CROSS_CHECK_TARGETS:value}),null);
 assert.equal(siriCrossCheckTargets({},'gemini,cf_llama_33'),null);
 assert.equal(siriCrossCheckTargets({},null),null);
});
