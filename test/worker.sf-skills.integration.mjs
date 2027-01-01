// Actual local Worker OAuth + D1, every outbound request intercepted.
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
const origin='https://solar.example',owner='test-only-'+randomBytes(32).toString('hex');
const models={sf_ocr:"PaddlePaddle/PaddleOCR-VL-1.5",sf_transcribe:"FunAudioLLM/SenseVoiceSmall",sf_embed:"BAAI/bge-m3",sf_rerank:"BAAI/bge-reranker-v2-m3"};
const image={mime_type:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/c0AAAAASUVORK5CYII="};
const wav=Buffer.alloc(46);wav.write("RIFF",0);wav.writeUInt32LE(38,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(2,40);
const privateFixture='SYNTHETIC_NO_STORE_PAYLOAD';
let calls=0,gets=0,fail=false;
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],
 bindings:{MCP_ACCESS_TOKEN:owner,MCP_SETTINGS_ENCRYPTION_KEY:'a'.repeat(64),SOLAR_LOCAL_QUOTAS:'off',SOLAR_PAID_ONLY:'true',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_API_KEY:'sk-synthetic-test-only',},
 outboundService:async req=>{
  const u=new URL(req.url);assert.equal(u.hostname,'api.siliconflow.cn');
  if(req.method==='GET'){gets++;assert.equal(u.pathname,'/v1/models');assert.equal(req.headers.get('Authorization'),'Bearer sk-synthetic-test-only');const subtype=u.searchParams.get('sub_type');const id={chat:models.sf_ocr,'speech-to-text':models.sf_transcribe,embedding:models.sf_embed,reranker:models.sf_rerank}[subtype];assert.ok(id);return Response.json({data:[{id}]});}
  calls++;assert.equal(req.method,'POST');assert.equal(req.headers.get('Authorization'),'Bearer sk-synthetic-test-only');assert.match(req.headers.get('X-Trace-Id'),/^[0-9a-f-]{36}$/);
  if(fail)return new Response("synthetic error must not leak",{status:429});
  if(u.pathname==='/v1/audio/transcriptions'){const b=await req.formData();assert.equal(b.get('model'),models.sf_transcribe);assert.deepEqual(Buffer.from(await b.get('file').arrayBuffer()),wav);return Response.json({text:"synthetic ASR"});}
  const b=await req.json();
  if(u.pathname==='/v1/chat/completions'){assert.equal(b.model,models.sf_ocr);assert.equal(b.messages[0].content[0].image_url.url,'data:image/png;base64,'+image.data);assert.equal(b.max_tokens,undefined);return Response.json({model:b.model,choices:[{finish_reason:'stop',message:{content:"synthetic OCR"}}]})}
  if(u.pathname==='/v1/embeddings'){assert.equal(b.model,models.sf_embed);assert.deepEqual(b.input,[privateFixture]);return Response.json({object:"list",model:b.model,data:[{object:"embedding",index:0,embedding:Array(1024).fill(.1)}]})}
  if(u.pathname==='/v1/rerank'){assert.equal(b.model,models.sf_rerank);assert.equal(b.return_documents,false);assert.deepEqual(b.documents,[privateFixture]);return Response.json({results:[{index:0,relevance_score:.8,document:{text:privateFixture}}]})}
  assert.fail('Unexpected outbound endpoint');
 },serviceBindings:{ASSETS:async()=>new Response('synthetic')}}));
const r=(path,opts={})=>mf.dispatchFetch(origin+path,{redirect:'manual',...opts});
const post=(path,data,headers={})=>r(path,{method:'POST',body:new URLSearchParams(data),headers});
const json=(path,data,headers={})=>r(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
try{
 const db=await mf.getD1Database('DB');
 for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())for(const stmt of (await readFile('drizzle/'+f,'utf8')).replaceAll('--> statement-breakpoint','').replace(/^--[^\n]*\n/gm,'').split(';'))if(stmt.trim())await db.prepare(stmt).run();
 const reg=await json('/oauth/register',{client_name:'Synthetic skills fixture',redirect_uris:['https://client.example/callback'],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});
 assert.ok([200,201].includes(reg.status));const client=await reg.json(),verifier=randomBytes(32).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
 const q=new URLSearchParams({response_type:'code',client_id:client.client_id,redirect_uri:'https://client.example/callback',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:invoke offline_access',state:'test-state',resource:origin+'/mcp'});
 const page=await r('/authorize?'+q);assert.equal(page.status,200);const handle=(await page.text()).match(/name="handle" value="([^"]+)"/)?.[1],cookie=page.headers.get('set-cookie').split(';')[0];
 const approved=await post('/authorize',{handle,token:owner,decision:'approve'},{cookie});assert.equal(approved.status,200);const link=(await approved.text()).match(/<a rel="noreferrer" href="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,x)=>String.fromCharCode(Number(x))),code=new URL(link).searchParams.get('code');
 const exchange=await post('/oauth/token',{grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:'https://client.example/callback',resource:origin+'/mcp'});assert.equal(exchange.status,200);const tok=await exchange.json(),auth={Authorization:'Bearer '+tok.access_token};
 const rpc=(method,params={})=>json('/mcp',{jsonrpc:'2.0',id:1,method,params},auth);
 const tool=async(name,args)=>JSON.parse((await(await rpc('tools/call',{name,arguments:args})).json()).result.content[0].text);
 const defaultList=(await(await rpc('tools/list')).json()).result.tools;assert.equal(defaultList.some(t=>Object.hasOwn(models,t.name)),false);assert.equal(calls,0);
 const login=await post('/login',{token:owner},{Origin:origin});assert.equal(login.status,303);
 const ownerCookie=login.headers.get('set-cookie').split(';')[0],ownerAuth={cookie:ownerCookie,Origin:origin};
 const catalog=await post('/setup/sf-catalog',{confirm:'yes'},ownerAuth);assert.equal(catalog.status,200);
 const catalogHtml=await catalog.text();assert.match(catalogHtml,/确认并启用所选独立技能/);assert.doesNotMatch(catalogHtml,/sk-synthetic-test-only/);assert.equal(gets,4);
 const readHidden=name=>catalogHtml.match(new RegExp('name="'+name+'" value="([^"]+)"'))[1];
 const newForm=()=>{const f=new URLSearchParams({visible:readHidden('visible'),issued_at:readHidden('issued_at'),challenge:readHidden('challenge'),confirmed:'yes'});for(const m of Object.values(models))f.append('models',m);return f;};
 assert.equal((await post('/setup/sf-skills-confirm',Object.fromEntries(newForm()),{Origin:origin})).status,403);
 assert.equal((await post('/setup/sf-skills-confirm',Object.fromEntries(newForm()),{cookie:ownerCookie,Origin:'https://evil.example'})).status,403);
 const bogus=newForm();bogus.append('models','forged-paid-model');assert.equal((await r('/setup/sf-skills-confirm',{method:'POST',body:bogus,headers:ownerAuth})).status,400);assert.equal(gets,4);
 const confirmed=await r('/setup/sf-skills-confirm',{method:'POST',body:newForm(),headers:ownerAuth});assert.equal(confirmed.status,200,await confirmed.clone().text());assert.equal(gets,8);assert.equal(calls,0);
 const list=(await(await rpc('tools/list')).json()).result.tools;assert.deepEqual(list.filter(t=>Object.hasOwn(models,t.name)).map(t=>t.name),Object.keys(models));
 assert.equal((await r('/setup/sf-skills-confirm',{method:'POST',body:newForm(),headers:ownerAuth})).status,400);assert.equal(calls,0);

 const arg=(name,extra)=>({provider:"siliconflow",model:models[name],allow_external_data:true,...extra});
 const input={sf_ocr:{image},sf_transcribe:{audio:{mime_type:'audio/wav',data:wav.toString('base64')}},sf_embed:{input:[privateFixture]},sf_rerank:{query:'synthetic query',documents:[privateFixture]}};
 assert.equal((await json('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'sf_embed',arguments:arg('sf_embed',input.sf_embed)}},{'x-solar-verified-owner':'fake'})).status,401);
 for(const [name,extra] of Object.entries(input)){
  assert.equal((await tool(name,{...arg(name,extra),allow_external_data:false})).ok,false);
  const result=await tool(name,arg(name,extra));assert.equal(result.ok,true,JSON.stringify(result));assert.ok(!JSON.stringify(result).includes(privateFixture));
 }
 assert.equal(calls,4);
 fail=true;const result=await tool('sf_embed',arg('sf_embed',input.sf_embed));assert.equal(result.http_status,429);assert.equal(result.retry,false);assert.equal(calls,5);assert.doesNotMatch(JSON.stringify(result),/synthetic error/);
 // Neither input nor generated output is written into existing invocation storage.
 const rows=JSON.stringify((await db.prepare('SELECT * FROM mcp_invocations').all()).results);assert.doesNotMatch(rows,/SYNTHETIC_NO_STORE_PAYLOAD|synthetic OCR|synthetic ASR/);
 // The existing provider-settings workflow can replace the effective key,
 // but cannot reuse a prior account's specialty confirmation.
 const saved=await post('/setup/save',{provider:'siliconflow',action:'save',confirmed:'yes',paid:'yes',key:'sk-rotated-synthetic-test-only',token:owner},{cookie:ownerCookie,Origin:origin});assert.match(saved.headers.get('location'),/saved/);
 const changed=(await(await rpc('tools/list')).json()).result.tools;assert.equal(changed.some(t=>Object.hasOwn(models,t.name)),false);
 const denied=await tool('sf_embed',arg('sf_embed',input.sf_embed));assert.equal(denied.code,'SKILL_DISABLED_OR_PRICE_CONFIRMATION_STALE');assert.equal(calls,5);const before=gets;assert.equal((await r('/setup/sf-skills-confirm',{method:'POST',body:newForm(),headers:ownerAuth})).status,400);assert.equal(gets,before);assert.equal((await post('/setup/sf-skills-disable',{confirm:'yes'},{cookie:ownerCookie,Origin:'https://evil.example'})).status,403);assert.equal((await post('/setup/sf-skills-disable',{confirm:'yes'},ownerAuth)).status,200);assert.equal(gets,before);assert.equal(calls,5);
 console.log('PASS: authenticated actual local Worker MCP specialist tools, exact four endpoints, consent, one POST each, 429 no retry, no content persistence.');
}finally{await mf.dispose()}

// A missing DB binding (not just a missing table) must fail closed even if
// the old environment still carries a valid specialist confirmation.
const noDbKey='sk-synthetic-no-db-key';
let noDbOutbound=0;
const noDb=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],
 bindings:{MCP_ACCESS_TOKEN:owner,SOLAR_LOCAL_QUOTAS:'off',SOLAR_PAID_ONLY:'true',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_API_KEY:noDbKey,SOLAR_SF_SKILLS_CONFIRMED_MODELS:Object.values(models).join(','),SOLAR_SF_SKILLS_PRICE_CONFIRMED_AT:new Date().toISOString(),SOLAR_SF_SKILLS_KEY_SHA256:createHash('sha256').update(noDbKey).digest('hex')},
 outboundService:async()=>{noDbOutbound++;throw Error('No-DB fixture must not dispatch')},serviceBindings:{ASSETS:async()=>new Response('synthetic')}}));
const n=(path,opts={})=>noDb.dispatchFetch(origin+path,{redirect:'manual',...opts});
const np=(path,data,headers={})=>n(path,{method:'POST',body:new URLSearchParams(data),headers});
const nj=(path,data,headers={})=>n(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
try{
 const reg=await nj('/oauth/register',{client_name:'Synthetic no-DB fixture',redirect_uris:['https://client.example/callback'],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});assert.ok([200,201].includes(reg.status));
 const client=await reg.json(),verifier=randomBytes(32).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
 const q=new URLSearchParams({response_type:'code',client_id:client.client_id,redirect_uri:'https://client.example/callback',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:invoke offline_access',state:'test-state',resource:origin+'/mcp'});
 const page=await n('/authorize?'+q);assert.equal(page.status,200);
 const handle=(await page.text()).match(/name="handle" value="([^"]+)"/)?.[1],cookie=page.headers.get('set-cookie').split(';')[0];
 const approved=await np('/authorize',{handle,token:owner,decision:'approve'},{cookie});assert.equal(approved.status,200);
 const link=(await approved.text()).match(/<a rel="noreferrer" href="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,x)=>String.fromCharCode(Number(x))),code=new URL(link).searchParams.get('code');
 const exchange=await np('/oauth/token',{grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:'https://client.example/callback',resource:origin+'/mcp'});assert.equal(exchange.status,200);const tok=await exchange.json(),auth={Authorization:'Bearer '+tok.access_token};
 const rpc=(method,params={})=>nj('/mcp',{jsonrpc:'2.0',id:1,method,params},auth);
 const list=(await(await rpc('tools/list')).json()).result.tools;
 assert.equal(list.some(x=>Object.hasOwn(models,x.name)),false);assert.ok(list.some(x=>x.name==='ask_model')&&list.some(x=>x.name==='models_status'));
 for(const [name,model] of Object.entries(models)){
  const raw=await(await rpc('tools/call',{name,arguments:{provider:'siliconflow',model,allow_external_data:true,input:['synthetic']}})).json();
  assert.equal(JSON.parse(raw.result.content[0].text).code,'SKILL_DISABLED_OR_PRICE_CONFIRMATION_STALE');
 }
 assert.equal(noDbOutbound,0);
 console.log('PASS: actual Worker without DB hides and rejects all four despite old valid confirmation, legacy tool discovery unchanged, zero outbound.');
}finally{await noDb.dispose()}
