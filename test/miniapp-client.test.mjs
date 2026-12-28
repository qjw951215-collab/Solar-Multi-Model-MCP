import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const path=new URL('../miniprogram/utils/view.js',import.meta.url);
const {beijing,countdown,overviewView,quotaRows}=require(path.pathname);
test('native client keeps Beijing schedule and verified values without guessing',()=>{
 assert.equal(beijing(Date.parse('2026-12-28T17:00:00Z')),'12/29 01:00');
 assert.equal(countdown(6*3600000+3600),'06:00:04');
 const q=quotaRows({serverTime:1000,providers:[{id:'amd',state:'live',remaining:5,limit:5,metric:{value:'5 点'},resetPlan:{nextAt:61000}},{id:'unknown',state:'console',metric:{value:'余额未知'}}]});
 assert.equal(q[0].timer,'00:01:00');assert.equal(q[1].primary,'余额未知');assert.equal(q[1].timer,null);
 const o=overviewView({models:[{tool:'a',ownerEnabled:true,enabledByTier:true,state:'ready',provider:'A'},{tool:'b',ownerEnabled:false,enabledByTier:true,state:'disabled_by_owner',provider:'B'}],events:[]});assert.equal(o.enabled.length,1);assert.equal(o.ready.length,1);assert.equal(o.providerCount,1);
});
test('native client persists only scoped view token and restores it for read requests',async()=>{
 const config=require('../miniprogram/config.js');config.origin='https://solar.example';
 const client=require('../miniprogram/utils/client.js');let saved,request;
 globalThis.wx={getStorageSync:()=>saved,setStorageSync:(k,t)=>{assert.equal(k,client.TOKEN_KEY);saved=t},removeStorageSync:()=>{saved=undefined},request:o=>{request=o;o.success({statusCode:200,data:{ok:true}})}};
 try{
  assert.throws(()=>client.save('owner-pass-or-api-key'));
  const token='solar-view-'+'a'.repeat(64);
  client.save(token);assert.equal(client.stored(),token);
  await client.request('overview');assert.equal(request.url,'https://solar.example/api/miniapp/overview');assert.equal(request.header.Authorization,'Bearer '+token);
  client.clear();assert.equal(client.stored(),'');await client.request('pair','POST',{code:'a'.repeat(48)},'');assert.equal(request.header.Authorization,undefined);
 }finally{delete globalThis.wx;config.origin='';}
});
