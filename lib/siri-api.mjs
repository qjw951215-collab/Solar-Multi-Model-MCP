import {validAccessToken,siriCrossCheckTargets,validPrompt} from "./config-schema.mjs";
import {maxTextBody,maxSiriBody,maxPromptChars,mediaLimits,readBoundedJson,MAX_CROSS_CHECK_MODELS} from "./request-limits.mjs";
import {INTERNAL_PAID_DISPATCH,INTERNAL_VOICE_AUTO,INTERNAL_XT_VOICE,INTERNAL_BACKUP_ONLY,isDefinitivePaidRejection} from "./gemini-mcp.mjs";
import {readAppUpdate} from "./app-release.mjs";
import {INTERNAL_DIALOGUE_PREFERENCE,readDialoguePreference,dialogueSummary} from "./dialogue-preferences.mjs";
import {readSiriSettings,siriPreferenceFor} from "./siri-preferences.mjs";
import {preferSF} from "./selection.mjs";
import {paidSF} from "./siliconflow.mjs";
import {INTERNAL_SIRI_REQUEST,INTERNAL_SIRI_MEDIA,parseSiriMedia,allowedMediaRoute,MEDIA_MIME_TYPES} from "./siri-media.mjs";
import {siriVoiceCandidates,siriVoiceReply,siriVoiceUnavailable,siriVoicePlan,xtSiriVoicePlan} from "./siri-voice.mjs";
import {siriGoogleDiagnostic} from "./google-diagnostics.mjs";
import {monitoredMcp} from "./mcp-monitor.mjs";
import {dialogueConfigured,dialogueCredentialKind} from "./dialogue-connection-codes.mjs";
export {dialogueConfigured,dialogueAuthorized} from "./dialogue-connection-codes.mjs";
// Siri has a separate, revocable capability: invoke only the three existing
// guarded tools. It cannot log in, authorize OAuth, read keys or change settings.
const siriJson=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
const enc=new TextEncoder();
async function same(a,b){const A=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(a??"")))),B=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(b??""))));return A.reduce((d,x,i)=>d|(x^B[i]),0)===0}
export async function siriAuthorized(req,env){
 return validAccessToken(env)&&typeof env.SIRI_ACCESS_TOKEN==="string"&&/^[a-f0-9]{64}$/i.test(env.SIRI_ACCESS_TOKEN)&&!await same(env.SIRI_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN)&&await same(req.headers.get("Authorization"),"Bearer "+env.SIRI_ACCESS_TOKEN);
}
const sameOrigin=req=>!req.headers.get("Origin")||req.headers.get("Origin")===new URL(req.url).origin;
export async function siriApi(req,env,{fetcher=fetch,load=async e=>e,owner="solar-owner",defer,dialogue=false}={}){
 const started=performance.now();
 let admitted,loaded,dispatched,completed;
 const client=dialogue?"dialogue":"solar";
 const requestedProtocol=req.headers.get("X-Solar-Dialogue-Protocol"),protocol=dialogue&&requestedProtocol==="2"?2:1;
 const capabilities=()=>{
  const limits=mediaLimits(env);
  return {protocol_version:2,active_protocol:protocol,max_text_chars:maxPromptChars(env),max_text_bytes:maxTextBody(env),max_request_bytes:maxSiriBody(env),max_media_bytes:limits.maxBytes,max_image_dimension:limits.maxDimension,max_image_pixels:limits.maxPixels,media_mime_types:[...MEDIA_MIME_TYPES],...(protocol===1?{legacy_reply_max_chars:3600}:{})};
 };
 const replyJson=(data,status=200)=>{
  const result=siriJson(dialogue?{...data,client:"Solar Dialogue"}:data,status);
  if(dialogue){
   const end=performance.now(),duration=(a,b)=>Math.max(0,b-a).toFixed(1);
   const stages=[admitted&&`admission;dur=${duration(started,admitted)}`,loaded&&admitted&&`settings;dur=${duration(admitted,loaded)}`,completed&&dispatched&&`dispatch;dur=${duration(dispatched,completed)}`,`total;dur=${duration(started,end)}`].filter(Boolean);
   result.headers.set("Server-Timing",stages.join(", "));
  }
  return result;
 };
 const internalRequest=(name,args)=>new Request(new URL("/mcp",req.url),{method:"POST",signal:req.signal,headers:{"Content-Type":"application/json","x-solar-verified-owner":owner},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})});
 const fail=(reply,status)=>replyJson({ok:false,reply},status);
 if(dialogue?!await dialogueConfigured(env):!validAccessToken(env)||typeof env.SIRI_ACCESS_TOKEN!=='string'||!/^[a-f0-9]{64}$/i.test(env.SIRI_ACCESS_TOKEN)||await same(env.SIRI_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN))return fail(dialogue?'Solar 对话尚未启用。':'Jarvis 尚未启用。',503);
 if(req.method!=='POST')return fail('请使用 POST。',405);
 if(!sameOrigin(req))return fail('请求来源不允许。',403);
 const auth=req.headers.get('Authorization')||'';
 const appCredential=dialogue?await dialogueCredentialKind(req,env):null;
 if(dialogue?!appCredential:(auth.length!==71||!auth.startsWith('Bearer ')||!await same(auth.slice(7),env.SIRI_ACCESS_TOKEN)))return fail(dialogue?'Solar 对话访问口令无效。':'Jarvis 访问口令无效。',401);
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))return fail('需要 JSON 请求。',415);
 if(dialogue&&requestedProtocol!==null&&requestedProtocol!=="2")return fail("当前 APP 协议版本不受支持，请更新 APP。未调用模型。",400);
 let body,size;
 try{({body,size}=await readBoundedJson(req,maxSiriBody(env),{withSize:true}))}
 catch(e){return e.code==="BODY_TOO_LARGE"?fail('请求超过服务器内存安全传输上限（'+maxSiriBody(env)+' 字节）；未调用模型。',413):fail('请求格式错误。',400)}
 if(!body||typeof body!=='object'||Array.isArray(body))return fail('请求格式错误。',400);
 const mode=body.mode??'ask',voice=!dialogue&&(env.SIRI_VOICE_ASSISTANT==='true'||mode==='voice'||mode==='media');
 if(dialogue&&(!['status','ask','media'].includes(body.mode)))return fail('不支持该操作。',400);
 // Pairing codes give only the console-selected route. The legacy independent
 // App credential retains its old explicit-model contract for compatibility.
 if(appCredential==="issued"&&body.model!==undefined&&body.model!=="auto")return fail("此连接码使用控制台选择的模型，请使用自动路由。",400);
 // The shared aggregate request guard already ran; pure text uses the
 // owner-configured text limit rather than the old 12 KB voice envelope.
 if(mode!=='media'&&size>maxTextBody(env))return fail('文本请求超过安全传输上限；未调用模型。',413);
 let name,args,media;
 if(body.depth!==undefined&&(!['auto','quick','deep'].includes(body.depth)||!(mode==='voice'||mode==='cross_check'&&voice)))return fail('请求参数无效。',400);
 const xtVoice=dialogue&&protocol===2&&req.headers.get("X-XT-Client-Hint")==="voice";
 const xtDialogueCapabilities=dialogue&&protocol===2&&req.headers.get("X-XT-Client-Hint")==="dialogue";
 admitted=performance.now();
 if(mode==='status'&&Object.keys(body).every(k=>k==='mode')){
  // Fully authenticated but only static transport capabilities: no live health,
  // provider settings, app update or model query. Older servers ignore the hint
  // and return their original status response. Full status remains unchanged.
  if(xtVoice)return replyJson({ok:true,reply:"连接能力已确认。",capabilities:capabilities(),voice_capabilities:true});
  // Explicit ordinary XT preflight, distinct from the Siri inference hint.
  // This acknowledges only an authenticated transport, not provider readiness.
  // Every real ask/media request still traverses all current settings, route,
  // consent, health and budget checks below; no setting or key is cached.
  if(xtDialogueCapabilities)return replyJson({ok:true,reply:"连接能力已确认。",capabilities:capabilities(),dialogue_capabilities:true});
  name='models_status';args={include_disabled:false};
 }else if(mode==='ask'||mode==='cross_check'||mode==='voice'||mode==='media'){
  if(!validPrompt(body.prompt,env))return fail('请输入非空、未超过 '+maxPromptChars(env)+' 字符安全传输上限的非敏感问题。',400);
  const quick=!dialogue&&(mode==="voice"&&siriVoicePlan(body.prompt,{depth:body.depth??"auto"}).count===1);
  const prompt=body.prompt+(quick?'\n如适合快速口语问答，请简短自然回答。':'');
  if(mode==='media'){
   if(body.consent!==true||!Object.keys(body).every(k=>['mode','model','prompt','media','consent'].includes(k)))return fail('请确认只发送非敏感媒体给指定提供商。',400);
   media=parseSiriMedia(body.media,env);
   if(!media){const limits=mediaLimits(env);return fail('媒体文件格式或大小超出安全传输限制（单个 '+limits.maxBytes+' 字节，图片最长边 '+limits.maxDimension+' 像素、最多 '+limits.maxPixels+' 像素）。未调用模型。',400)}
   const paidOnly=env.SOLAR_PAID_ONLY==='true';
   const model=body.model??(media.image?'auto':'gemini');
   if(dialogue&&(typeof model!=='string'||!/^[a-z0-9_]{1,64}$/.test(model)))return fail('模型编号无效。',400);
   if(!dialogue&&model!=='auto'&&!allowedMediaRoute(model,media,paidOnly))return fail('该模型不支持此媒体类型。',400);
   name='ask_model';args={model,prompt};
  }else if(mode==='ask'){
   if(!Object.keys(body).every(k=>['mode','model','prompt'].includes(k)))return fail('请求参数无效。',400);
   const model=body.model??(appCredential==="issued"||env.SOLAR_SF_PRIORITY==="paid"?"auto":"gemini");if(typeof model!=='string'||!/^[a-z0-9_]{1,64}$/.test(model))return fail('模型编号无效。',400);
   name='ask_model';args={model,prompt};
  }else{
   if(!Object.keys(body).every(k=>['mode','prompt','targets','depth'].includes(k)))return fail('请求参数无效。',400);
   if(mode==='voice'&&body.targets!==undefined)return fail('请求参数无效。',400);
   const targets=voice&&body.targets===undefined?undefined:siriCrossCheckTargets(env,body.targets);
   if(targets===null)return fail('请指定 2 至 '+MAX_CROSS_CHECK_MODELS+' 个不同模型编号；未调用模型。',400);
   name='cross_check';args={prompt,max_models:targets?.length??2,...(targets?{targets}:{})};
  }
 }else return fail('不支持该操作。',400);
 try{
  const state={env:await load(env)};
  if(!dialogue)state.env={...state.env,[INTERNAL_SIRI_REQUEST]:true};
  const dialoguePreference=dialogue?await readDialoguePreference(state.env):null;
  const nativePlan=xtVoice&&mode==="ask"?xtSiriVoicePlan(body.prompt):null;
  const splitSettings=nativePlan||voice&&(mode==='voice'||mode==='cross_check')?await readSiriSettings(state.env):null;
  // Native XT Siri preserves the previous APP route until the owner saves
  // the corresponding independent voice section. Ordinary App asks still
  // use the APP preference. Never elevate a status/capability request.
  const nativeVoice=!!nativePlan&&splitSettings.native[nativePlan.count===1?"quick":"complex"]===true;
  if(dialoguePreference?.mode==="fixed"&&mode!=="status"&&!nativeVoice){
   // Authority derives only from the saved owner setting. Client route IDs
   // cannot override a fixed selection; attachments are checked before dispatch.
   args={...args,model:"auto"};
   state.env={...state.env,[INTERNAL_DIALOGUE_PREFERENCE]:dialoguePreference};
  }else if(dialogue&&media&&args.model!=='auto'&&!allowedMediaRoute(args.model,media,state.env.SOLAR_PAID_ONLY==="true"))return fail('该模型不支持此媒体类型。',400);
  // Do not elevate the hint: it is considered only for authenticated auto text
  // asks with no owner fixed route. Never send it through an external MCP call.
  if(xtVoice&&mode==="ask"&&args.model==="auto"&&dialoguePreference?.mode==="auto"&&!nativeVoice)
   state.env={...state.env,[INTERNAL_XT_VOICE]:true};
  loaded=performance.now();
  if(mode==="ask"&&!nativeVoice&&Object.hasOwn(paidSF,args.model)&&!preferSF(state.env))return fail("未开启硅基流动付费优先。",403);
  // Never forward external auth/cookies/identity headers. Reuse all current
  // persistent budgets, route preferences, cooldowns and monitoring.
  const internal=internalRequest(name,args);
  // Within the voice-only feature, query the existing guarded status first,
  // then choose distinct ready providers; no retry, paid standby only if explicitly enabled and no free candidate.
  if(nativeVoice||voice&&(mode==='voice'||mode==='cross_check')){
   const voiceMeta=nativeVoice?{capabilities:capabilities(),voice_capabilities:true}:{};
   const voiceReply=(result,meta={})=>replyJson({...result,...voiceMeta,...(nativeVoice?meta:{})});
   const plan=nativePlan??siriVoicePlan(body.prompt,{depth:body.depth??'auto',crossCheck:mode==='cross_check'&&!!args.targets});
   if(args.targets)plan.count=args.targets.length;
   const preference=siriPreferenceFor(splitSettings,plan);
   // Migrate old shared preference without changing legacy automatic behavior,
   // but an explicitly saved complex section honors its entire selected set.
   if(!args.targets&&plan.count>1&&preference.mode==="custom"&&(splitSettings.native.complex||body.depth==="deep"))
    plan.count=Math.max(2,1+preference.reviewers.length);
   state.env={...state.env,SIRI_UI_PREFERENCE:splitSettings.native.complex||splitSettings.native.quick?splitSettings:preference};
   // Voice section selection controls this request; fixed APP route does not.
   // Retain the ordinary long-answer path for native XT (no legacy truncation).
   const outcomes=[];
   const call=async(name,arguments_,authorizedPaid=false)=>{
    const request=internalRequest(name,arguments_);
    const res=await monitoredMcp(request,authorizedPaid?{...state.env,[INTERNAL_PAID_DISPATCH]:true}:state.env,fetcher,undefined,client,defer,fetcher);
    if(name==="ask_model")outcomes.push(isDefinitivePaidRejection(res));
    const data=await res.json();
    if(!res.ok||data.error||data.result?.isError)return null;
    try{return JSON.parse(data.result.content[0].text)}catch{return null}
   };
   dispatched=performance.now();
   const statuses=await call('models_status',{include_disabled:false});
   const selected=statuses?siriVoiceCandidates(statuses,args.targets,args.prompt,state.env,plan):[];
   if(args.targets&&selected.length!==args.targets.length)return fail("指定模型含未启用、重复型号或不可用的路线；未调用模型。",400);
   if(statuses&&state.env.SOLAR_PAID_ONLY==="true"&&!args.targets&&plan.count===1&&preference.mode!=="custom"){
    state.env={...state.env,[INTERNAL_VOICE_AUTO]:true};
    const reply=await call('ask_model',{model:'auto',prompt:args.prompt},true);
    const text=typeof reply?.answer==="string"?(reply.truncated?"输出不完整，以下为部分正文。\n":"")+reply.answer:"";
    completed=performance.now();
    return voiceReply({ok:!!text,reply:text||siriVoiceUnavailable,...(reply?.truncated?{truncated:true}:{})},
      {model:reply?.model,provider:reply?.provider});
   }
   const primary=selected.at(-1);
   const approvedStandby=Object.hasOwn(paidSF,primary)&&(preferSF(state.env)||selected.length===1&&!args.targets)?primary:null;
   const automaticPaid=state.env.SOLAR_PAID_ONLY==="true"&&!args.targets&&preference.mode!=="custom";
   const result=await siriVoiceReply(args.prompt,selected,async(model,prompt)=>(await call('ask_model',{model,prompt,...(automaticPaid?{provider:statuses[model]?.provider_id}:{})},(model===approvedStandby||preferSF(state.env)&&Object.hasOwn(paidSF,model)))),{statuses,env:state.env});
   // Automatic multi-expert Siri stays on the primary suppliers while any
   // produce an answer. Only a fully definitive refusal set permits backup.
   if(automaticPaid&&!result.answered&&selected.length&&selected.every(id=>statuses[id]?.provider_id!=="aihubmix")&&outcomes.length===selected.length&&outcomes.every(Boolean)){
    state.env={...state.env,[INTERNAL_BACKUP_ONLY]:true};
    const fallback=await call('ask_model',{model:'auto',prompt:args.prompt},true);
    const text=typeof fallback?.answer==="string"?(fallback.truncated?"输出不完整，以下为部分正文。\n":"")+fallback.answer:"";
    if(text){completed=performance.now();return voiceReply({ok:true,reply:text,...(fallback?.truncated?{truncated:true}:{})},
      {model:fallback?.model,provider:fallback?.provider});}
   }
   completed=performance.now();
   return voiceReply({ok:result.answered,reply:result.reply,...(result.truncated?{truncated:true}:{})},
    {model:result.model,provider:result.provider});
  }
  const mediaEnv=media?{...state.env,[INTERNAL_SIRI_MEDIA]:media}:state.env;
  dispatched=performance.now();
  const response=await monitoredMcp(internal,mediaEnv,fetcher,undefined,dialogue&&mode==='status'?'other':client,defer);
  const data=await response.json();
  completed=performance.now();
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
   return replyJson({ok:true,reply:'当前 '+all.length+' 条已启用路线，其中 '+all.filter(v=>v.ready===true).length+' 条就绪；上游实际剩余额度以提供商为准。',...(!dialogue?{cross_check_targets:siriCrossCheckTargets(env)??null,voice_assistant:voice,adaptive_voice:true}:{dialogue:dialogueSummary(dialoguePreference,value,state.env),app_update:await readAppUpdate(state.env),capabilities:capabilities()}),media:{max_bytes:mediaLimits(state.env).maxBytes,max_dimension:mediaLimits(state.env).maxDimension,max_pixels:mediaLimits(state.env).maxPixels,models:Object.keys(value).filter(id=>value[id]?.ready&&Array.isArray(value[id]?.siriMediaTypes)&&value[id].siriMediaTypes.length),documented_image_models:Object.keys(value).filter(id=>value[id]?.ready&&value[id]?.documentedMediaTypes?.includes("image")),auto_image:true,auto_media:true}});
  }
  if(mode==='cross_check'){
   const rows=value.results;
   if(!Array.isArray(rows))return fail('无法读取多模型结果。',502);
   const reply=rows.map(r=>{
    if((r.status==='ok'||r.status==='partial')&&typeof r.answer==='string')return r.model+'：'+(r.status==='partial'?'（以下正文不完整）\n':'')+r.answer;
    const diagnostic=siriGoogleDiagnostic(r.error);
    return r.model+'：调用失败'+(diagnostic?'（'+diagnostic+'）':'')+'，未重试。';
   }).join('\n\n');
   if(data.result?.isError)return fail(reply||genericFailure,503);
   return replyJson({ok:true,reply,partial:rows.some(r=>r.status!=='ok')});
  }
  if(typeof value.answer!=='string'||!value.answer.trim())return fail('模型没有返回有效文本。',502);
  let answer=(value.truncated?"输出达到上限，以下正文不完整。\n":"")+value.answer;
  const legacyTruncated=dialogue&&protocol===1&&answer.length>3600;
  if(legacyTruncated){
   // Old native app rejects a larger response after upstream inference. Do
   // not silently pretend it is complete. Siri and protocol-2 clients never
   // inherit this compatibility boundary.
   const warning="【旧版 APP 传输上限：以下为部分正文。请更新 APP 以支持完整长回答。】\n";
   let partial=answer.slice(0,3600-warning.length);
   if(/[\uD800-\uDBFF]$/.test(partial))partial=partial.slice(0,-1);
   answer=warning+partial;
  }
  return replyJson({ok:true,reply:answer,model:value.model,...(xtVoice&&mode==="ask"?{capabilities:capabilities(),voice_capabilities:true}:{}),...(value.usage&&typeof value.usage==="object"?{usage:{inputTokens:Number.isSafeInteger(value.usage.inputTokens)?value.usage.inputTokens:null,outputTokens:Number.isSafeInteger(value.usage.outputTokens)?value.usage.outputTokens:null}}:{}),...(value.truncated||legacyTruncated?{truncated:true}:{}),...(legacyTruncated?{transport_truncated:true}:{}),...((media||dialogue)&&typeof value.provider==="string"?{provider:value.provider}:{})});
 }catch{return voice?replyJson({ok:false,reply:siriVoiceUnavailable}):fail(dialogue?'Solar 对话暂时不可用；未重试。':'Jarvis 暂时不可用；未重试。',503)}
}
