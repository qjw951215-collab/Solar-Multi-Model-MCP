import test from 'node:test';
import assert from 'node:assert/strict';
import {siriVoiceCandidates,siriVoiceReply,siriVoiceUnavailable,siriVoicePlan} from './siri-voice.mjs';
test('voice chooses three distinct ready personal free providers, skips exhausted and prototype-only',()=>{
 const ready={ready:true};const statuses={orca_deepseek:ready,gpt_oss_20b:ready,gpt_oss_120b:ready,cf_llama_33:{ready:false},cf_mistral_small:ready,deepseek:ready,gemini:ready,nim_bolt:ready,nemotron_lightning:ready,intellect_4:ready};
 const selected=siriVoiceCandidates(statuses);assert.deepEqual(selected,['cf_mistral_small','intellect_4','gpt_oss_20b']);
 assert.ok(!selected.includes('deepseek'));assert.ok(!selected.includes('gemini'));
});
test('voice cross checks independently and synthesizes one natural answer in three calls',async()=>{
 const seen=[];const v=await siriVoiceReply('question',['a','b','c'],async(id,prompt,deadline)=>{seen.push({id,prompt,deadline});return id==='c'?'自然回答':id==='a'?'候选甲':'候选乙'});
 assert.deepEqual(v,{reply:'自然回答',answered:true});assert.equal(seen.length,3);assert.ok(seen.every(x=>x.deadline===undefined));assert.equal(seen[0].prompt,'question');assert.equal(seen[1].prompt,'question');assert.match(seen[2].prompt,/候选甲.*候选乙/);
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

test('adaptive plan selects one for simple voice and four for complex or explicit deep',()=>{
 const ready={ready:true,health:{last_status:'ok',consecutive_failures:0}};
 const states={cf_llama_33:ready,cf_qwen_coder:ready,cf_mistral_small:ready,glm_47_flash:ready,gpt_oss_120b:ready,gpt_oss_20b:ready,deepseek:ready,nim_lightning:ready,gemini:ready};
 const simple=siriVoicePlan('你好');assert.equal(simple.count,1);
 assert.deepEqual(siriVoiceCandidates(states,undefined,'你好',{},simple),['cf_llama_33']);
 const deep=siriVoicePlan('全面分析代码报错与解决方案');assert.equal(deep.count,4);assert.equal(deep.task,'code');
 const selected=siriVoiceCandidates(states,undefined,'全面分析代码报错与解决方案',{},deep);
 assert.equal(selected.length,4);assert.equal(selected.at(-1),'cf_llama_33');assert.ok(selected.includes('cf_qwen_coder'));assert.ok(selected.includes('gpt_oss_120b'));
 assert.ok(!selected.some(id=>['gemini','deepseek','nim_lightning'].includes(id)));
 assert.equal(siriVoicePlan('简单问题',{depth:'deep'}).count,4);
});
test('five-model explicit collaboration keeps all, bounded concurrency and full answer',async()=>{
 const seen=[];let active=0,peak=0;
 const full='回答'.repeat(2500);
 const v=await siriVoiceReply('question',['a','b','c','d','e'],async(id,prompt)=>{seen.push(id);active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,1));active--;return id==='e'?(assert.match(prompt,/a.*b.*c.*d/),full):id});
 assert.deepEqual(v,{reply:full,answered:true});assert.deepEqual(seen,['a','b','c','d','e']);assert.ok(peak<=3);
 assert.equal(siriVoicePlan('Please debug this Python code').task,'code');
});
test('owner chosen Siri primary and reviewer pool respect enabled health, no unrelated fallback',()=>{
 const ready={ready:true,health:{last_status:'ok',consecutive_failures:0}};
 const statuses={cf_llama_33:ready,cf_mistral_small:ready,gpt_oss_120b:ready,gpt_oss_20b:ready,deepseek:ready,nim_lightning:ready};
 const env={SIRI_UI_PREFERENCE:{mode:'custom',primary:'gpt_oss_120b',reviewers:['cf_mistral_small','cf_llama_33']}};
 assert.deepEqual(siriVoiceCandidates(statuses,undefined,'问候',env,{count:1}),['gpt_oss_120b']);
 assert.deepEqual(siriVoiceCandidates(statuses,undefined,'问题',env,{count:4}),['cf_mistral_small','cf_llama_33','gpt_oss_120b']);
 assert.deepEqual(siriVoiceCandidates({...statuses,gpt_oss_120b:{ready:false}},undefined,'问题',env,{count:4}),['cf_llama_33','cf_mistral_small']);
 assert.deepEqual(siriVoiceCandidates({gpt_oss_20b:ready},undefined,'问题',env,{count:4}),[]);
});

test('split quick and complex route selection honors every explicitly selected healthy collaborator',async()=>{
 const {xtSiriVoicePlan}=await import('./siri-voice.mjs');
 const ready={ready:true,health:{last_status:'ok',consecutive_failures:0}};
 const statuses=Object.fromEntries(['cf_llama_33','gpt_oss_20b','gpt_oss_120b','cf_mistral_small','cf_qwen_coder','glm_47_flash','intellect_4'].map(id=>[id,{...ready,model:id}]));
 const env={SIRI_UI_PREFERENCE:{version:2,quick:{mode:'custom',primary:'gpt_oss_20b',reviewers:[]},complex:{mode:'custom',primary:'gpt_oss_120b',reviewers:['cf_llama_33','cf_mistral_small','cf_qwen_coder','glm_47_flash','intellect_4']},native:{quick:true,complex:true}}};
 assert.deepEqual(siriVoiceCandidates(statuses,undefined,'你好',env,siriVoicePlan('你好')),['gpt_oss_20b']);
 const q='分析',plan=siriVoicePlan(q);
 assert.deepEqual(siriVoiceCandidates(statuses,undefined,q,env,plan),['cf_llama_33','cf_mistral_small','cf_qwen_coder','glm_47_flash','intellect_4','gpt_oss_120b']);
 assert.deepEqual(siriVoiceCandidates({...statuses,gpt_oss_20b:{ready:false}},undefined,'你好',env,siriVoicePlan('你好')),[]);
 assert.deepEqual(siriVoiceCandidates(statuses,undefined,'你好',{...env,SOLAR_PAID_ONLY:'true'},siriVoicePlan('你好')),[]);
 assert.equal(xtSiriVoicePlan('此前同一会话（仅供参考）：\n用户：详细分析复杂代码和架构方案\n助手：'+ '回答'.repeat(200)+'\n当前问题：\n你好').count,1);
 assert.equal(xtSiriVoicePlan('此前同一会话（仅供参考）：\n用户：你好\n助手：你好\n当前问题：\n解释复杂架构设计').count>1,true);
});
