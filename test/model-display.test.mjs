import test from 'node:test';
import assert from 'node:assert/strict';
import {monitorModels} from '../lib/mcp-monitor.mjs';
import {displayModelName,displayEventModelName,displayTaskModelName} from '../web/model-display.mjs';
import {matchesModel,modelRowVM} from '../web/workspace-state.mjs';
import {tackleModels,tackleBackup} from '../lib/tacklekey.mjs';
import {hubModels} from '../lib/aihubmix.mjs';
const expected={gemini:'Gemini 3.5 Flash-Lite',gemini_helium:'Gemini Helium',gemini_hydrogen:'Gemini 4 Hydrogen',gemma_4:'Gemma 4 31B IT',gemma_26:'Gemma 4 26B A4B IT'};
test('actual configured default routes: exact generations, no invented Helium generation and no mutation',()=>{
 const rows=monitorModels({}), before=structuredClone(rows);
 for(const [tool,name] of Object.entries(expected))assert.equal(displayModelName(rows.find(m=>m.tool===tool)),name,tool);
 for(const m of rows)assert.ok(displayModelName(m).length);
 assert.deepEqual(rows,before);
 assert.ok(matchesModel(modelRowVM(rows.find(m=>m.tool==='gemini_hydrogen')),{query:'Gemini4'}));
 assert.ok(!matchesModel(modelRowVM(rows.find(m=>m.tool==='gemini_helium')),{query:'Gemini4'}));
 assert.ok(matchesModel(modelRowVM(rows.find(m=>m.tool==='gemini')),{query:'Gemini 3.5'}));
});
test('banner aliases only from explicit current model id, never route inference',()=>{
 for(const models of [{...tackleBackup,...tackleModels},hubModels])for(const [tool,name] of Object.entries(expected)){
  const raw=models[tool]; assert.ok(raw,tool);
  const model=typeof raw==='string'?raw:Array.isArray(raw)?raw.find(x=>typeof x==='string'&&/^(google\/)?gem(?:ini|ma)-/i.test(x)):raw.model;
  assert.ok(model,tool+': '+JSON.stringify(raw));
  assert.equal(displayModelName({tool,model}),name,tool);
 }
 assert.equal(displayModelName({tool:'gemini_hydrogen',model:'gemini-3.5-pro',label:'Google Gemini Hydrogen'}),'gemini-3.5-pro');
});
test('history and task preserve exact historical route/model/provider and original id',()=>{
 const rows=monitorModels({}), m=rows.find(m=>m.tool==='gemini_hydrogen');
 const e={tool:m.tool+'_ask',model:m.model,provider:m.provider};
 assert.equal(displayEventModelName(e,rows),expected[m.tool]);
 assert.equal(displayEventModelName({...e,tool:m.tool+'_probe'},rows),expected[m.tool]);
 assert.equal(displayEventModelName({...e,model:'gemini-3.5-pro'},rows),'gemini-3.5-pro');
 assert.equal(displayEventModelName({...e,provider:'Other API'},rows),m.model);
 assert.equal(displayTaskModelName({...e,route_id:m.tool},m),expected[m.tool]);
 assert.equal(displayTaskModelName({...e,route_id:m.tool,model:'prior-model'},m),'prior-model');
});
