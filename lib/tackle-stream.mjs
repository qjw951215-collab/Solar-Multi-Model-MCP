// TackleKey's OpenAI-compatible SSE stream; aggregate one answer without
// exposing reasoning, incomplete output, raw upstream errors or any replay.
import {failed} from "./paid-chat.mjs";
const PROVIDER="TackleKey";
const MAX_BYTES=2*1024*1024,MAX_ANSWER=128000;
export async function readTackleStream(response,matches,{native=false,provider=PROVIDER}={}){
 const maxBytes=native?128*1024*1024:MAX_BYTES,maxAnswer=native?2*1024*1024:MAX_ANSWER;
 const reader=response.body?.getReader();if(!reader)return failed(provider,"STREAM_INCOMPLETE");
 const decoder=new TextDecoder();let pending="",event=[],eventSize=0,answer="",usage={},bytes=0,done=false,modelSeen=false,finish=null,reasoningSeen=false;
 let problem=null;
 const reject=code=>{problem=code;throw Error(code)};
 function frame(){
  if(!event.length)return;
  const data=event.join("\n").trim();event=[];eventSize=0;
  if(!data)return;
  if(data==="[DONE]"){done=true;return}
  let item;try{item=JSON.parse(data)}catch{return reject("INVALID_JSON")}
  if(!item||typeof item!=="object"||Array.isArray(item)||item.error)return reject("API_ERROR");
  if(item.model!=null){if(!matches(item.model))return reject("WRONG_MODEL");modelSeen=true}
  if(item.usage&&typeof item.usage==="object"&&!Array.isArray(item.usage))usage=item.usage;
  if(item.choices!==undefined&&!Array.isArray(item.choices))return reject("STREAM_UNSUPPORTED");
  if((item.choices?.length??0)>1)return reject("STREAM_UNSUPPORTED");
  for(const choice of item.choices??[]){
   if(!choice||typeof choice!=="object"||choice.index!=null&&choice.index!==0)return reject("STREAM_UNSUPPORTED");
   if(choice.finish_reason!=null){
    if(choice.finish_reason==="content_filter")return reject("FILTERED");
    if(!["stop","length"].includes(choice.finish_reason)||finish&&finish!==choice.finish_reason)return reject("STREAM_UNSUPPORTED");
   }
   const delta=choice.delta??{};
   if(typeof delta!=="object"||Array.isArray(delta)||delta.role!=null&&delta.role!=="assistant"||delta.tool_calls||delta.function_call)return reject("STREAM_UNSUPPORTED");
   if(delta.refusal)return reject("FILTERED");
   if(delta.reasoning_content||delta.reasoning)reasoningSeen=true;
   const content=delta.content;
   let text="";
   if(typeof content==="string")text=content;
   else if(Array.isArray(content))for(const part of content){if(part?.type==="text"&&typeof part.text==="string")text+=part.text;}
   else if(content!=null)return reject("STREAM_UNSUPPORTED");
   if(finish&&text)return reject("STREAM_UNSUPPORTED");
   answer+=text;
   if(answer.length>maxAnswer)return reject("STREAM_SIZE_LIMIT");
   if(choice.finish_reason!=null)finish=choice.finish_reason;
  }
 }
 function line(s){
  if(!s){frame();return}
  if(s.startsWith(":"))return; // heartbeat/comment, never treat as answer
  if(s.startsWith("data:")){eventSize+=s.length;if(eventSize>2*1024*1024)reject("STREAM_SIZE_LIMIT");event.push(s.slice(5).replace(/^ /,""));}
 }
 try{
  while(!done){
   const c=await reader.read();
   if(c.done){pending+=decoder.decode();break}
   bytes+=c.value.byteLength;if(bytes>maxBytes)return failed(provider,"STREAM_SIZE_LIMIT");
   pending+=decoder.decode(c.value,{stream:true});
   let index;
   while(!done&&(index=pending.indexOf("\n"))!==-1){if(index>2*1024*1024)reject("STREAM_SIZE_LIMIT");line(pending.slice(0,index).replace(/\r$/,""));pending=pending.slice(index+1)}
   if(pending.length>2*1024*1024)return failed(provider,"STREAM_SIZE_LIMIT");
  }
  if(!done&&pending)line(pending.replace(/\r$/,""));
  if(!done)frame();
  if(!done||!finish)return failed(provider,"STREAM_INCOMPLETE");
  if(!modelSeen)return failed(provider,"MISSING_MODEL");
  const meta={usage,...(finish==="length"?{truncated:true}:{})};
  if(!answer.trim())return {...failed(provider,finish==="length"?"OUTPUT_LIMIT":reasoningSeen?"REASONING_ONLY":"EMPTY_ANSWER"),...meta};
  return {answer,...meta};
 }catch(e){
  // Preserve timeout/network diagnostics from the actual fetch body reader.
  if(problem)return failed(provider,problem);
  throw e;
 }finally{
  // Cancellation must never delay a final answer or provoke a new request.
  try{void reader.cancel().catch(()=>{})}catch{}
  try{reader.releaseLock()}catch{}
 }
}
