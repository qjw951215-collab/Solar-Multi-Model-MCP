import {clientFamily} from './lib/client-display.mjs';
import {createInterface} from 'node:readline';
const token=process.env.MCP_ACCESS_TOKEN;
if(!token||token.length<32){console.error('MCP_ACCESS_TOKEN missing');process.exit(1)}
const endpoint=process.env.MCP_URL||'http://127.0.0.1:'+(process.env.PORT||8787)+'/mcp';
let family="other";
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
 let msg;try{msg=JSON.parse(line);if(msg.method==="initialize")family=clientFamily(msg.params?.clientInfo?.name);
  const meta=msg.params?._meta,version=meta?.["io.modelcontextprotocol/protocolVersion"];
  if(meta?.["io.modelcontextprotocol/clientInfo"]?.name)family=clientFamily(meta["io.modelcontextprotocol/clientInfo"].name);
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream','x-solar-client-family':family};
  if(typeof version==="string")headers["MCP-Protocol-Version"]=version;
  if(typeof msg.method==="string")headers["Mcp-Method"]=msg.method;
  if(typeof msg.params?.name==="string")headers["Mcp-Name"]=msg.params.name;
  const r=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(msg)});
 if(r.status===202)continue;
 if(!r.ok)throw Error('HTTP '+r.status);
 console.log(JSON.stringify(await r.json()));
 }catch{if(msg&&Object.hasOwn(msg,'id'))console.log(JSON.stringify({jsonrpc:'2.0',id:msg.id,error:{code:-32000,message:'Solar MCP transport failed'}}))}
}
