import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from '../server.mjs';
import {createDB} from '../lib/sqlite.mjs';
import {spawn} from 'node:child_process';
const token='test-token-only-not-a-real-secret-000000000000';
const auth={authorization:'Bearer '+token,'content-type':'application/json'};
async function fixture(t,vars={},fetcher=()=>{throw Error('unexpected external call')}){
 const {DB,close}=createDB(':memory:');
 const server=makeServer({MCP_ACCESS_TOKEN:token,...vars},{DB,fetcher});
 server.listen(0,'127.0.0.1'); await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close();close()});
 return 'http://127.0.0.1:'+server.address().port;
}
const rpc=(base,method,params={},headers=auth)=>fetch(base+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
test('fail closed without strong access token',()=>assert.throws(()=>makeServer({MCP_ACCESS_TOKEN:'short'})));
test('MCP Bearer authentication and forged identity rejection; 3 tools listed',async t=>{
 const base=await fixture(t);
 assert.equal((await rpc(base,'tools/list',{}, {'content-type':'application/json','x-solar-verified-owner':'local-owner'})).status,401);
 assert.equal((await rpc(base,'tools/list',{}, {...auth,origin:'https://evil.invalid'})).status,403);
 const r=await (await rpc(base,'tools/list')).json();assert.equal(r.result.tools.length,3);
 assert.equal((await rpc(base,'initialize',{protocolVersion:'2025-11-25'})).status,200);
 assert.equal((await fetch(base+'/api/monitor')).status,401);
 const snap=await(await fetch(base+'/api/monitor',{headers:auth})).json();assert.equal(snap.models.length,36);assert.equal(snap.events.length,0);
});
test('web password login, cookie not allowed to dispatch MCP, assets protected',async t=>{
 const base=await fixture(t);
 assert.equal((await fetch(base+'/app.js')).status,404);
 const wrong=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token:'bad'}),redirect:'manual'});assert.equal(wrong.status,401);
 const r=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});assert.equal(r.status,303);
 const cookie=r.headers.get('set-cookie').split(';')[0];assert.ok(!cookie.includes(token));
 assert.equal((await fetch(base+'/monitor',{headers:{cookie}})).status,200);
 assert.equal((await fetch(base+'/app.js',{headers:{cookie}})).status,200);
 assert.equal((await fetch(base+'/api/monitor',{headers:{cookie}})).status,200);
 assert.equal((await rpc(base,'tools/list',{}, {'content-type':'application/json',cookie})).status,401);
});
test('disabled call recorded without outbound network; mock authorized call records one real dispatch',async t=>{
 const base=await fixture(t,{GEMINI_API_KEY:'mock-fake-key-00000',GEMINI_FREE_TIER_CONFIRMED:'true'},async()=>Response.json({candidates:[{content:{parts:[{text:'TEST_ONLY'}]}}],usageMetadata:{promptTokenCount:8,candidatesTokenCount:4}}));
 const blocked=await(await rpc(base,'tools/call',{name:'ask_model',arguments:{model:'doubao',prompt:'synthetic'}})).json();assert.equal(blocked.result.isError,true);
 const good=await(await rpc(base,'tools/call',{name:'ask_model',arguments:{model:'gemini',prompt:'synthetic'}})).json();assert.equal(good.result.isError,undefined);
 const d=await(await fetch(base+'/api/monitor',{headers:auth})).json();assert.equal(d.stats.calls,1);assert.equal(d.stats.blocked,1);assert.equal(d.stats.inputTokens,8);assert.ok(!JSON.stringify(d).includes('TEST_ONLY'));assert.ok(!JSON.stringify(d).includes('synthetic'));
});
test('stdio forwards client list to same server',async t=>{
 const base=await fixture(t);
 const child=spawn(process.execPath,['stdio.mjs'],{env:{...process.env,MCP_ACCESS_TOKEN:token,MCP_URL:base+'/mcp'},stdio:['pipe','pipe','pipe']});
 let output='';child.stdout.on('data',v=>output+=v);
 child.stdin.end(JSON.stringify({jsonrpc:'2.0',id:18,method:'tools/list'})+'\n');
 const [code]=await once(child,'exit');assert.equal(code,0);assert.equal(JSON.parse(output).result.tools.length,3);
});

test('quota endpoint requires owner and returns only safe allowance metadata, never inference',async t=>{
 let calls=0;const base=await fixture(t,{OPENROUTER_API_KEY:'test-synthetic-fake-key',OPENROUTER_EXPANDED_FREE_CONFIRMED:'true'},async(url,opts)=>{calls++;assert.equal(opts.method,'GET');return Response.json({data:{limit:0,limit_remaining:0,free_model_daily_requests:{used:2,limit:50,remaining:48},key:'test-synthetic-fake-key'}})});
 assert.equal((await fetch(base+'/api/quotas',{headers:{'x-solar-verified-owner':'local-owner'}})).status,401);assert.equal(calls,0);
 const login=await fetch(base+'/login',{method:'POST',body:new URLSearchParams({token}),redirect:'manual'});const cookie=login.headers.get('set-cookie').split(';')[0];
 const r=await fetch(base+'/api/quotas',{headers:{cookie}});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
 const q=await r.json();assert.equal(q.providers.find(p=>p.id==='openrouter').remaining,48);assert.equal(calls,1);assert.ok(!JSON.stringify(q).includes('test-synthetic-fake-key'));
});
