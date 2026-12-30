import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {createInterface} from 'node:readline';
import {makeServer} from '../server.mjs';
import {createDB} from '../lib/sqlite.mjs';

const token='stdio-test-token-not-real-000000000000';
const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const cancelled=requestId=>({jsonrpc:'2.0',method:'notifications/cancelled',params:{requestId}});
const deferred=()=>Promise.withResolvers();
async function listen(t,server){
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close()});
 return 'http://127.0.0.1:'+server.address().port+'/mcp';
}
function bridge(t,url){
 const child=spawn(process.execPath,[new URL('../stdio.mjs',import.meta.url).pathname],{
  env:{...process.env,MCP_ACCESS_TOKEN:token,MCP_URL:url},stdio:['pipe','pipe','pipe']
 });
 const out=[],waiting=new Map();let stderr='';
 const lines=createInterface({input:child.stdout});
 lines.on('line',line=>{
  const message=JSON.parse(line);out.push(message);
  waiting.get(message.id)?.resolve(message);waiting.delete(message.id);
 });
 child.stderr.on('data',data=>stderr+=data);
 const closed=once(child,'close');
 t.after(()=>{child.stdin.destroy();child.kill('SIGKILL');lines.close()});
 return {
  out, send:value=>child.stdin.write(JSON.stringify(value)+'\n'),
  raw:value=>child.stdin.write(value),
  expect(id){
   const previous=out.find(value=>value.id===id);if(previous)return Promise.resolve(previous);
   if(!waiting.has(id))waiting.set(id,deferred());return waiting.get(id).promise;
  },
  async end(){child.stdin.end();const [code]=await closed;assert.equal(code,0);assert.equal(stderr,'')},
 };
}

test('stdio concurrent ping, client labels and actual Node provider cancellation; no duplicate dispatch', {timeout:15000},async t=>{
 const started=deferred(),aborted=deferred();let calls=0;
 const {DB,close}=createDB(':memory:');
 const server=makeServer({MCP_ACCESS_TOKEN:token,GEMINI_API_KEY:'fake-local-key-never-used',GEMINI_FREE_TIER_CONFIRMED:'true'},{
  DB,fetcher:async(_url,init)=>{
   calls++;started.resolve();
   return new Promise((resolve,reject)=>{
    const cancel=()=>{aborted.resolve();reject(init.signal.reason)};
    if(init.signal.aborted)cancel();else init.signal.addEventListener('abort',cancel,{once:true});
   });
  }
 });
 const endpoint=await listen(t,server);t.after(close);
 const b=bridge(t,endpoint);
 b.send(rpc('init','initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'Claude Code'}}));
 assert.equal((await b.expect('init')).result.protocolVersion,'2025-11-25');
 b.send({jsonrpc:'2.0',method:'notifications/initialized'});
 const long=rpc('slow','tools/call',{name:'ask_model',arguments:{model:'gemini',prompt:'synthetic cancellation fixture'}});
 b.send(long);await started.promise;
 b.send(long);  // Same in-flight ID must never dispatch twice.
 b.send(rpc(22,'ping'));assert.deepEqual((await b.expect(22)).result,{});
 assert.equal(b.out.some(message=>message.id==='slow'),false);
 const monitoring=await (await fetch(endpoint.replace('/mcp','/api/monitor'),{headers:{Authorization:'Bearer '+token}})).json();
 assert.equal(monitoring.lastClient,'claude');
 b.send(cancelled('not-in-flight'));
 b.send(cancelled('slow'));await aborted.promise;
 b.send(rpc(23,'ping'));assert.deepEqual((await b.expect(23)).result,{});
 b.send(rpc(22,'ping')); // completed request replay is rejected as an invalid duplicate
 await b.end();
 assert.equal(calls,1);
 assert.equal(b.out.some(message=>message.id==='slow'),false);
 assert.equal(b.out.filter(message=>message.id===22).length,2);
 assert.equal(b.out.filter(message=>message.id===22)[1].error.code,-32600);
});

test('stdio bounds active and queued requests; queued cancellation never posts', {timeout:15000},async t=>{
 const received=[],connections=[],eight=deferred(),oneClosed=deferred();
 const endpoint=await listen(t,createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const msg=JSON.parse(Buffer.concat(chunks));received.push(msg.id);
  const reply=()=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{}}))};
  if(msg.id<8){
   connections.push(reply);res.on('close',()=>{if(!res.writableFinished)oneClosed.resolve()});
   if(connections.length===8)eight.resolve();
  }else reply();
 }));
 const b=bridge(t,endpoint);
 for(let id=0;id<8;id++)b.send(rpc(id,'ping'));
 await eight.promise;
 for(let id=8;id<24;id++)b.send(rpc(id,'ping'));
 b.send(rpc(24,'ping'));
 const overflow=await b.expect(24);assert.match(overflow.error.message,/busy/);
 assert.equal(received.length,8);
 b.send(cancelled(8));b.send(cancelled(0));await oneClosed.promise;
 await b.expect(9);
 for(const reply of connections.slice(1))reply();
 await b.end();
 assert.equal(received.includes(8),false);assert.equal(received.includes(24),false);
 assert.equal(b.out.some(message=>message.id===0||message.id===8),false);
 assert.equal(b.out.filter(message=>message.result).length,22);
});

test('stdio never follows redirects or forwards credentials to redirect destination, and returns clean errors', {timeout:10000},async t=>{
 let leaks=0,received=0;
 const target=await listen(t,createServer((_req,res)=>{leaks++;res.end()}));
 const endpoint=await listen(t,createServer((req,res)=>{
  received++;assert.equal(req.headers.authorization,'Bearer '+token);
  req.resume();res.writeHead(307,{Location:target});res.end();
 }));
 const b=bridge(t,endpoint);
 b.raw('{invalid\n');
 assert.equal((await b.expect(null)).error.code,-32700);
 b.send(rpc(33,'ping'));assert.match((await b.expect(33)).error.message,/transport failed/);
 await b.end();assert.equal(received,1);assert.equal(leaks,0);
});
