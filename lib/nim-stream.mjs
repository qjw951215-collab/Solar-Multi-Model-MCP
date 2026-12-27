// NVIDIA-hosted developer routes may return SSE. Keep only final answer and
// metering, never expose or persist reasoning, raw bodies or incomplete streams.
export async function nimStreamResult(response,allowedModels){
 const reader=response.body?.getReader();
 if(!reader)return null;
 const decoder=new TextDecoder();
 let pending="",answer="",usage=null,done=false,modelSeen=false,finish=null,totalBytes=0;
 function line(raw){
  if(!raw.startsWith("data:"))return;
  const entry=raw.slice(5).trim();
  if(entry==="[DONE]"){done=true;return}
  if(!entry)return;
  const item=JSON.parse(entry);
  if(!item||typeof item!=="object"||item.error)throw Error("stream error");
  if(item.model!=null){
   if(!allowedModels.has(item.model))throw Error("wrong model");
   modelSeen=true;
  }
  if(item.usage&&typeof item.usage==="object")usage=item.usage;
  for(const choice of item.choices??[]){
   if(choice.index!=null&&choice.index!==0)throw Error("unexpected choice");
   if(choice.delta?.tool_calls||choice.delta?.function_call)throw Error("unexpected tool call");
   if(typeof choice.delta?.content==="string")answer+=choice.delta.content;
   else if(Array.isArray(choice.delta?.content)){
    for(const part of choice.delta.content)if(part?.type==="text"&&typeof part.text==="string")answer+=part.text;
   }
   if(choice.finish_reason!=null)finish=choice.finish_reason;
  }
  if(answer.length>128000)throw Error("answer too large");
 }
 try{
  while(!done){
   const chunk=await reader.read();
   if(chunk.done){pending+=decoder.decode();break;}
   totalBytes+=chunk.value.byteLength;
   if(totalBytes>2*1024*1024)throw Error("stream too large");
   pending+=decoder.decode(chunk.value,{stream:true});
   let end;
   while(!done&&(end=pending.indexOf("\n"))!==-1){line(pending.slice(0,end).trimEnd());pending=pending.slice(end+1);}
  }
  if(!done&&pending.trim())line(pending.trimEnd());
  if(!done||!modelSeen||!answer.trim()||!["stop","length"].includes(finish))return null;
  return {answer,usage};
 }catch{return null;}
 finally{try{await reader.cancel()}catch{}reader.releaseLock();}
}
