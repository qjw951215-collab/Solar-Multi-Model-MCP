import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {refreshOfficialBalances} from './official-balance-sync.mjs';
import {readOfficialQuotaSnapshots,recordOfficialQuotaSnapshot} from './official-quota-snapshots.mjs';
import {monitoredMcp,quotaSnapshot} from './mcp-monitor.mjs';

const fixture=()=>{
 const db=createDB(':memory:');
 return {...db,env:{DB:db.DB,SOLAR_AIHUBMIX_BALANCE_SYNC:'true',AIHUBMIX_MANAGEMENT_KEY:'test-management-only-key',MCP_ENABLED_TIERS:'all'}};
};
const response=()=>Response.json({success:true,data:{quota:499999,used_quota:1,user:'private-user',password:'never-store'}});
const req=(path='/mcp')=>new Request('https://local.invalid'+path,path.startsWith('/mcp')?{method:'POST',headers:{'x-solar-verified-owner':'test'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_model',arguments:{model:'gemini',prompt:'private'}}})}:{headers:{'x-solar-verified-owner':'test'}});
test('official account balance opt-in, exact currency, no private response fields, atomic throttling',async()=>{
 const {env,close}=fixture();
 try{
  let n=0;
  const mock=async(url,init)=>{n++;assert.equal(url,'https://aihubmix.com/api/user/self');assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,env.AIHUBMIX_MANAGEMENT_KEY);return response()};
  const now=Date.now();
  await refreshOfficialBalances({...env,SOLAR_AIHUBMIX_BALANCE_SYNC:'false'},['aihubmix'],mock,now);
  await refreshOfficialBalances({...env,AIHUBMIX_MANAGEMENT_KEY:undefined,AIHUBMIX_API_KEY:'inference-only-key'},['aihubmix'],mock,now);
  await refreshOfficialBalances(env,['siliconflow','tacklekey'],mock,now);
  assert.equal(n,0);
  await Promise.all([refreshOfficialBalances(env,['aihubmix','aihubmix'],mock,now),refreshOfficialBalances(env,['aihubmix'],mock,now)]);
  assert.equal(n,1);
  const saved=(await readOfficialQuotaSnapshots(env)).aihubmix;
  assert.equal(saved.source,'official_api');
  assert.deepEqual(saved.rows,[{label:'总可用余额',value:'$0.999998'},{label:'账户累计使用',value:'$0.000002'}]);
  assert.doesNotMatch(JSON.stringify(saved),/private-user|never-store|test-management/);
 }finally{close()}
});
test('HTTP failures, invalid quota/key quota, and response errors preserve last good snapshot',async()=>{
 const {env,close}=fixture();
 try{
  const old=Date.now()-1000;
  await recordOfficialQuotaSnapshot(env,{provider:'aihubmix',source:'official_console',rows:[{label:'总可用余额',value:'$1.00'}]},old);
  const bad=[()=>new Response('secret',{status:401}),()=>Response.json({success:false,data:{quota:0}}),()=>Response.json({success:true,data:{total_available:42}}),()=>Response.json({success:true,data:{quota:-1}}),()=>Response.json({success:true,data:{quota:'0'}}),()=>{throw Error('secret')}];
  for(let i=0;i<bad.length;i++)await refreshOfficialBalances(env,['aihubmix'],bad[i],Date.now()+i*10001);
  assert.deepEqual((await readOfficialQuotaSnapshots(env)).aihubmix.rows,[{label:'总可用余额',value:'$1.00'}]);
 }finally{close()}
});
test('monitor background only after dispatched provider, not precheck, and no response delay',async()=>{
 const {env,close}=fixture();let release;
 try{
  const gate=new Promise(r=>release=r),jobs=[];let reads=0,posts=0;
  const mock=async(url,init)=>{
   if(init.method==='GET'&&url.endsWith('/api/user/self')){reads++;await gate;return response()}
   if(init.method==='POST'){posts++;return new Response('billable failure',{status:502})}
   throw Error('precheck rejected');
  };
  const handler=async(_r,_e,_f,wrap)=>wrap({id:'gemini'},async f=>{
   await f('https://aihubmix.com/v1/chat/completions',{method:'POST'});
   return Response.json({result:{isError:true}});
  });
  const res=await monitoredMcp(req(),env,mock,handler,'other',p=>jobs.push(p));
  assert.equal((await res.json()).result.isError,true);
  assert.equal(posts,1);assert.equal(jobs.length,1);
  release();await Promise.all(jobs);assert.equal(reads,1);
  assert.equal((await readOfficialQuotaSnapshots(env)).aihubmix.rows[0].value,'$0.999998');
  await monitoredMcp(req(),env,mock,async(_r,_e,_f,wrap)=>wrap({id:'gemini'},async f=>{try{await f('https://aihubmix.com/api/v1/models',{method:'GET'})}catch{}return Response.json({result:{isError:true}})}),'other',p=>jobs.push(p));
  assert.equal(jobs.length,1);
 }finally{release?.();close()}
});
test('authenticated full quota read refreshes official snapshot; quick read does not',async()=>{
 const {env,close}=fixture();
 try{
  let reads=0;const mock=async(url,init)=>{assert.equal(url,'https://aihubmix.com/api/user/self');assert.equal(init.method,'GET');reads++;return response()};
  await quotaSnapshot(req('/api/quotas?view=quick'),env,mock);assert.equal(reads,0);
  await quotaSnapshot(new Request('https://local.invalid/api/quotas'),env,mock);assert.equal(reads,0);
  const body=await(await quotaSnapshot(req('/api/quotas'),env,mock)).json();
  assert.equal(reads,1);
  assert.equal(body.providers.find(p=>p.id==='aihubmix').officialSnapshot.rows[0].value,'$0.999998');
 }finally{close()}
});

test('TackleKey account quota distinct from token quota; published CNY conversion only',async()=>{
 const {env,close}=fixture();
 try{
  const t={...env,SOLAR_TACKLEKEY_BALANCE_SYNC:'true',TACKLEKEY_API_KEY:'test-tackle-key'};
  const status={quota_display_type:'CNY',display_in_currency:true,quota_per_unit:500000,usd_exchange_rate:7.3};
  const mock=(data,s=status)=>async(url,init)=>{
   assert.equal(init.method,'GET');assert.equal(init.redirect,'error');
   if(url==='https://api.tacklekey.com/api/status'){assert.equal(init.headers,undefined);return Response.json({success:true,data:s})}
   assert.equal(url,'https://api.tacklekey.com/api/usage/token/');
   assert.equal(init.headers.Authorization,'Bearer '+t.TACKLEKEY_API_KEY);
   return Response.json({code:true,data});
  };
  const now=Date.now();
  await refreshOfficialBalances(t,['tacklekey'],mock({total_available:500000,user_quota:{total_available:750000}}),now);
  const saved=(await readOfficialQuotaSnapshots(t)).tacklekey;
  assert.equal(saved.rows[0].value,'¥10.95');
  await refreshOfficialBalances(t,['tacklekey'],mock({total_available:500000}),now+10001);
  await refreshOfficialBalances(t,['tacklekey'],mock({user_quota:{total_available:0}},{...status,usd_exchange_rate:null}),now+20002);
  await refreshOfficialBalances(t,['tacklekey'],mock({user_quota:{total_available:0}},{...status,quota_display_type:'USD'}),now+30003);
  assert.deepEqual((await readOfficialQuotaSnapshots(t)).tacklekey,saved);
 }finally{close()}
});

test("rapid completions coalesce into one bounded trailing account read", async()=>{
 const {env,close}=fixture();
 try{
  let calls=0,waits=0,release;
  const mock=async()=>{calls++;return Response.json({success:true,data:{quota:500000-calls}})};
  const first=Date.now();
  await refreshOfficialBalances(env,['aihubmix'],mock,first);
  assert.equal(calls,1);
  const gate=new Promise(r=>release=r),options={trailing:true,clock:()=>first+10025,sleep:async ms=>{waits++;assert.ok(ms>0&&ms<=10025);await gate}};
  const second=refreshOfficialBalances(env,['aihubmix'],mock,first+1,options);
  const third=refreshOfficialBalances(env,['aihubmix'],mock,first+2,options);
  while(waits<2)await new Promise(r=>setTimeout(r,1));
  assert.equal(calls,1);release();await Promise.all([second,third]);
  assert.equal(calls,2);assert.equal((await readOfficialQuotaSnapshots(env)).aihubmix.rows[0].value,'$0.999996');
 }finally{close()}
});
