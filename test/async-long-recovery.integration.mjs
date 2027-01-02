import {once} from 'node:events';
import assert from 'node:assert/strict';
import {makeServer} from '../server.mjs';
const token='t'.repeat(64),key='b'.repeat(64);
let calls=0,resolve;
const gate=new Promise(r=>resolve=r);
const server=makeServer({MCP_ACCESS_TOKEN:token,DB_PATH:':memory:',SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:key,GEMINI_API_KEY:'mock-fake-gemini-key',GEMINI_FREE_TIER_CONFIRMED:'true'},{fetcher:async()=>{calls++;await gate;return Response.json({candidates:[{content:{parts:[{text:'detached successful fixture'}]}}]})}});
const start=Date.now();
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/mcp';
const req={request_id:'long-recovery-real-time-12345',model:'gemini',prompt:'synthetic public fixture',accept_ephemeral_storage:true};
async function call(name,params){
 const res=await fetch(base,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:params}})});
 return JSON.parse((await res.json()).result.content[0].text)
}
try {
 const submitted=await call('submit_model_job',req);
 assert.ok(submitted.accepted);
 console.log('Submit returned after ms:',Date.now()-start,'state:',submitted.state,'Closing that short HTTP request.');
 for(let i=0;i<75&&calls===0;i++)await new Promise(r=>setTimeout(r,20));
 assert.equal(calls,1);
 await new Promise(r=>setTimeout(r,65000));
 const status=await call('model_job_status',{request_id:req.request_id});
 assert.equal(status.state,'running');assert.equal(status.job_id,submitted.job_id);assert.equal(calls,1);
 console.log('New connection recovered same job after ms:',Date.now()-start,status.state,'provider dispatches:',calls);
 resolve();
 let final;for(let i=0;i<100;i++){final=await call('model_job_status',{request_id:req.request_id});if(final.terminal)break;await new Promise(r=>setTimeout(r,30))}
 assert.equal(final.state,'completed');
 const result=await call('model_job_result',{request_id:req.request_id});
 assert.match(JSON.stringify(result.result),/detached successful fixture/);
 assert.equal(calls,1);
 console.log('Final result recovered, provider dispatches=',calls,'elapsed_ms=',Date.now()-start);
} finally {resolve();server.closeAllConnections();server.close();}
