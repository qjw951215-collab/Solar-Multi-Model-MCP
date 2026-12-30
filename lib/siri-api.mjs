import {validAccessToken,siriCrossCheckTargets} from "./config-schema.mjs";
import {INTERNAL_PAID_DISPATCH,INTERNAL_VOICE_AUTO,INTERNAL_BACKUP_ONLY,isDefinitivePaidRejection} from "./gemini-mcp.mjs";
import {readAppUpdate} from "./app-release.mjs";
import {INTERNAL_DIALOGUE_PREFERENCE,readDialoguePreference,dialogueSummary} from "./dialogue-preferences.mjs";
import {readSiriPreference} from "./siri-preferences.mjs";
import {preferSF} from "./selection.mjs";
import {paidSF} from "./siliconflow.mjs";
import {INTERNAL_SIRI_REQUEST,INTERNAL_SIRI_MEDIA,MAX_SIRI_BODY,parseSiriMedia,allowedMediaRoute} from "./siri-media.mjs";
import {siriVoiceCandidates,siriVoiceReply,siriVoiceUnavailable,siriVoicePlan} from "./siri-voice.mjs";
import {siriGoogleDiagnostic} from "./google-diagnostics.mjs";
import {monitoredMcp} from "./mcp-monitor.mjs";
// Siri has a separate, revocable capability: invoke only the three existing
// guarded tools. It cannot log in, authorize OAuth, read keys or change settings.
const siriJson=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
const enc=new TextEncoder();
async function same(a,b){const A=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(a??"")))),B=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(b??""))));return A.reduce((d,x,i)=>d|(x^B[i]),0)===0}
export async function siriAuthorized(req,env){
 return validAccessToken(env)&&typeof env.SIRI_ACCESS_TOKEN==="string"&&/^[a-f0-9]{64}$/i.test(env.SIRI_ACCESS_TOKEN)&&!await same(env.SIRI_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN)&&await same(req.headers.get("Authorization"),"Bearer "+env.SIRI_ACCESS_TOKEN);
}
// App capability has its own credential and cannot inherit the Siri or owner
// token. A bad/colliding App setting disables only this new entry point.
export async function dialogueConfigured(env){
 const key=env.SOLAR_DIALOGUE_TOKEN;
 return validAccessToken(env)&&typeof key==="string"&&/^[a-f0-9]{64}$/i.test(key)&&
  !await same(key.toLowerCase(),env.MCP_ACCESS_TOKEN.trim().toLowerCase())&&
  !await same(key.toLowerCase(),String(env.SIRI_ACCESS_TOKEN??"").trim().toLowerCase());
}
export async function dialogueAuthorized(req,env){
 return await dialogueConfigured(env)&&await same(req.headers.get("Authorization"),"Bearer "+env.SOLAR_DIALOGUE_TOKEN);
}
const sameOrigin=req=>!req.headers.get("Origin")||req.headers.get("Origin")===new URL(req.url).origin;
export async function siriApi(req,env,{fetcher=fetch,load=async e=>e,owner="solar-owner",defer,dialogue=false}={}){
 const client=dialogue?"dialogue":"solar";
 const replyJson=(data,status=200)=>siriJson(dialogue?{...data,client:"Solar Dialogue"}:data,status);
 const internalRequest=(name,args)=>new Request(new URL("/mcp",req.url),{method:"POST",headers:{"Content-Type":"application/json","x-solar-verified-owner":owner},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})});
 const fail=(reply,status)=>replyJson({ok:false,reply},status);
 if(dialogue?!await dialogueConfigured(env):!validAccessToken(env)||typeof env.SIRI_ACCESS_TOKEN!=='string'||!/^[a-f0-9]{64}$/i.test(env.SIRI_ACCESS_TOKEN)||await same(env.SIRI_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN))return fail(dialogue?'Solar 对话尚未启用。':'Jarvis 尚未启用。',503);
 if(req.method!=='POST')return fail('请使用 POST。',405);
 if(!sameOrigin(req))return fail('请求来源不允许。',403);
 const auth=req.headers.get('Authorization')||'';
 if(auth.length!==71||!auth.startsWith('Bearer ')||!await same(auth.slice(7),dialogue?env.SOLAR_DIALOGUE_TOKEN:env.SIRI_ACCESS_TOKEN))return fail(dialogue?'Solar 对话访问口令无效。':'Jarvis 访问口令无效。',401);
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))return fail('需要 JSON 请求。',415);
 if(Number(req.headers.get('Content-Length')||'0')>MAX_SIRI_BODY)return fail('请求过长。',413);
 let body,size=0;
 try{
  const reader=req.body?.getReader();if(!reader)return fail('缺少请求。',400);
  const decoder=new TextDecoder();let raw='';
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_SIRI_BODY){await reader.cancel();return fail('请求过长。',413)}raw+=decoder.decode(value,{stream:true})}
  body=JSON.parse(raw+decoder.decode());
 }catch{return fail('请求格式错误。',400)}
 if(!body||typeof body!=='object'||Array.isArray(body))return fail('请求格式错误。',400);
 const mode=body.mode??'ask',voice=!dialogue&&(env.SIRI_VOICE_ASSISTANT==='true'||mode==='voice'||mode==='media');
 if(dialogue&&(!['status','ask','media'].includes(body.mode)))return fail('不支持该操作。',400);
 if(mode!=='media'&&size>12000)return fail('请求过长。',413);
 let name,args,media;
 if(body.depth!==undefined&&(!['auto','quick','deep'].includes(body.depth)||!(mode==='voice'||mode==='cross_check'&&voice)))return fail('请求参数无效。',400);
 if(mode==='status'&&Object.keys(body).every(k=>k==='mode')){
  name='models_status';args={include_disabled:false};
 }else if(mode==='ask'||mode==='cross_check'||mode==='voice'||mode==='media'){
  if(typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>2000)return fail('请输入 1 到 2000 字的非敏感问题。',400);
  const prompt=body.prompt.trim()+(dialogue?'':'\n请用简短、适合语音朗读的中文回答。');
  if(mode==='media'){
   if(body.consent!==true||!Object.keys(body).every(k=>['mode','model','prompt','media','consent'].includes(k)))return fail('请确认只发送非敏感媒体给指定提供商。',400);
   media=parseSiriMedia(body.media);
   if(!media)return fail('媒体文件格式或大小不符合要求（单个 512 KiB 以内，图片最长边 2048 像素）。',400);
   const paidOnly=env.SOLAR_PAID_ONLY==='true';
   const model=body.model??(media.image?'auto':'gemini');
   if(dialogue&&(typeof model!=='string'||!/^[a-z0-9_]{1,64}$/.test(model)))return fail('模型编号无效。',400);
   if(!dialogue&&!(media.image&&model==='auto')&&!allowedMediaRoute(model,media,paidOnly))return fail('该模型不支持此媒体类型。',400);
   name='ask_model';args={model,prompt};
  }else if(mode==='ask'){
   if(!Object.keys(body).every(k=>['mode','model','prompt'].includes(k)))return fail('请求参数无效。',400);
   const model=body.model??(env.SOLAR_SF_PRIORITY==="paid"?"auto":"gemini");if(typeof model!=='string'||!/^[a-z0-9_]{1,64}$/.test(model))return fail('模型编号无效。',400);
   name='ask_model';args={model,prompt};
  }else{
   if(!Object.keys(body).every(k=>['mode','prompt','targets','depth'].includes(k)))return fail('请求参数无效。',400);
   if(mode==='voice'&&body.targets!==undefined)return fail('请求参数无效。',400);
   const targets=voice&&body.targets===undefined?undefined:siriCrossCheckTargets(env,body.targets);
   if(targets===null)return fail('请指定两家不同提供商的 stable 模型编号；未调用模型。',400);
   name='cross_check';args={prompt,max_models:2,...(targets?{targets}:{})};
  }
 }else return fail('不支持该操作。',400);
 try{
  const state={env:await load(env)};
  if(!dialogue)state.env={...state.env,[INTERNAL_SIRI_REQUEST]:true};
  const dialoguePreference=dialogue?await readDialoguePreference(state.env):null;
  if(dialoguePreference?.mode==="fixed"&&mode!=="status"){
   // Authority derives only from the saved owner setting. Client route IDs
   // cannot override a fixed selection; attachments are checked before dispatch.
   args={...args,model:"auto"};
   state.env={...state.env,[INTERNAL_DIALOGUE_PREFERENCE]:dialoguePreference};
  }else if(dialogue&&media&&!(media.image&&args.model==='auto')&&!allowedMediaRoute(args.model,media,state.env.SOLAR_PAID_ONLY==="true"))return fail('该模型不支持此媒体类型。',400);
  if(mode==="ask"&&Object.hasOwn(paidSF,args.model)&&!preferSF(state.env))return fail("未开启硅基流动付费优先。",403);
  // Never forward external auth/cookies/identity headers. Reuse all current
  // persistent budgets, route preferences, cooldowns and monitoring.
  const internal=internalRequest(name,args);
  // Within the voice-only feature, query the existing guarded status first,
  // then choose distinct ready providers; no retry, paid standby only if explicitly enabled and no free candidate.
  if(voice&&(mode==='voice'||mode==='cross_check')){
   const outcomes=[];
   const call=async(name,arguments_,timeout,authorizedPaid=false)=>{
    const boundedFetch=(input,init={})=>fetcher(input,{...init,signal:AbortSignal.any([init.signal??AbortSignal.timeout(timeout),AbortSignal.timeout(timeout)])});
    // One wall-clock deadline per guarded tool, shared across every outbound step.
    const deadline=AbortSignal.timeout(timeout);
    const fetchWithin=(input,init={})=>boundedFetch(input,{...init,signal:AbortSignal.any([deadline,...(init.signal?[init.signal]:[])])});
    const request=internalRequest(name,arguments_);
    const res=await monitoredMcp(request,authorizedPaid?{...state.env,[INTERNAL_PAID_DISPATCH]:true}:state.env,fetchWithin,undefined,client,defer,fetcher);
    if(name==="ask_model")outcomes.push(isDefinitivePaidRejection(res));
    const data=await res.json();
    if(!res.ok||data.error||data.result?.isError)return null;
    try{return JSON.parse(data.result.content[0].text)}catch{return null}
   };
   state.env={...state.env,SIRI_UI_PREFERENCE:await readSiriPreference(state.env)};
   const statuses=await call('models_status',{include_disabled:false},2500);
   const plan=siriVoicePlan(body.prompt,{depth:body.depth??'auto',crossCheck:mode==='cross_check'&&!!args.targets});
   const selected=statuses?siriVoiceCandidates(statuses,args.targets,args.prompt,state.env,plan):[];
   if(statuses&&state.env.SOLAR_PAID_ONLY==="true"&&!args.targets&&plan.count===1&&state.env.SIRI_UI_PREFERENCE?.mode!=="custom"){
    state.env={...state.env,[INTERNAL_VOICE_AUTO]:true};
    const reply=await call('ask_model',{model:'auto',prompt:args.prompt},7000,true);
    const text=typeof reply?.answer==="string"?reply.answer.trim().slice(0,1800):"";
    return replyJson({ok:!!text,reply:text||siriVoiceUnavailable});
   }
   const primary=selected.at(-1);
   const approvedStandby=Object.hasOwn(paidSF,primary)&&(preferSF(state.env)||selected.length===1&&!args.targets)?primary:null;
   const automaticPaid=state.env.SOLAR_PAID_ONLY==="true"&&!args.targets&&state.env.SIRI_UI_PREFERENCE?.mode!=="custom";
   const result=await siriVoiceReply(args.prompt,selected,async(model,prompt,timeout)=>(await call('ask_model',{model,prompt,...(automaticPaid?{provider:statuses[model]?.provider_id}:{})},timeout,(model===approvedStandby||preferSF(state.env)&&Object.hasOwn(paidSF,model))))?.answer,{statuses,env:state.env});
   // Automatic multi-expert Siri stays on the primary suppliers while any
   // produce an answer. Only a fully definitive refusal set permits backup.
   if(automaticPaid&&!result.answered&&selected.length&&selected.every(id=>statuses[id]?.provider_id!=="aihubmix")&&outcomes.length===selected.length&&outcomes.every(Boolean)){
    state.env={...state.env,[INTERNAL_BACKUP_ONLY]:true};
    const fallback=await call('ask_model',{model:'auto',prompt:args.prompt},7000,true);
    const text=typeof fallback?.answer==="string"?fallback.answer.trim().slice(0,1800):"";
    if(text)return replyJson({ok:true,reply:text});
   }
   return replyJson({ok:result.answered,reply:result.reply});
  }
  const mediaEnv=media?{...state.env,[INTERNAL_SIRI_MEDIA]:media}:state.env;
  const response=await monitoredMcp(internal,mediaEnv,fetcher,undefined,dialogue&&mode==='status'?'other':client,defer);
  const data=await response.json();
  const genericFailure='请求未完成。请检查模型是否启用、额度和限流状态。';
  if(data.error||!response.ok)return voice?replyJson({ok:false,reply:siriVoiceUnavailable}):fail(genericFailure,503);
  const raw=data.result?.content?.[0]?.text;
  if(data.result?.isError){
   if(dialogue&&dialoguePreference?.mode==='fixed'&&raw==='APP 指定模型暂不可用或不支持文件类型；未发起请求。')return fail(raw,503);
   if(voice)return replyJson({ok:false,reply:siriVoiceUnavailable});
   if(mode==='ask'){
    const diagnostic=siriGoogleDiagnostic(raw);
    return fail(diagnostic?'调用失败（'+diagnostic+'），未重试或切换模型。':genericFailure,503);
   }
   if(mode!=='cross_check')return fail(genericFailure,503);
  }
  let value;
  try{value=JSON.parse(raw)}catch{return fail(genericFailure,503)}
  if(mode==='status'){
   const all=Object.values(value).filter(v=>v&&typeof v==='object'&&typeof v.state==='string');
   return replyJson({ok:true,reply:'当前 '+all.length+' 条已启用路线，其中 '+all.filter(v=>v.ready===true).length+' 条就绪；上游实际剩余额度以提供商为准。',...(!dialogue?{cross_check_targets:siriCrossCheckTargets(env)??null,voice_assistant:voice,adaptive_voice:true}:{dialogue:dialogueSummary(dialoguePreference,value,state.env),app_update:await readAppUpdate(state.env)}),media:{max_bytes:512*1024,models:Object.keys(value).filter(id=>value[id]?.ready&&Array.isArray(value[id]?.siriMediaTypes)&&value[id].siriMediaTypes.length),auto_image:true}});
  }
  if(mode==='cross_check'){
   const rows=value.results;
   if(!Array.isArray(rows))return fail('无法读取多模型结果。',502);
   const reply=rows.map(r=>{
    if(r.status==='ok'&&typeof r.answer==='string')return r.model+'：'+r.answer.slice(0,1800);
    const diagnostic=siriGoogleDiagnostic(r.error);
    return r.model+'：调用失败'+(diagnostic?'（'+diagnostic+'）':'')+'，未重试。';
   }).join('\n\n');
   if(data.result?.isError)return fail(reply||genericFailure,503);
   return replyJson({ok:true,reply,partial:rows.some(r=>r.status!=='ok')});
  }
  if(typeof value.answer!=='string'||!value.answer.trim())return fail('模型没有返回有效文本。',502);
  return replyJson({ok:true,reply:(value.truncated?"输出达到上限，以下正文不完整。\n":"")+value.answer.slice(0,3600),model:value.model,...(value.truncated?{truncated:true}:{}),...((media||dialogue)&&typeof value.provider==="string"?{provider:value.provider}:{})});
 }catch{return voice?replyJson({ok:false,reply:siriVoiceUnavailable}):fail(dialogue?'Solar 对话暂时不可用；未重试。':'Jarvis 暂时不可用；未重试。',503)}
}
