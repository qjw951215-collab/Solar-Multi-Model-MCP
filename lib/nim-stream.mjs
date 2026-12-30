// NVIDIA-hosted developer routes may return SSE. Keep only final answer and
// metering, never expose or persist reasoning, raw bodies or incomplete streams.
export async function nimStreamResult(response,allowedModels,onFailure=()=>{},native=false){
 const byteLimit=native?128*1024*1024:2*1024*1024,answerLimit=native?2*1024*1024:128000;
 const fail=code=>{onFailure(code);return null;};
 const reader=response.body?.getReader();
 if(!reader)return fail('MISSING_BODY');
 let failure='READ_ERROR';
 const reject=code=>{failure=code;throw Error(code);};
 const decoder=new TextDecoder();
 let pending="",answer="",usage=null,done=false,modelSeen=false,finish=null,totalBytes=0;
 function line(raw){
  if(!raw.startsWith("data:"))return;
  const entry=raw.slice(5).trim();
  if(entry==="[DONE]"){done=true;return}
  if(!entry)return;
  let item;try{item=JSON.parse(entry)}catch{return reject("INVALID_JSON");}
  if(!item||typeof item!=="object"||item.error)reject("UPSTREAM_ERROR");
  if(item.model!=null){
   if(!allowedModels.has(item.model))reject("WRONG_MODEL");
   modelSeen=true;
  }
  if(item.usage&&typeof item.usage==="object")usage=item.usage;
  if(item.choices!==undefined&&(!Array.isArray(item.choices)||item.choices.length>1))reject("UNEXPECTED_CHOICE");
  for(const choice of item.choices??[]){
   if(!choice||choice.index!=null&&choice.index!==0)reject("UNEXPECTED_CHOICE");
   if(finish!==null&&(choice.finish_reason!=null||choice.delta?.content!=null||choice.delta?.reasoning_content!=null))reject("UNSUPPORTED_FINISH");
   if(choice.delta?.refusal)reject("UNSUPPORTED_FINISH");
   if(choice.delta?.tool_calls||choice.delta?.function_call)reject("TOOL_CALL");
   if(typeof choice.delta?.content==="string")answer+=choice.delta.content;
   else if(Array.isArray(choice.delta?.content)){
    for(const part of choice.delta.content)if(part?.type==="text"&&typeof part.text==="string")answer+=part.text;
   }
   if(choice.finish_reason!=null)finish=choice.finish_reason;
  }
  if(answer.length>answerLimit)reject("SIZE_LIMIT");
 }
 try{
  while(!done){
   const chunk=await reader.read();
   if(chunk.done){pending+=decoder.decode();break;}
   totalBytes+=chunk.value.byteLength;
   if(totalBytes>byteLimit)reject("SIZE_LIMIT");
   pending+=decoder.decode(chunk.value,{stream:true});
   let end;
   while(!done&&(end=pending.indexOf("\n"))!==-1){if(end>2*1024*1024)reject("SIZE_LIMIT");line(pending.slice(0,end).trimEnd());pending=pending.slice(end+1);}
   if(pending.length>2*1024*1024)reject("SIZE_LIMIT");
  }
  if(!done&&pending.trim())line(pending.trimEnd());
  if(!done)return fail("MISSING_DONE");
  if(!modelSeen)return fail("MISSING_MODEL");
  if(!["stop","length"].includes(finish))return fail("UNSUPPORTED_FINISH");
  if(!answer.trim()&&finish!=="length")return fail("EMPTY_ANSWER");
  return {answer,usage,...(finish==="length"?{truncated:true}:{})};
 }catch{return fail(failure);}
 finally{try{await reader.cancel()}catch{}reader.releaseLock();}
}
