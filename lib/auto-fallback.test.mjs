import test from 'node:test';
import assert from 'node:assert/strict';
import {mcp} from './gemini-mcp.mjs';

async function call(args,status=429){
  const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'x'.repeat(30),
    CLOUDFLARE_FREE_TIER_CONFIRMED:'true',GROQ_API_KEY:'g'.repeat(25),GROQ_FREE_TIER_CONFIRMED:'true'};
  const calls=[];
  const req=new Request('https://example.org/mcp',{method:'POST',headers:{'x-solar-verified-owner':'1'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'auto',prompt:'hello',...args}}})});
  const result=await mcp(req,env,async(url,init)=>{
    calls.push([new URL(url).hostname,JSON.parse(init.body).messages.at(-1).content]);
    return calls.length===1?Response.json({error:'denied'},{status}):Response.json({choices:[{message:{content:'done'}}]});
  });
  return {calls,data:await result.json()};
}
test('auto only switches providers on explicit opt-in and quota refusal',async()=>{
  const {calls,data}=await call({fallback:true});
  assert.deepEqual(calls,[['api.cloudflare.com','hello'],['api.groq.com','hello']],JSON.stringify(data));
  assert.equal(JSON.parse(data.result.content[0].text).answer,'done');
  assert.equal((await call({})).calls.length,1);
  for(const status of [401,403,500])assert.equal((await call({fallback:true},status)).calls.length,1);
  assert.equal((await call({model:'gemini',fallback:true})).data.error.code,-32602);
  assert.equal((await call({fallback:'true'})).data.error.code,-32602);
});
