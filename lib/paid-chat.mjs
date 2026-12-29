// Fixed labels only. Never persist response bodies, reasoning, or vendor errors.
export const failures=Object.freeze({
 INVALID_JSON:'响应格式异常', API_ERROR:'接口返回业务错误', WRONG_MODEL:'返回型号不匹配',
 MISSING_MODEL:'响应缺少型号', EMPTY_ANSWER:'未返回正文', REASONING_ONLY:'仅返回推理内容',
 OUTPUT_LIMIT:'输出已截断且无正文', FILTERED:'内容被过滤', NETWORK:'网络连接异常', TIMEOUT:'请求超时'
});
export function failed(provider,code){
 return {error:provider+' '+failures[code]+' SOLAR_DIAGNOSTIC='+code};
}
export async function readAnswer(res,provider,matches){
 let data;
 try{data=await res.json()}catch(e){
  if(e instanceof SyntaxError)return failed(provider,'INVALID_JSON');
  throw e;
 }
 if(data?.error)return failed(provider,'API_ERROR');
 if(!data?.model)return failed(provider,'MISSING_MODEL');
 if(!matches(data.model))return failed(provider,'WRONG_MODEL');
 const choice=data.choices?.[0],msg=choice?.message,parts=msg?.content;
 if(choice?.finish_reason==='content_filter'||msg?.refusal)return failed(provider,'FILTERED');
 const answer=Array.isArray(parts)?parts.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join(''):parts;
 if(typeof answer==='string'&&answer.trim())return {answer,usage:data.usage??{}};
 if(choice?.finish_reason==='length')return failed(provider,'OUTPUT_LIMIT');
 return failed(provider,msg?.reasoning_content||msg?.reasoning?'REASONING_ONLY':'EMPTY_ANSWER');
}
export function requestFailure(provider,e){
 return failed(provider,['AbortError','TimeoutError'].includes(e?.name)?'TIMEOUT':'NETWORK');
}
// Replay only an explicit limit refusal. Unknown completion or billing never triggers a replay.
export async function recoverLimited(first,again,alternate,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if(first.httpStatus!==429)return first;
 if(alternate)return alternate();
 const hint=first.retryAfter;
 if(hint!=null&&!/^[01]$/.test(hint))return first;
 await sleep(1000);
 return again();
}
