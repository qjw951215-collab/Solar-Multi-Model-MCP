import test from 'node:test';
import assert from 'node:assert/strict';
import {modelGroups,orbitPrimary,orbitVisible} from './orbit-primary.mjs';
const row=(tool,ownerEnabled=true,state='ready',provider='Other')=>({tool,ownerEnabled,state,provider,tier:'experimental'});
test('all enabled models are primary, including unavailable; SiliconFlow first, off returns to backup',()=>{
 const sf=row('sf_deepseek',true,'cooldown','SiliconFlow'),a=row('cf_llama_33'),b=row('gemini',false);
 const rows=[a,b,sf];
 assert.deepEqual(modelGroups(rows),{primary:[sf,a],backup:[b]});
 assert.deepEqual(orbitPrimary(rows.map(x=>x===sf?{...x,ownerEnabled:false}:x)),[a]);
 assert.equal(sf.tier,'experimental');
});
test('all primary planets are reachable in pages and current activity is included only once',()=>{
 const rows=Array.from({length:44},(_,i)=>row('m'+i,i<41));
 const primary=orbitPrimary(rows),active=rows[43],recent=rows[33];
 const pages=Array.from({length:6},(_,i)=>orbitVisible(primary,[active],recent,8,i)).flat();
 assert.equal(primary.length,41);assert.equal(pages.length,42);assert.equal(new Set(pages).size,42);
 assert.equal(pages[0],active);assert.ok(pages.includes(rows[0]));assert.ok(!pages.includes(rows[42]));
});
