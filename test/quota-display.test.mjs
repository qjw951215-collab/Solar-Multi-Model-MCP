import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quotaPresentation,quotaOrder} from '../web/quota-display.mjs';
const t=Date.parse('2026-12-29T02:00:00Z');
const snapshot=(rows,stale=false)=>({source:'official_console',checkedAt:t,stale,rows});
const q=(rows,stale=false)=>({id:'future',state:'console',officialSnapshot:snapshot(rows,stale)});
test('all present and future providers display exact verified monetary balances without conversion',()=>{
 for(const [label,input,value,qualifier] of [['总可用余额','$3.25（官网两位小数显示）','$3.25','官网两位小数显示'],['账户可用余额','¥27.65（官网显示精度）','¥27.65','官网显示精度'],['Current Balance','USD 12.34','USD 12.34',null]]){
  const p=quotaPresentation(q([{label:'总消耗',value:'¥0.0042'},{label,value:input}]),t);
  assert.equal(p.kind,'balance');assert.equal(p.value,value);assert.equal(p.qualifier,qualifier);
  assert.equal(p.status,'今日已核对');assert.equal(p.checkedAt,t);assert.equal(p.primaryIndex,1);
 }
});
test('explicit official remaining is prioritized over cap; stale data stays marked',()=>{
 const p=quotaPresentation(q([{label:'每日上限',value:'100 次'},{label:'实际剩余',value:'8 次'}],true),t);
 assert.equal(p.value,'8 次');assert.equal(p.kind,'remaining');assert.match(p.status,/今日待更新/);
 const live=quotaPresentation({...q([{label:'剩余',value:'3 点'}],true),state:'live',remaining:0,limit:5,unit:'points'},t);
 assert.equal(live.kind,'live');assert.equal(live.value,'0 点');assert.equal(live.source,'官方 API');
});
test('no inferred remaining: confirmed upper limits, RPM and key initial limits distinguished',()=>{
 const p=quotaPresentation({id:'cloudflare',state:'limit_only',limit:10000,unit:'neurons'},t);
 assert.equal(p.value,'10,000 Neurons');assert.match(p.label,/实际剩余未知/);
 const rate=quotaPresentation(q([{label:'最高 RPM',value:'40 RPM'}]),t);
 assert.equal(rate.kind,'rate');assert.equal(rate.value,'40 RPM');
 const unknown=quotaPresentation(q([{label:'账户可用余额',value:'官方未展示'},{label:'Solar-MCP 密钥初始限额',value:'¥10'},{label:'总消耗',value:'¥2'}]),t);
 assert.equal(unknown.kind,'unknown');assert.equal(unknown.value,'余额未知');
 assert.equal(quotaPresentation({state:'unprotected',remaining:50},t).value,'需核对');
});
test('generic sort favors monetary balances yet preserves every provider',()=>{
 const a={id:'new',state:'console',officialSnapshot:snapshot([{label:'总可用余额',value:'¥2.00'}])};
 const list=quotaOrder([{id:'nim',state:'console'},a,{id:'siliconflow',state:'console'},{id:'amd',state:'live',remaining:1,unit:'points'}],t);
 assert.deepEqual(list.map(x=>x.id),['siliconflow','new','amd','nim']);
});
