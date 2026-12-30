import {clientFamily} from './lib/client-display.mjs';
import {maxMcpBody} from './lib/request-limits.mjs';
import {createHash} from 'node:crypto';
import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';

const token=process.env.MCP_ACCESS_TOKEN;
if(!token||token.length<32){console.error('MCP_ACCESS_TOKEN missing');process.exit(1)}
let endpoint;
try{
 endpoint=new URL(process.env.MCP_URL||'http://127.0.0.1:'+(process.env.PORT||8787)+'/mcp');
 if(!['http:','https:'].includes(endpoint.protocol)||endpoint.username||endpoint.password||endpoint.hash)throw Error();
}catch{console.error('Invalid MCP_URL');process.exit(1)}

const maxBody=maxMcpBody(process.env), maxActive=8, maxQueued=16, maxQueueBytes=2*maxBody;
const pending=new Map(), recent=new Set(), active=new Set(), queue=[];
let family='other', queuedBytes=0, stopping=false;
const keyOf=id=>createHash('sha256').update(JSON.stringify(id)).digest('hex');
const validId=id=>typeof id==='string'||typeof id==='number'&&Number.isFinite(id);

// Keep replay protection bounded and never retain request bodies or raw IDs once finished.
function remember(key){
 if(!key)return;
 recent.add(key);
 if(recent.size>4096)recent.delete(recent.values().next().value);
}
function write(value){
 return new Promise(resolve=>process.stdout.write(JSON.stringify(value)+'\n',resolve));
}
const error=(id,code,message)=>write({jsonrpc:'2.0',id,error:{code,message}});
function headersFor(msg){
 if(msg.method==='initialize')family=clientFamily(msg.params?.clientInfo?.name);
 const meta=msg.params?._meta,version=meta?.['io.modelcontextprotocol/protocolVersion'];
 if(meta?.['io.modelcontextprotocol/clientInfo']?.name)family=clientFamily(meta['io.modelcontextprotocol/clientInfo'].name);
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream','x-solar-client-family':family};
 if(typeof version==='string')headers['MCP-Protocol-Version']=version;
 if(typeof msg.method==='string')headers['Mcp-Method']=msg.method;
 if(typeof msg.params?.name==='string')headers['Mcp-Name']=msg.params.name;
 return headers;
}

// A single HTTP request, no redirects/retries and no bridge-imposed inference deadline.
// Core Node HTTP avoids fetch's implicit response-header deadline; AbortSignal destroys
// the actual socket so the local server propagates cancellation to request.signal.
function post(entry){
 return new Promise((resolve,reject)=>{
  const req=(endpoint.protocol==='https:'?httpsRequest:httpRequest)(endpoint,{
   method:'POST',headers:{...entry.headers,'Content-Length':entry.body.length},
   signal:entry.controller.signal
  },res=>{
   const status=res.statusCode??0;
   if(status===202||status<200||status>=300){res.destroy();resolve({status});return}
   const chunks=[];
   res.on('data',chunk=>chunks.push(chunk));
   res.once('error',reject);
   res.once('end',()=>{try{resolve({status,value:JSON.parse(Buffer.concat(chunks).toString('utf8'))})}catch(e){reject(e)}});
  });
  req.once('error',reject);
  req.end(entry.body);
 });
}
async function forward(entry){
 try{
  const result=await post(entry);
  if(entry.notification||entry.controller.signal.aborted)return;
  if(result.status<200||result.status>=300||result.status===202||result.value?.jsonrpc!=='2.0'||result.value?.id!==entry.id)
   throw Error();
  await write(result.value);
 }catch{
  if(!entry.notification&&!entry.controller.signal.aborted)await error(entry.id,-32000,'Solar MCP transport failed');
 }
}
function finish(entry){
 active.delete(entry);
 if(entry.key){pending.delete(entry.key);remember(entry.key)}
 drain();
}
function drain(){
 if(stopping)return;
 while(active.size<maxActive&&queue.length){
  const entry=queue.shift();queuedBytes-=entry.body.length;
  active.add(entry);
  entry.done=forward(entry).finally(()=>finish(entry));
 }
}
function cancel(id){
 if(!validId(id))return;
 const entry=pending.get(keyOf(id));
 if(!entry)return;
 entry.controller.abort();
 const index=queue.indexOf(entry);
 if(index!==-1){
  queue.splice(index,1);queuedBytes-=entry.body.length;pending.delete(entry.key);remember(entry.key);
 }
}
async function handleLine(raw){
 let msg;
 try{msg=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{return error(null,-32700,'Invalid JSON')}
 if(!msg||typeof msg!=='object'||Array.isArray(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')
  return error(null,-32600,'Invalid request');
 const notification=!Object.hasOwn(msg,'id');
 if(!notification&&!validId(msg.id))return error(null,-32600,'Invalid request ID');
 if(notification&&msg.method==='notifications/cancelled'){
  cancel(msg.params?.requestId);return;
 }
 const key=notification?null:keyOf(msg.id);
 // An active duplicate gets no second response for the same ID; a completed or
 // cancelled duplicate within the recent ID window fails closed, never replays.
 if(key&&pending.has(key))return;
 if(key&&recent.has(key))return error(msg.id,-32600,'Duplicate request ID');
 if(queue.length>=maxQueued||queuedBytes+raw.length>maxQueueBytes){
  remember(key);
  if(!notification)return error(msg.id,-32000,'Solar MCP transport busy; no request sent');
  return;
 }
 const entry={id:msg.id,key,notification,body:raw,headers:headersFor(msg),controller:new AbortController()};
 if(key)pending.set(key,entry);
 queue.push(entry);queuedBytes+=raw.length;drain();
}

// Bound JSON-line buffering even before JSON.parse; discard oversized lines in
// chunks, rather than allowing readline to indefinitely accumulate an input line.
async function consume(){
 let chunks=[],size=0,oversized=false;
 async function append(part,complete){
  if(!oversized&&size+part.length>maxBody){oversized=true;chunks=[]}
  if(!oversized){chunks.push(part);size+=part.length}
  if(!complete)return;
  if(oversized)await error(null,-32600,'Request exceeds safe transport byte capacity');
  else await handleLine(Buffer.concat(chunks,size));
  chunks=[];size=0;oversized=false;
 }
 for await(const chunk of process.stdin){
  let start=0;
  for(let i=0;i<chunk.length;i++)if(chunk[i]===10){await append(chunk.subarray(start,i),true);start=i+1}
  if(start<chunk.length)await append(chunk.subarray(start),false);
 }
 if(size||oversized)await append(Buffer.alloc(0),true);
}
function stop(){
 stopping=true;
 for(const entry of active)entry.controller.abort();
 for(const entry of queue)entry.controller.abort();
 queue.length=0;queuedBytes=0;pending.clear();
 process.stdin.destroy();
}
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
process.stdout.on('error',stop);

try{await consume()}catch{stop()}
while(active.size||queue.length){
 drain();
 await Promise.all([...active].map(entry=>entry.done));
}
