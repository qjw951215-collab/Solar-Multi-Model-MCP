import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from './sqlite.mjs';
import {recordSFBalance,readSFBalance} from './sf-balance.mjs';
test('official console snapshot preserves displayed precision and marks stale each Beijing day',async t=>{
 const {DB,close}=createDB(':memory:');t.after(close);
 const env={DB},now=Date.parse('2026-12-28T18:30:00+08:00');
 assert.equal(await readSFBalance(env,now),null);
 assert.equal((await recordSFBalance(env,{balance:'12.3456…'},now)).ok,true);
 assert.deepEqual(await readSFBalance(env,now),{balance:'12.3456…',checkedAt:now,stale:false,source:'official_console_snapshot'});
 assert.equal((await readSFBalance(env,Date.parse('2026-12-29T00:00:00+08:00'))).stale,true);
 assert.equal((await recordSFBalance(env,{balance:'¥20'},now)).ok,false);
 assert.equal((await recordSFBalance(env,{balance:'20',token:'secret'},now)).ok,false);
 assert.equal((await readSFBalance(env,now)).balance,'12.3456…');
});
