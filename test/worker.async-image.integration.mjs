// Actual local Cloudflare Worker + Durable Workflow + D1 via Miniflare.
// Every outbound call is intercepted; no live provider or account.
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
const origin='https://solar.example',owner='test-only-'+randomBytes(32).toString('hex');
const fixture={request_id:'worker-image-fixture-123456',provider:'siliconflow',model:'sensenova/SenseNova-U1.6-8B-MoT',prompt:'synthetic image Worker mock',allow_paid:true,accept_ephemeral_storage:true};
const resultUrl='https://example.com/worker-image-fixture.png?token=synthetic-url-token';
let calls=0,release;const gate=new Promise(r=>release=r);
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],workflows:{SOLAR_MODEL_JOBS:{name:'solar-model-jobs-image-fixture',className:'SolarModelJob'}},
 bindings:{MCP_ACCESS_TOKEN:owner,SOLAR_ASYNC_JOBS:'true',SOLAR_ASYNC_ENCRYPTION_KEY:'b'.repeat(64),MCP_SETTINGS_ENCRYPTION_KEY:'a'.repeat(64),SOLAR_LOCAL_QUOTAS:'off',SOLAR_PAID_ONLY:'true',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true',SILICONFLOW_API_KEY:'sk-synthetic-test-only'},
 outboundService:async req=>{const u=new URL(req.url);assert.equal(u.hostname,'api.siliconflow.cn');if(req.method==='GET')return Response.json({});assert.equal(u.pathname,'/v1/images/generations');assert.equal(req.method,'POST');const b=await req.json();assert.equal(b.model,fixture.model);assert.equal(b.prompt,fixture.prompt);calls++;await gate;return Response.json({images:[{url:resultUrl}]})},serviceBindings:{ASSETS:async()=>new Response('synthetic')}}));
const r=(path,opts={})=>mf.dispatchFetch(origin+path,{redirect:'manual',...opts});
const post=(path,data,headers={})=>r(path,{method:'POST',body:new URLSearchParams(data),headers});
const json=(path,data,headers={})=>r(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
const wait=async(fn,p)=>{for(let i=0;i<150;i++){const v=await fn();if(p(v))return v;await new Promise(r=>setTimeout(r,100))}throw Error('Worker job failed to settle')};
try{
 const db=await mf.getD1Database('DB');
 for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())for(const stmt of (await readFile('drizzle/'+f,'utf8')).replaceAll('--> statement-breakpoint','').replace(/^--[^\n]*\n/gm,'').split(';'))if(stmt.trim())await db.prepare(stmt).run();
 const reg=await json('/oauth/register',{client_name:'Synthetic image fixture',redirect_uris:['https://client.example/callback'],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});
 assert.ok([200,201].includes(reg.status),await reg.clone().text());const client=await reg.json(),verifier=randomBytes(32).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
 const q=new URLSearchParams({response_type:'code',client_id:client.client_id,redirect_uri:'https://client.example/callback',code_challenge:challenge,code_challenge_method:'S256',scope:'mcp:invoke offline_access',state:'test-state',resource:origin+'/mcp'});
 const page=await r('/authorize?'+q);assert.equal(page.status,200);const handle=(await page.text()).match(/name="handle" value="([^"]+)"/)?.[1],cookie=page.headers.get('set-cookie').split(';')[0];
 const approved=await post('/authorize',{handle,token:owner,decision:'approve'},{cookie});assert.equal(approved.status,200,await approved.clone().text());const link=(await approved.text()).match(/<a rel="noreferrer" href="([^"]+)"/)[1].replace(/&#(\d+);/g,(_,x)=>String.fromCharCode(Number(x))),code=new URL(link).searchParams.get('code');
 const exchange=await post('/oauth/token',{grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:'https://client.example/callback',resource:origin+'/mcp'});assert.equal(exchange.status,200,await exchange.clone().text());const tok=await exchange.json(),auth={Authorization:'Bearer '+tok.access_token};
 const rpc=(method,params={})=>json('/mcp',{jsonrpc:'2.0',id:1,method,params},auth);
 const tool=async(name,args)=>{const data=await(await rpc('tools/call',{name,arguments:args})).json();return data.error??JSON.parse(data.result.content[0].text)};
 const list=(await(await rpc('tools/list')).json()).result.tools;assert.ok(list.some(t=>t.name==='submit_image_job'));const info=await tool('models_status',{include_tools:true});assert.deepEqual(info.service_tools.tools,list.map(t=>t.name));assert.equal(info.service_tools.image_job,true);
 assert.ok((await tool('submit_image_job',{...fixture,allow_paid:false})).error);
 assert.equal(calls,0);
 const a=await tool('submit_image_job',fixture);assert.ok(a.accepted,JSON.stringify(a));await wait(async()=>calls,x=>x===1);assert.equal((await tool('model_job_status',{job_id:a.job_id})).state,'running');assert.equal((await tool('submit_image_job',fixture)).job_id,a.job_id);
 release();const done=await wait(()=>tool('model_job_status',{job_id:a.job_id}),x=>x.terminal);assert.equal(done.state,'completed',JSON.stringify(done));
 const status=await tool('model_job_status',{request_id:fixture.request_id});assert.equal(status.job_id,a.job_id);assert.equal(status.state,'completed');const result=await tool('model_job_result',{request_id:fixture.request_id});assert.equal(JSON.parse(result.result.content[0].text).images[0].url,resultUrl);assert.equal(calls,1);
 const sealed=JSON.stringify((await db.prepare('SELECT * FROM solar_async_payloads').all()).results);assert.ok(!sealed.includes(resultUrl)&&!sealed.includes(fixture.prompt));
 console.log('PASS: real local Worker OAuth + Workflow + D1 async image job returns before mock response, idempotent single dispatch, encrypted result without live provider.');
}finally{release();await mf.dispose()}
