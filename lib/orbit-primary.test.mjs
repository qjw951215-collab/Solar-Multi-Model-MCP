import test from 'node:test';
import assert from 'node:assert/strict';
import {orbitPrimary,orbitVisible} from './orbit-primary.mjs';
const ready=(tool,tier='experimental',success=true)=>({tool,tier,configured:true,state:'ready',health:{last_status:success?'ok':null,consecutive_failures:0}});
test('orbit shows five known healthy preferred models without altering route tiers',()=>{
 const rows=[ready('gemini','stable'),ready('nim_lightning','flaky'),ready('nim_inkling_mini'),ready('nim_nano_omni'),ready('deepseek','flaky'),ready('cf_llama_33','stable'),{...ready('nim_bolt','stable'),state:'cooldown'},ready('unused','stable',false)];
 assert.deepEqual(orbitPrimary(rows,new Map()).map(x=>x.tool),['nim_inkling_mini','nim_lightning','nim_nano_omni','cf_llama_33','deepseek']);
 assert.equal(rows[2].tier,'experimental');
});
test('unavailable, failed or untested unstable models do not occupy main planets; real activity stays visible',()=>{
 const rows=[{...ready('nim_inkling_mini'),state:'budget_exhausted'},ready('nim_kimi_k31','experimental',false),ready('cf_llama_33','stable',false),ready('cf_qwen_coder','flaky')];
 const p=orbitPrimary(rows,new Map([['cf_llama_33',{state:'error'}]]));
 assert.deepEqual(p.map(m=>m.tool),['cf_qwen_coder']);
 assert.deepEqual(orbitVisible(p,[rows[1],rows[3]],rows[1]).map(m=>m.tool),['cf_qwen_coder','nim_kimi_k31']);
});
