import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {readOfficialQuotaSnapshots,recordOfficialQuotaSnapshot} from './official-quota-snapshots.mjs';
test('official snapshot persists checked date, source and rows; stale next Beijing day; invalid data never overwrites',async t=>{
 const env=createDB(':memory:');t.after(()=>env.close());
 const now=Date.parse('2026-04-01T15:59:00Z');
 const sample={provider:'groq',source:'official_console',rows:[{label:'官方日上限',value:'100 次'},{label:'剩余',value:'官方未公布'}]};
 assert.equal((await recordOfficialQuotaSnapshot(env,sample,now)).ok,true);
 const before=(await readOfficialQuotaSnapshots(env,now)).groq;
 assert.equal(before.stale,false);assert.deepEqual(before.rows,sample.rows);
 assert.equal((await readOfficialQuotaSnapshots(env,now+60000)).groq.stale,true);
 for(const invalid of [{...sample,provider:'unexpected'},{...sample,source:'estimate'},{...sample,rows:[{label:'密钥',value:'sk-examplesecret'}]},{...sample,rows:[{label:'email',value:'user@example.invalid'}]},{...sample,rows:[]}]){
  assert.equal((await recordOfficialQuotaSnapshot(env,invalid,now+60000)).ok,false);
 }
 assert.deepEqual((await readOfficialQuotaSnapshots(env,now)).groq,before);
 const next={...sample,rows:[{label:'官方日上限',value:'120 次'}]};
 assert.equal((await recordOfficialQuotaSnapshot(env,next,now+60000)).ok,true);
 assert.equal((await readOfficialQuotaSnapshots(env,now+60000)).groq.rows[0].value,'120 次');
});
