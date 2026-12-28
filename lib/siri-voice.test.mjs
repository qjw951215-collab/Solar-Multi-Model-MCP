import test from 'node:test';
import assert from 'node:assert/strict';
import {siriVoiceCandidates,siriVoiceReply,siriVoiceUnavailable} from './siri-voice.mjs';
test('voice chooses three distinct ready personal free providers, skips exhausted and prototype-only',()=>{
 const ready={ready:true};const statuses={orca_deepseek:ready,gpt_oss_20b:ready,gpt_oss_120b:ready,cf_llama_33:{ready:false},cf_mistral_small:ready,deepseek:ready,gemini:ready,nim_bolt:ready,nemotron_lightning:ready,intellect_4:ready};
 const selected=siriVoiceCandidates(statuses);assert.deepEqual(selected,['gpt_oss_20b','intellect_4','cf_mistral_small']);
 assert.ok(!selected.includes('deepseek'));assert.ok(!selected.includes('gemini'));
});
test('voice cross checks independently and synthesizes one natural answer in three calls',async()=>{
 const seen=[];const v=await siriVoiceReply('question',['a','b','c'],async(id,prompt,deadline)=>{seen.push({id,prompt,deadline});return id==='c'?'自然回答':id==='a'?'候选甲':'候选乙'});
 assert.deepEqual(v,{reply:'自然回答',answered:true});assert.equal(seen.length,3);assert.equal(seen[0].prompt,'question');assert.equal(seen[1].prompt,'question');assert.match(seen[2].prompt,/候选甲.*候选乙/);
});
test('voice hides provider failures and preserves honest fallback without retry',async()=>{
 let calls=0;const v=await siriVoiceReply('x',['a','b','c'],async id=>{calls++;if(id==='b')return '有效答案';throw Error('secret 401 timeout')});
 assert.equal(calls,3);assert.deepEqual(v,{reply:'有效答案',answered:true});
 assert.deepEqual(await siriVoiceReply('x',['a'],async()=>{throw Error('technical error')}),{reply:siriVoiceUnavailable,answered:false});
 assert.deepEqual(await siriVoiceReply('x',[],async()=>{throw Error('unexpected')}),{reply:siriVoiceUnavailable,answered:false});
});
test('voice keeps verified Llama as the main answerer, fills with distinct healthy routes',()=>{
 const ready={ready:true,health:{last_status:'ok',consecutive_failures:0}};
 const states={cf_llama_33:ready,cf_granite:ready,cf_mistral_small:{...ready,budget:{calls:4}},cf_qwen_coder:{...ready,budget:{calls:2}},glm_47_flash:{...ready,budget:{warning:true}},cf_llama4:{...ready,health:{consecutive_failures:1}}};
 assert.equal(siriVoiceCandidates(states).at(-1),'cf_llama_33');
 assert.equal(siriVoiceCandidates(states).length,3);
 assert.ok(!siriVoiceCandidates(states).includes('cf_llama4'));
 assert.deepEqual(siriVoiceCandidates({...states,gpt_oss_20b:ready,intellect_4:ready}),['gpt_oss_20b','intellect_4','cf_llama_33']);
 assert.deepEqual(siriVoiceCandidates({...states,gpt_oss_20b:ready},['cf_llama_33','gpt_oss_20b']),['gpt_oss_20b','cf_llama_33']);
 assert.deepEqual(siriVoiceCandidates({cf_llama_33:{...ready,model:'same'},cf_granite:{...ready,model:'same'},cf_llama4:{ready:false}}),['cf_llama_33']);
});
test('one reviewer still sends its result to the selected primary model; main failure uses verified answer',async()=>{
 const seen=[];const v=await siriVoiceReply('test',['review','main'],async(id,prompt)=>{seen.push([id,prompt]);return id==='main'?'final':'candidate'});
 assert.deepEqual(v,{reply:'final',answered:true});assert.equal(seen.length,2);assert.match(seen[1][1],/candidate/);
 const fallback=await siriVoiceReply('test',['review','main'],async id=>{if(id==='main')throw Error('timeout');return 'valid'});
 assert.deepEqual(fallback,{reply:'valid',answered:true});
});

test('recovered voice route returns behind proven routes, active cooldown excluded',()=>{
 const health={last_status:'upstream_error',consecutive_failures:3,updated_at:Date.now()-1900000};
 const s={cf_llama_33:{ready:true,health},gpt_oss_20b:{ready:true,health:{last_status:'ok'}}};
 assert.deepEqual(siriVoiceCandidates(s),['cf_llama_33','gpt_oss_20b']);
 health.cooldown_until=Date.now()+50000;
 assert.deepEqual(siriVoiceCandidates(s),['gpt_oss_20b']);
});
