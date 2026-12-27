// Return only fixed diagnostic codes, never upstream messages, request data or credentials.
const statuses=new Set(['INVALID_ARGUMENT','FAILED_PRECONDITION','UNAUTHENTICATED','PERMISSION_DENIED','NOT_FOUND','RESOURCE_EXHAUSTED','DEADLINE_EXCEEDED','UNAVAILABLE','INTERNAL','ABORTED','OUT_OF_RANGE','UNIMPLEMENTED','UNKNOWN','CANCELLED','DATA_LOSS','ALREADY_EXISTS']);
const maxBytes=32768;
export async function googleFailure(response){
 let status='UNKNOWN',region=false;
 try{
  const reader=response.body?.getReader();
  if(reader){
   const decoder=new TextDecoder();let size=0,raw='';
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>maxBytes){void reader.cancel().catch(()=>{});throw Error('diagnostic body too large')}
    raw+=decoder.decode(value,{stream:true});
   }
   const error=JSON.parse(raw+decoder.decode())?.error;
   if(statuses.has(error?.status))status=error.status;
   // Recognize a known fixed message without returning any part of its text.
   region=response.status===400&&status==='FAILED_PRECONDITION'&&
    typeof error.message==='string'&&/^(?:User location is not supported for the API use\.?|The user's location is not supported for the API use\.?)$/i.test(error.message.trim());
  }
 }catch{}
 return 'Gemini API '+response.status+' ('+status+(region?', REGION_UNSUPPORTED':'')+')；未重试或切换模型。';
}
// Never forward arbitrary error text to Siri. Reconstruct the safe diagnostic.
export function siriGoogleDiagnostic(error){
 if(typeof error!=='string')return '';
 const m=/^Gemini API ([1-5]\d{2}) \(([A-Z_]+)(, REGION_UNSUPPORTED)?\)；未重试或切换模型。$/.exec(error);
 if(m&&statuses.has(m[2]))return 'HTTP '+m[1]+' / '+m[2]+(m[3]&&m[1]==='400'&&m[2]==='FAILED_PRECONDITION'?' / Google 报告请求地区不受支持':'');
 if(error==='Gemini 连接失败或超时；未自动重试。')return '连接失败或超时';
 if(error==='Gemini 未返回可用文本'||error==='Google 未返回文本；未重试。')return '上游未返回可用文本';
 return '';
}
