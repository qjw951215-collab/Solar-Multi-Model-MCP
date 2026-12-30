import {sonnetVisionVerified} from '../lib/siri-media.mjs';
import {imageFixture,visionQuestion,matchesVisionAnswer} from './vision-fixture.mjs';
import {isClaude} from '../lib/claude.mjs';
import {hubPaid,hubModels,hubConfigured,validHubKey,hubChat} from '../lib/aihubmix.mjs';
import {tackleActive,tackleModels,tackleConfigured,validTackleKey,tackleChat} from '../lib/tacklekey.mjs';
import {migratedProvider,migratedActive,aggregatorId,MANAGED_PROVIDER_PROBE_EVIDENCE,MANAGED_PROVIDER_PROBE_REVISION,actualProviderVerification} from '../lib/verified-providers.mjs';
const aggregation={aihubmix:{models:hubModels,configured:hubConfigured,validKey:validHubKey,chat:hubChat,key:'AIHUBMIX_API_KEY',verified:'AIHUBMIX_VERIFIED_IDS'},tacklekey:{models:tackleModels,configured:tackleConfigured,validKey:validTackleKey,chat:tackleChat,key:'TACKLEKEY_API_KEY',verified:'TACKLEKEY_VERIFIED_IDS'}};
import {recordRouteOutcome,providerHealthKey,routeHealthFor} from '../lib/route-health.mjs';
import {monitoredProviderProbe} from '../lib/mcp-monitor.mjs';
import {aggregatorOutputTokens,nativeOutput} from '../lib/output-policy.mjs';
import {isDuplicate} from "../lib/selection.mjs";
/**
 * Independent Worker only. Provider credentials in D1 are encrypted using AES-GCM;
 * neither browser reads nor MCP responses expose credentials. Worker secrets remain
 * the fallback for providers without overrides. Never allow arbitrary env assignment.
 */
import {freeSF,paidSF,schema,sfWait} from '../lib/siliconflow.mjs';
import { validSiliconFlowKey, modelsStatus, extraFreeModels, validAMDKey, validNVIDIAKey } from '../lib/config-schema.mjs';
const enc=new TextEncoder(), dec=new TextDecoder();
const defs={
 tacklekey:{label:'TackleKey',key:'TACKLEKEY_API_KEY',flags:['TACKLEKEY_CONFIRMED'],models:Object.keys(tackleModels),rule:'确认使用已预付人民币额度、default 分组与仅限指定付费型号的专用密钥，不开通自动充值；仅在外部 API 同型号测试成功后迁移原线路。',url:'https://tacklekey.com/keys'},
 aihubmix:{label:'AIHubMix 推理时代',key:'AIHUBMIX_API_KEY',flags:['AIHUBMIX_CONFIRMED'],models:Object.keys(hubModels),rule:'确认已手动充值、关闭自动充值、专用密钥仅允许这些同型号。可使用已充值余额按量付费；仅在真实同型号测试成功后替换原接口。',url:'https://console.aihubmix.com/token?lang=zh-CN'},
 gemini:{label:'Google AI Studio',key:'GEMINI_API_KEY',flags:['GEMINI_FREE_TIER_CONFIRMED'],models:['gemini','gemma_26','gemini_helium','gemini_hydrogen'],rule:'确认密钥来自 Google AI Studio 免费项目，未启用计费。',url:'https://aistudio.google.com/api-keys'},
 nim:{label:'NVIDIA NIM 官方直连',key:'NVIDIA_API_KEY',flags:['NVIDIA_DIRECT_FREE_CONFIRMED'],models:['nim_bolt','nim_ultra','nim_lightning','nim_super_vl','nim_minimax_m31','nim_step5','nim_inkling_small','nim_inkling_mini','nim_nano_omni'],rule:'确认已加入免费的 NVIDIA Developer Program，使用官方 API Catalog 免费原型端点。仅本人非生产开发、学习和评估，不共享，不提交个人或机密信息；服务可能限流或下架，不启用付费。',url:'https://build.nvidia.com/nvidia/nemotron-3.5-bolt-e4b'},
 ark:{label:'火山方舟 / 豆包',key:'ARK_API_KEY',flags:['ARK_FREE_ONLY_CONFIRMED','ARK_LIMIT_400000_CONFIRMED'],models:['doubao'],rule:'确认 Coze-2.2-Turbo 已设累计 400,000 Token 硬上限且仍在一次性免费推理额度内（非每日重置）；不充值，不开启联网。',url:'https://console.volcengine.com/ark'},
 openrouter:{label:'OpenRouter',key:'OPENROUTER_API_KEY',flags:['OPENROUTER_EXPANDED_FREE_CONFIRMED','NVIDIA_TRIAL_TERMS_CONFIRMED'],models:['nemotron_ultra','nemotron_lightning','nemotron_super_vl','glm_53','intellect_4','particle_1','flint_11','liquid_lfm3','nemotron_nano_omni'],rule:'确认该密钥消费上限为 0 USD，不允许付费回退。调用时仍会实时核查零费用端点。',url:'https://openrouter.ai/settings/keys'},
 orcarouter:{label:'OrcaRouter',key:'ORCAROUTER_API_KEY',flags:['ORCAROUTER_FREE_TIER_CONFIRMED'],models:['orca_deepseek'],rule:'仅使用本人账号零美元余额、无充值或付款方式，白名单仅限 DeepSeek 1214 -free 端点的专用密钥，不充值、不启用付费工具及内容记录。免费模型目录每次校验。',url:'https://www.orcarouter.ai/console/token'},
 amd:{label:'AMD Radeon Cloud',key:'AMD_API_KEY',flags:['AMD_FREE_TIER_CONFIRMED'],models:['deepseek','gemma_4','amd_glm_53_flash','amd_qwen4','amd_qwen_flash','amd_mimo','amd_hy','amd_muse'],rule:'确认 Token Factory 免费日额度及 API 使用条款。仅本人非生产学习、开发测试；不可共享、转售或公开网关，禁止提交个人、机密等敏感信息。AMD 可短期记录请求与回答。',url:'https://developer.amd.com.cn/radeon/tokenfactory'},
 siliconflow:{label:'硅基流动 SiliconFlow',key:'SILICONFLOW_API_KEY',flags:['SILICONFLOW_FREE_CONFIRMED','SILICONFLOW_PAID_CONFIRMED'],models:[...Object.keys(freeSF),...Object.keys(paidSF)],rule:'请确认 Qwen3 8B、混元翻译 7B、GLM Z1 9B 输入和输出均为零价。价格变化时请停用。',url:'https://cloud.siliconflow.cn/me/account/ak'},
 groq:{label:'Groq',key:'GROQ_API_KEY',flags:['GROQ_FREE_TIER_CONFIRMED'],models:['qwen_38','gpt_oss_120b','gpt_oss_20b'],rule:'确认 Groq 账户仍为 Free 计划，无付费升级。',url:'https://console.groq.com/keys'},
 zai:{label:'智谱 Z.ai（备用）',key:'ZAI_API_KEY',flags:['ZAI_FREE_TIER_CONFIRMED'],models:[],rule:'原智谱接口持续限流，当前没有模型使用此密钥。保留原配置，GLM 4.7 Flash 已改用 Cloudflare 免费层。',url:'https://z.ai/manage-apikey/apikey-list'},
 cloudflare:{label:'Cloudflare Workers AI',key:'CLOUDFLARE_API_TOKEN',account:'CLOUDFLARE_ACCOUNT_ID',flags:['CLOUDFLARE_FREE_TIER_CONFIRMED'],models:['cf_llama_33','cf_mistral_small','cf_qwen_coder','glm_47_flash','cf_llama4','cf_granite'],rule:'确认 Workers Free 计划及 AI 读取/编辑专用令牌，不使用付费套餐。',url:'https://dash.cloudflare.com'}
};
export const providerDefinitions=Object.freeze(defs);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const validProvider=id=>typeof id==='string'&&own(defs,id);
const validKey=(v)=>typeof v==='string'&&/^[!-~]{12,512}$/.test(v);
const validAccount=v=>typeof v==='string'&&/^[a-f0-9]{32}$/i.test(v);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const aad=id=>enc.encode('solar-provider-settings-v1:'+id);
const hasEncryptionKey=env=>typeof env.MCP_SETTINGS_ENCRYPTION_KEY==='string'&&/^[0-9a-f]{64}$/i.test(env.MCP_SETTINGS_ENCRYPTION_KEY);
async function encryptionKey(env){
 if(!hasEncryptionKey(env))throw Error('storage_not_configured');
 return crypto.subtle.importKey('raw',Uint8Array.from(env.MCP_SETTINGS_ENCRYPTION_KEY.match(/../g),x=>parseInt(x,16)),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
async function seal(env,id,value){
 const key=await encryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id)},key,enc.encode(JSON.stringify(value)));
 return {iv:b64(iv),ciphertext:b64(ciphertext)};
}
function validateRecord(id,value){
 if(!validProvider(id)||!value||Object.getPrototypeOf(value)!==Object.prototype||typeof value.enabled!=='boolean')throw Error('invalid_record');
 if(value.key!==undefined&&(!validKey(value.key)||(id==='amd'&&!validAMDKey(value.key))||(id==='nim'&&!validNVIDIAKey(value.key))))throw Error('invalid_record');
 if(value.account!==undefined&&(!defs[id].account||!validAccount(value.account)))throw Error('invalid_record');
 if(value.confirmed!==undefined&&typeof value.confirmed!=='boolean')throw Error('invalid_record');
 if(value.paid!==undefined&&(id!=='siliconflow'||typeof value.paid!=='boolean'))throw Error('invalid_record');
 if(value.verified!==undefined&&(!aggregatorId(id)||!Array.isArray(value.verified)||value.verified.some(x=>!Object.hasOwn(aggregation[id].models,x))||new Set(value.verified).size!==value.verified.length))throw Error('invalid_record');
 if(value.visionVerified!==undefined&&(!aggregatorId(id)||typeof value.visionVerified!=='boolean'))throw Error('invalid_record');
 if(value.nvidia!==undefined&&(id!=='openrouter'||typeof value.nvidia!=='boolean'))throw Error('invalid_record');
 for(const k of Object.keys(value))if(!['enabled','key','account','confirmed','nvidia','paid','verified','visionVerified'].includes(k))throw Error('invalid_record');
 return value;
}
async function open(env,id,row){
 const key=await encryptionKey(env);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(row.iv),additionalData:aad(id)},key,unb64(row.ciphertext));
 return validateRecord(id,JSON.parse(dec.decode(plain)));
}
function disableAll(env){
 const copy={...env};delete copy[MANAGED_PROVIDER_PROBE_EVIDENCE];
 for(const d of Object.values(defs))for(const flag of d.flags)copy[flag]='false';
 return copy;
}
export async function loadProviderSettings(env){
 // Existing deployments are unaffected until the owner creates a dedicated encryption
 // secret. Once the setting is present, missing/corrupt storage fails closed.
 if(!env.MCP_SETTINGS_ENCRYPTION_KEY){
  if(!env.DB)return {env,settings:{},editable:false,error:null};
  try{
   const row=await env.DB.prepare('SELECT COUNT(*) AS n FROM solar_provider_settings').first();
   if(Number(row?.n)>0)return {env:disableAll(env),settings:{},editable:false,error:'storage_unavailable'};
   return {env,settings:{},editable:false,error:null};
  }catch(e){
   // Backward compatibility during the first deployment; other storage errors
   // are fail-closed rather than allowing a prior disabled provider.
   if(String(e?.message??e).includes('no such table: solar_provider_settings'))return {env,settings:{},editable:false,error:null};
   return {env:disableAll(env),settings:{},editable:false,error:'storage_unavailable'};
  }
 }
 if(!hasEncryptionKey(env)||!env.DB)return {env:disableAll(env),settings:{},editable:false,error:'storage_unavailable'};
 try{
  const rows=await env.DB.prepare('SELECT provider, iv, ciphertext, updated_at FROM solar_provider_settings').all();
  const settings={};const merged={...env};const evidence=Object.create(null);merged[MANAGED_PROVIDER_PROBE_EVIDENCE]=evidence;merged[MANAGED_PROVIDER_PROBE_REVISION]=(rows.results??[]).filter(r=>aggregatorId(r.provider)).map(r=>[r.provider,r.updated_at]).sort((a,b)=>a[0].localeCompare(b[0]));
  let valid=0,corrupt=0;
  for(const row of rows.results??[]){
   const id=row.provider;if(!validProvider(id))continue;
   const d=defs[id];let value;
   try{value=await open(env,id,row);valid++}
   catch{
    // An isolated corrupt ciphertext must not enable its historical Worker secret
    // or suppress otherwise valid providers. Do not display the underlying error.
    corrupt++;settings[id]={value:{enabled:false},updatedAt:row.updated_at,corrupt:true};
    for(const flag of d.flags)merged[flag]='false';
    delete merged[d.key];if(d.account)delete merged[d.account];
    continue;
   }
   settings[id]={value,updatedAt:row.updated_at};
   if(value.key!==undefined)merged[d.key]=value.key;
   if(d.account&&value.account!==undefined)merged[d.account]=value.account;
   // All model-specific flags are mapped explicitly, not supplied by the browser.
   if(!value.enabled)for(const flag of d.flags)merged[flag]='false';
   else if(value.confirmed===true){
    for(const flag of d.flags)merged[flag]='true';
    if(aggregatorId(id)){merged[aggregation[id].verified]=value.verified??[];merged[id.toUpperCase()+'_SONNET_VISION_VERIFIED']=value.visionVerified===true?'true':'false';if(value.key&&aggregation[id].configured(merged))evidence[id]=Object.freeze({verified:Object.freeze([...(value.verified??[])]),updatedAt:row.updated_at});}
    if(id==='siliconflow')merged.SILICONFLOW_PAID_CONFIRMED=value.paid===true?'true':'false';
    if(id==='ark')merged.ARK_FREE_ONLY_CONFIRMED='false'; // require the 400k hard limit
    if(id==='openrouter')merged.NVIDIA_TRIAL_TERMS_CONFIRMED=value.nvidia===true?'true':'false';
   }else for(const flag of d.flags)merged[flag]='false';
  }
  // When no managed record verifies, a wrong master key cannot be distinguished
  // from pervasive corruption: fail closed globally rather than restoring secrets.
  if(corrupt>0&&valid===0)return {env:disableAll(env),settings:{},editable:false,error:'storage_unavailable'};
  return {env:merged,settings,editable:true,error:corrupt?'provider_corrupt':null};
 }catch{return {env:disableAll(env),settings:{},editable:false,error:'storage_unavailable'};}
}
export function publicProviderStatus(state,health={},now=Date.now()){
 const statuses=modelsStatus(state.env);
 const paidOnly=state.env.SOLAR_PAID_ONLY==='true';
 return Object.entries(defs).filter(([id])=>!paidOnly||aggregatorId(id)||id==='siliconflow').map(([id,d])=>{
  const models=d.models.filter(key=>(!paidOnly||statuses[key]?.paid)&&!isDuplicate(key,state.env)&&(aggregatorId(id)?migratedProvider(state.env,key)===id:!migratedActive(state.env,key)));
  const setting=state.settings[id];const configured=typeof state.env[d.key]==='string'&&state.env[d.key].length>10&&(!d.account||validAccount(state.env[d.account]));
  return {id,paidOnly,label:d.label,rule:paidOnly?'仅使用该平台按量付费型号，调用会消耗余额。新增目录型号首次调用时验证权限，不自动充值。':d.rule,url:d.url,configured,source:setting?.corrupt?'加密配置损坏（已隔离）':setting?.value?.key?'网页加密配置':configured?'原部署密钥':'无密钥',
   enabled:aggregatorId(id)?aggregation[id].configured(state.env):models.some(k=>statuses[k].ready===true),managed:!!setting,corrupt:setting?.corrupt===true,updatedAt:setting?.updatedAt??null,
   paid:id==='siliconflow'&&state.env.SILICONFLOW_PAID_CONFIRMED==='true',
   nvidia:id==='openrouter'&&state.env.NVIDIA_TRIAL_TERMS_CONFIRMED==='true',
   visionVerified:aggregatorId(id)?sonnetVisionVerified(state.env,id):undefined,
   verified:aggregatorId(id)?(state.env[aggregation[id].verified]??[]).filter(k=>!paidOnly||id!=="aihubmix"||hubPaid(k)):undefined,actualVerified:aggregatorId(id)?Object.keys(aggregation[id].models).filter(k=>(!paidOnly||id!=="aihubmix"||hubPaid(k))&&actualProviderVerification(state.env,k,id,aggregation[id].models[k],routeHealthFor(health,k,id),now)):undefined,models:models.map(k=>({name:extraFreeModels[k]?.label??({gemini:'Gemini 3.5 Flash-Lite',doubao:'豆包 Coze-2.2-Turbo',deepseek:'DeepSeek V4.1 Flash'})[k],configured:statuses[k].configured,ready:statuses[k].ready}))};
 });
}
export async function applyProviderChange(env,form){
 const id=form.get('provider'),action=form.get('action');if(!validProvider(id)||!['save','disable','restore'].includes(action))return {ok:false,reason:'invalid_action'};
 const state=await loadProviderSettings(env);
 if(!state.editable)return {ok:false,reason:'storage_unavailable'};
 const d=defs[id],previous=state.settings[id]?.value??{},corrupt=state.settings[id]?.corrupt===true;
 if(action==='restore'){
  if(form.get('restore')!=='yes')return {ok:false,reason:'confirm_restore'};
  await env.DB.prepare('DELETE FROM solar_provider_settings WHERE provider = ?').bind(id).run();
  return {ok:true};
 }
 if(corrupt&&action==='disable')return {ok:false,reason:'provider_corrupt'};
 let updated={...previous,enabled:false};
 if(action==='save'){
  if(form.get('confirmed')!=='yes')return {ok:false,reason:'confirm_free'};
  const supplied=String(form.get('key')??'').trim(),account=String(form.get('account')??'').trim();
  if(corrupt&&!supplied)return {ok:false,reason:'missing_key'};
  if(corrupt&&d.account&&!account)return {ok:false,reason:'invalid_account'};
  if(supplied&&(!validKey(supplied)||(id==='amd'&&!validAMDKey(supplied))||(id==='nim'&&!validNVIDIAKey(supplied))))return {ok:false,reason:'invalid_key'};
  if(account&&(!d.account||!validAccount(account)))return {ok:false,reason:'invalid_account'};
  if(supplied){if(aggregatorId(id)&&supplied!==updated.key){updated.verified=[];updated.visionVerified=false;}updated.key=supplied;}
  if(d.account&&account)updated.account=account;
  if(!validKey(updated.key??env[d.key]))return {ok:false,reason:'missing_key'};
  if(id==='nim'&&!validNVIDIAKey(updated.key??env[d.key]))return {ok:false,reason:'invalid_key'};
  if(id==='amd'&&!validAMDKey(updated.key??env[d.key]))return {ok:false,reason:'invalid_key'};
  if(d.account&&!validAccount(updated.account??env[d.account]))return {ok:false,reason:'invalid_account'};
  if(aggregatorId(id)&&!aggregation[id].validKey(updated.key??env[d.key]))return {ok:false,reason:'invalid_key'};
  if(id==='siliconflow'){
   if(!validSiliconFlowKey(updated.key??env[d.key]))return {ok:false,reason:'invalid_key'};
   updated.paid=form.get('paid')==='yes';
   if(updated.paid)await env.DB.prepare(schema).bind().run();
  }
  updated.enabled=true;updated.confirmed=true;
  if(id==='openrouter')updated.nvidia=form.get('nvidia')==='yes';
 }
 validateRecord(id,updated);
 const data=await seal(env,id,updated);
 await env.DB.prepare('INSERT INTO solar_provider_settings (provider, iv, ciphertext, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(provider) DO UPDATE SET iv=excluded.iv, ciphertext=excluded.ciphertext, updated_at=excluded.updated_at').bind(id,data.iv,data.ciphertext,Date.now()).run();
 return {ok:true};
}

function probeCompletion(result,matches){
 if(result?.truncated||/SOLAR_DIAGNOSTIC=(?:OUTPUT_LIMIT|OUTPUT_TRUNCATED)$/.test(result?.error??''))return 'truncated';
 if(/SOLAR_DIAGNOSTIC=(?:NETWORK|TIMEOUT|STREAM_INCOMPLETE|STREAM_SIZE_LIMIT)$/.test(result?.error??''))return 'unknown';
 return !result?.error&&typeof result?.answer==='string'&&matches(result.answer)?'verified':'failed';
}

// Session-authenticated, owner-triggered smoke checks. Each fixed model receives
// one short question; no keys, prompts, responses or arbitrary upstream IDs are stored.
// Success alone migrates the logical route. A failed test leaves its old provider intact.
export async function testHubModels(env,ids,fetcher=fetch,probe={}){return testAggregatorModels(env,'aihubmix',ids,fetcher,probe)}
export async function testTackleModels(env,ids,fetcher=fetch,probe={}){return testAggregatorModels(env,'tacklekey',ids,fetcher,probe)}
async function testAggregatorModels(env,provider,ids,fetcher,probe){
 const a=aggregation[provider],state=await loadProviderSettings(env),record=state.settings[provider];
 if(!state.editable||!a.configured(state.env)||!record?.value?.key||!Array.isArray(ids)||ids.length<1||ids.length>4||new Set(ids).size!==ids.length||ids.some(id=>!Object.hasOwn(a.models,id)||env.SOLAR_PAID_ONLY==="true"&&provider==="aihubmix"&&!hubPaid(id)))return {ok:false,reason:'invalid_test'};
 const key=state.env[a.key],native=nativeOutput(state.env);
 const results=[];
 // Explicit owner tests are still one exact short question per model. Quota-off
 // uses the same documented output policy as normal inference; public defaults
 // retain their protective probe caps. A truncated or unknown reply is not proof
 // of successful verification (nor an invented route-health failure).
 for(const id of ids){
  const legacy=provider==='tacklekey'&&id==='glm_47_flash'?1024:128;
  const maxTokens=aggregatorOutputTokens(state.env,id,legacy);
  const verify=result=>probeCompletion(result,answer=>provider==='tacklekey'?/^OK[.]?$/i.test(answer.trim()):answer.trim().toUpperCase()==='OK');
  const result=await monitoredProviderProbe(state.env,{owner:'solar-owner',...probe,provider,routeId:id,fetcher,verify,run:observed=>a.chat({id,key,prompt:'Reply exactly OK.',maxTokens,native,completionMetadata:true,stream:native&&isClaude(id),fetcher:observed})});
  const outcome=verify(result),ok=outcome==='verified',incomplete=outcome==='truncated',unknown=outcome==='unknown';
  results.push({id,model:a.models[id],ok,outcome,usage:result.usage??null,httpStatus:result.httpStatus,retrySeconds:result.httpStatus===429?sfWait(new Headers(result.retryAfter==null?{}:{"retry-after":String(result.retryAfter)})):0,error:ok?null:unknown?'本次结果未知，不能确认已验证；未自动重试。':incomplete?'本次输出被截断，不能确认已验证；未自动重试。':result.error??'未收到预期短答'});
  if(([401,402,429].includes(result.httpStatus)||!isClaude(id)&&result.httpStatus===403)&&provider==='tacklekey'||result.httpStatus===402)break;
 }
 const fresh=await loadProviderSettings(env),current=fresh.settings[provider];
 if(!a.configured(fresh.env)||fresh.env[a.key]!==key||!current)return {ok:false,reason:'settings_changed',results};
 const denied=new Set(results.filter(x=>isClaude(x.id)&&x.httpStatus===403).map(x=>x.id));
 const previously=new Set(current.value.verified??[]),verified=[...new Set([...[...previously].filter(id=>!denied.has(id)),...results.filter(x=>x.ok).map(x=>x.id)])];
 const value={...current.value,verified,...(denied.has('claude_sonnet_56')?{visionVerified:false}:{})},sealed=await seal(env,provider,value);
 const saved=await env.DB.prepare('UPDATE solar_provider_settings SET iv=?,ciphertext=?,updated_at=? WHERE provider=? AND updated_at=?').bind(sealed.iv,sealed.ciphertext,Date.now(),provider,current.updatedAt).run();
 if(Number(saved.meta?.changes??saved.changes??0)!==1)return {ok:false,reason:'settings_changed',results};
 // Update exactly the tested vendor. Historic logical rows remain
 // unattributed; never delete them or change another supplier's cooldown.
 for(const row of results){
  if(row.outcome==='unknown'||row.outcome==='truncated')continue;
  const healthKey=providerHealthKey(row.id,provider);
  if(row.ok)await recordRouteOutcome(env.DB,healthKey,200,true).catch(()=>{});
  else{
   const status=row.httpStatus??(row.error?.includes('SOLAR_DIAGNOSTIC=')&&!/SOLAR_DIAGNOSTIC=(NETWORK|TIMEOUT)$/.test(row.error)?200:null);
   await recordRouteOutcome(env.DB,healthKey,status,false,Date.now(),row.retrySeconds??0).catch(()=>{});
  }
 }
 return {ok:true,results,verified};
}

// Separate owner-confirmed image test. One fixed synthetic file, exact model,
// no arbitrary prompt, no retry and no response/image/key persistence.
export async function testAggregatorVision(env,provider,fetcher=fetch,probe={}){
 const id='claude_sonnet_56',a=aggregation[provider];
 if(!a||env.SOLAR_PAID_ONLY!=='true')return {ok:false,reason:'invalid_test'};
 const state=await loadProviderSettings(env),record=state.settings[provider];
 if(!state.editable||!a.configured(state.env)||!record?.value?.key||!state.env[a.verified]?.includes(id))return {ok:false,reason:'text_verification_required'};
 const key=state.env[a.key],native=nativeOutput(state.env),maxTokens=aggregatorOutputTokens(state.env,id,1024);
 const verify=result=>probeCompletion(result,matchesVisionAnswer);
 const result=await monitoredProviderProbe(state.env,{owner:'solar-owner',...probe,provider,routeId:id,fetcher,verify,run:observed=>a.chat({id,key,prompt:visionQuestion,media:imageFixture,maxTokens,native,completionMetadata:true,fetcher:observed})});
 const outcome=verify(result),ok=outcome==='verified';
 const fresh=await loadProviderSettings(env),current=fresh.settings[provider];
 if(!a.configured(fresh.env)||fresh.env[a.key]!==key||!current||!fresh.env[a.verified]?.includes(id))return {ok:false,reason:'settings_changed'};
 const visionVerified=outcome==="unknown"||outcome==="truncated"?current.value.visionVerified===true:ok;
 const value={...current.value,visionVerified},sealed=await seal(env,provider,value);
 const saved=await env.DB.prepare('UPDATE solar_provider_settings SET iv=?,ciphertext=?,updated_at=? WHERE provider=? AND updated_at=?').bind(sealed.iv,sealed.ciphertext,Date.now(),provider,current.updatedAt).run();
 if(Number(saved.meta?.changes??saved.changes??0)!==1)return {ok:false,reason:'settings_changed'};
 return {ok:true,visionVerified,results:[{id,model:a.models[id],ok,outcome,usage:result.usage??null,httpStatus:result.httpStatus,error:ok?null:outcome==="unknown"?"本次结果未知，未自动重试。":outcome==="truncated"?"本次输出被截断，未自动重试。":result.error??'图片内容未通过校验'}]};
}
