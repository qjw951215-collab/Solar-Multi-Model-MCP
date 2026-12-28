import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {monitorModels} from '../lib/mcp-monitor.mjs';
import {providerQuotas} from '../lib/quotas.mjs';
import {dashboardBootstrap} from '../lib/web-assets.mjs';
const run=promisify(execFile);
// Synthetic metadata only. All browser requests stay on the loopback fixture.
test('responsive Solar pages, keyboard dialog, provider filters and history paging',async t=>{
 const chrome=process.env.CHROME_BIN||'google-chrome';
 try{await run(chrome,['--version'])}catch{return t.skip('Chrome unavailable')}
 const dir=await mkdtemp(join(tmpdir(),'solar-ui-'));
 const models=monitorModels({MCP_ENABLED_TIERS:'all',SOLAR_SF_PRIORITY:'paid',SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true',DB:{}}).map(m=>({...m,configured:true,state:'ready',health:{last_status:'ok'},budget:{calls:15,tokens:2345,usageOnly:true}}));
 assert.equal(models.length,44);assert.equal(models.some(m=>m.tool==='deepseek'),false);
 const now=Date.now(),events=models.map((m,i)=>({id:'test'+i,tool:m.tool+'_ask',provider:m.provider,model:m.model,state:'success',started_at:now-30000-i*1000,updated_at:now-i*1000,dispatched:1,duration_ms:230,input_tokens:128,output_tokens:31}));
 events[1].state='error';events[1].error_code='HTTP_429';
 const active={...events[0],id:'active',state:'running',client_family:'chatgpt',started_at:now-300,updated_at:now,duration_ms:null};
 const snapshot={events,latest:events,activeEvents:[active],serverTime:now,models,stats:{calls:207,success:192,errors:15,inputTokens:80310,outputTokens:11528,inputReported:1,outputReported:1},historyIncluded:true,settings:{legacyTools:false,siri:{mode:'auto',primary:null,reviewers:[]}},sfBalance:{balance:'12.3456…',checkedAt:now,stale:false,source:'official_console_snapshot'},siliconflow:{dailyCost:.002,monthlyCost:.027,unlimited:true,pending:0,models:[{name:'Example',cost:.027,calls:2}]}};
 snapshot.todayStats={...snapshot.stats};snapshot.failureStats={count:2,since:now-3600000,dayStart:now-3600000,nextReset:now+82800000};
 const quotas={providers:(await providerQuotas({})).map(q=>["amd","cloudflare","openrouter","orcarouter","google","groq","siliconflow","nim"].includes(q.id)?{...q,state:"console"}:q),serverTime:Date.parse("2026-12-28T13:10:00Z")};
 quotas.providers.find(q=>q.id==="siliconflow").billingMode="paid";
 const groqQuota=quotas.providers.find(q=>q.id==="groq");groqQuota.officialSnapshot={source:"official_console",checkedAt:quotas.serverTime,stale:true,rows:[{label:"日上限",value:"100 次"}]};
 quotas.providers.push({id:"test_future_provider",provider:"Future API",billingMode:"paid",url:"https://example.invalid/console",note:"Synthetic provider",state:"console",officialSnapshotWritable:true,officialSnapshot:{source:"official_console",checkedAt:quotas.serverTime,stale:false,rows:[{label:"账户可用余额",value:"¥27.65（显示精度）"},{label:"总消耗",value:"¥0.0042"}]}});
 quotas.providers.push({id:"test_future_free",provider:"Future Free API",billingMode:"free",url:"https://example.invalid/free",note:"Synthetic free provider",state:"limit_only",limit:500,unit:"requests",officialSnapshotWritable:false});
 const [js,css]=await Promise.all(['js','css'].map(ext=>readFile(new URL('../dist/app.'+ext,import.meta.url))));
 const frame='<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><div id="root"></div><script>window.onerror=m=>window.failure=m;const transport=window.fetch.bind(window);window.fetch=(url,opts)=>{if(window.holdQuota&&String(url)==="/api/quotas"){window.quotaStarted=true;return new Promise((resolve,reject)=>{window.releaseQuota=()=>transport(url,opts).then(resolve,reject);opts.signal?.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")),{once:true})})}if(window.holdLive&&String(url).includes("view=live")){window.liveStarted=true;return new Promise((resolve,reject)=>{const signal=opts?.signal;if(!signal){window.liveMissingSignal=true;return}const stop=()=>{window.liveAborted=true;reject(new DOMException("Aborted","AbortError"))};if(signal.aborted)stop();else signal.addEventListener("abort",stop,{once:true})})}return transport(url,opts)}</script><script>'+dashboardBootstrap+'</script><script type="module" src="/app.js"></script>';
 const harness=`<!doctype html><meta charset="utf-8"><body><pre id="result">loading</pre><script>
 localStorage.setItem('solar-theme','dark');
 const wait=()=>new Promise(r=>setTimeout(r,80));
 async function check(w){
  const el=document.createElement('iframe');el.width=w;el.height=844;el.src='/monitor';document.body.append(el);
  const d=()=>el.contentDocument,one=q=>d().querySelector(q),all=q=>[...d().querySelectorAll(q)];
  for(let i=0;i<35&&!one('.call');i++)await wait();
  const verify=tag=>{
   if(d().documentElement.scrollWidth>w+1)throw Error(tag+' page overflow '+w);
   for(const n of all('header,section,article,.model-row,.orbit-head,summary,.call,.navigation,.metrics,.hero-head h1,.settings-card,.model-list,.tag,.quota-reset-row,.quota-reset-value,.paid-quota-row,.paid-quota-list')){
    if(n.offsetWidth&&n.scrollWidth>n.clientWidth+2)throw Error(tag+' '+w+' overflow '+n.tagName+' '+n.className+' parent='+n.parentElement.className+' '+n.scrollWidth+'/'+n.clientWidth+' '+n.outerHTML.slice(0,180));
   }
  };
  if(one('.quota-reset-card')||one('.planet')||one('.topology').open||one('.spend')||!one('.sf-balance')||!one('.sf-balance').innerText.includes('12.3456')||!one('.focus-stream .call').innerText.includes('调用中')||!one('.focus-stream .call').innerText.includes('GPT'))throw Error('overview '+w+' '+d().body.innerText.slice(0,160)+' '+(el.contentWindow.failure||''));
  if(!one('.brand-badge img'))throw Error('brand marks not rendered');
  if(w===390){
   const badge=one('.brand-badge');const picture=badge.querySelector('img');picture.dispatchEvent(new Event('error'));
   for(let j=0;j<35&&!badge.querySelector('img[src^="data:image/"]');j++)await wait();
   if(!badge.querySelector('img[src^="data:image/"]'))throw Error('weak-network logo fallback did not recover');
  }
  if(el.contentWindow.performance.getEntriesByType("resource").filter(r=>r.name.includes("/api/monitor?view=summary")).length!==1)throw Error("bootstrap request not reused");
  if(d().documentElement.dataset.theme!=='auto'||el.contentWindow.localStorage.getItem('solar-theme'))throw Error('theme override');
  const bg=el.contentWindow.getComputedStyle(d().body).backgroundColor;const prefersDark=el.contentWindow.matchMedia('(prefers-color-scheme: dark)').matches;if(location.search.includes('dark=1')&&!prefersDark)throw Error('dark system emulation unavailable');if(bg!==(prefersDark?'rgb(13, 16, 22)':'rgb(244, 246, 249)'))throw Error('theme '+bg);
  if(!one('.ds-page-heading')||!one('.focus-metrics')||!one('.ds-failure-reset')||!one('.ds-overview-balance'))throw Error('SolarOS shared overview');
  if(w===390){el.contentWindow.confirm=()=>true;one('.ds-failure-reset button').click();for(let j=0;j<35&&!d().body.innerText.includes('统计已清零');j++)await wait();if(!d().body.innerText.includes('统计已清零'))throw Error('failure reset UI');}
  if(w===390){
    const win=el.contentWindow;win.holdLive=true;
    all('nav button')[1].click();await wait();all('nav button')[0].click();
    for(let j=0;j<35&&!win.liveStarted;j++)await wait();
    if(!win.liveStarted||win.liveMissingSignal)throw Error('live request not abortable');
    one('[aria-label="刷新数据"]').click();
    for(let j=0;j<35&&!win.liveAborted;j++)await wait();
    if(!win.liveAborted)throw Error('foreground refresh blocked behind live request');
    win.holdLive=false;await wait();
    if(one('.alert[role="alert"]'))throw Error('intentional request abort presented as failure');
  }
  verify('home');one('.topology').open=true;for(let j=0;j<35&&!one('.planet');j++)await wait();if(!one('.vector-brand image'))throw Error('lazy topology brand');one('.planet').dispatchEvent(new MouseEvent('click',{bubbles:true}));await wait();
  if(!one('dialog[open]'))throw Error('dialog');one('.selected-head button').click();await wait();
  for(const i of [1,2,3,4,5]){
   if(w===390&&i===3)el.contentWindow.holdQuota=true;
   (i===5?one('.settings-link'):all('nav button')[i]).click();await wait();
   if(i===1){
    if(!one('[aria-label="主力模型"]')||!one('[aria-label="备选模型"]'))throw Error('groups');
    if(w===390){
     const model=all('.model-row').find(n=>n.innerText.includes('OSS 20B'));if(!model)throw Error('switch target');
     model.querySelector('[role="switch"]').click();for(let i=0;i<35&&!one('[aria-label="备选模型"]').innerText.includes('OSS 20B');i++)await wait();
     if(!one('[aria-label="备选模型"]').innerText.includes('OSS 20B'))throw Error('disabled group move');
     one('[aria-label="备选模型"]').querySelector('[role="switch"]').click();for(let i=0;i<35&&!one('[aria-label="主力模型"]').innerText.includes('OSS 20B');i++)await wait();
     if(!one('[aria-label="主力模型"]').innerText.includes('OSS 20B'))throw Error('enabled group move');
    }
    const p=one('[aria-label="供应商"]');p.value='SiliconFlow';p.dispatchEvent(new Event('change',{bubbles:true}));await wait();
    if(all('.model-row').length!==12||all('.model-row').some(n=>!n.innerText.includes('SiliconFlow')||!n.querySelector('[data-provider-brand=\"siliconflow\"] img')))throw Error('filter or provider mark');
   }
   if(i===2){if(!one('.siri-settings'))throw Error('Siri settings absent');one('[aria-label="Siri 模式"] button:nth-child(2)').click();await wait();if(!one('[aria-label="Siri 主模型"]')||!one('[aria-label="搜索协同模型"]'))throw Error('Siri selection absent');}
   if(i===3){for(let j=0;j<35&&!one('[data-quota-id="amd"]');j++)await wait();
    if(w===390){
     const win=el.contentWindow;if(!win.quotaStarted||!one('[data-quota-id="amd"]').innerText.includes('待读取'))throw Error('quick quota not visible before slow live read');
     win.holdQuota=false;win.releaseQuota();
     for(let j=0;j<35&&one('[data-quota-id="amd"]').innerText.includes('待读取');j++)await wait();
     if(one('[data-quota-id="amd"]').innerText.includes('待读取'))throw Error('authoritative quota result not displayed');
    }
    const sf=one('[data-quota-provider="SiliconFlow"]');
    if(!one('.paid-quota-list')||!sf||sf.open||all('.paid-quota-list [data-quota-provider="SiliconFlow"]').length!==1||!sf.querySelector('[data-quota-primary]').innerText.includes('12.3456'))throw Error('paid quota collapsed');
    sf.querySelector('summary').click();await wait();if(!sf.open||!sf.innerText.includes('今日 MCP 费用预估'))throw Error('SF details');
    sf.querySelector('.spend summary').click();await wait();if(!sf.innerText.includes('Example'))throw Error('SF monthly details');sf.open=false;
    if(one('.quota-reset-card')||all('[role="timer"]').length)throw Error('countdown should be hidden by default');
    for(const [id,time] of [['amd','00:00'],['cloudflare','08:00'],['openrouter','08:00'],['orcarouter','08:00'],['google','16:00']]){
     const card=one('[data-quota-id="'+id+'"]');if(!card||card.open)throw Error('collapsed '+id);
     card.querySelector('summary').click();await wait();
     const row=card.querySelector('.quota-detail [data-reset-provider="'+id+'"]');
     if(!card.open||!row||!row.querySelector('time').innerText.includes(time)||!row.querySelector('[role="timer"]')||all('[role="timer"]').length!==1)throw Error('reset '+id);
     if(id==='amd'){
      const timer=row.querySelector('[role="timer"]'),first=timer.textContent;
      for(let j=0;j<20&&timer.textContent===first;j++)await wait();
      if(timer.textContent===first)throw Error('countdown not ticking');
     }
     verify('reset '+id);card.querySelector('summary').click();await wait();
     if(card.open||one('[role="timer"]'))throw Error('countdown not removed on close '+id);
    }
    const groq=all('.quota-row').find(x=>x.querySelector('summary').innerText.includes('Groq'));groq.open=true;await wait();if(!groq||!groq.querySelector('.official-quota').innerText.includes('100 次'))throw Error('free quota row retained');
    const future=one('[data-quota-provider="Future API"]');if(!future||future.open||!future.querySelector('[data-quota-primary]').innerText.includes('¥27.65')||future.innerText.includes('¥0.0042'))throw Error('generic paid row');
    future.querySelector('summary').click();await wait();if(!future.open||!future.innerText.includes('¥0.0042')||!future.innerText.includes('显示精度'))throw Error('provider details');
    future.querySelector('.official-quota button').click();await wait();if(!future.querySelector('textarea[aria-label="官方额度记录 — Future API"]'))throw Error('paid editor');
    future.querySelector('button[type=submit]').click();for(let j=0;j<35&&future.querySelector('textarea');j++)await wait();if(future.querySelector('textarea'))throw Error('paid save failed');future.open=false;
    if(!all('.quota-row').some(x=>x.querySelector('summary').innerText.includes('Future Free API'))||one('[data-quota-provider="Future Free API"]'))throw Error('future free provider row');
    if(!groq.innerText.includes('100 次')||!groq.innerText.includes('上次核对'))throw Error('official snapshot');
    if(w===390){groq.querySelector('.official-quota button').click();await wait();if(!groq.querySelector('textarea'))throw Error('official edit form missing');groq.querySelector('button[type=submit]').click();for(let j=0;j<35&&groq.querySelector('textarea');j++)await wait();if(groq.querySelector('textarea')||!groq.innerText.includes('今日核对'))throw Error('official save failed')}
    if(all('[role="timer"]').length)throw Error('unexpected timers for providers without fixed schedules');
   }
   if(i===4){if(one('[role="timer"]'))throw Error('countdown outside quota');const range=one('[aria-label="时间范围"]');range.value='all';range.dispatchEvent(new Event('change',{bubbles:true}));await wait();one('.more').click();await wait();if(all('.history-item').length<=25)throw Error('history')}
   if(i===5){if(one('.siri-settings')||!one('.settings-card')||!d().body.innerText.includes('跟随系统')||!one('.provider-list'))throw Error('settings not separated');if(w===390){const before=el.contentWindow.performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/quotas')).length;all('nav button')[3].click();await wait();if(!one('.paid-quota-list')||!one('[data-quota-id="amd"]')||one('[role="timer"]'))throw Error('cached quota view missing');const after=el.contentWindow.performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/quotas')).length;if(after!==before)throw Error('duplicate quota request')}}
   verify('tab'+i);
  }
  el.remove();return w;
 }
 Promise.all([320,390,768,1024,1440].map(check)).then(v=>document.getElementById('result').textContent='PASS '+v).catch(e=>document.getElementById('result').textContent=String(e));
 </script>`;
 const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0];
  if(path==='/api/failure-reset'&&req.method==='POST'){snapshot.failureStats={...snapshot.failureStats,count:0,since:Date.now()};snapshot.serverTime=Date.now();res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,resetAt:snapshot.failureStats.since}));return;}
  if(path==='/api/official-quotas'&&req.method==='POST'){
   let raw='';for await(const c of req)raw+=c;const v=JSON.parse(raw);const snapshot={source:v.source,rows:v.rows,checkedAt:quotas.serverTime,stale:false};res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,snapshot}));return;
  }
  if(path==='/api/routes'&&req.method==='POST'){
   let raw='';for await(const c of req)raw+=c;const v=JSON.parse(raw);const m=snapshot.models.find(m=>m.tool===v.route_id);m.ownerEnabled=v.enabled;m.state=v.enabled?'ready':'disabled_by_owner';snapshot.serverTime=Date.now();res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,enabled:v.enabled}));return;
  }
  if(/^\/brand-fallback\.[a-f0-9]{16}\.json$/.test(path)){
   res.writeHead(200,{'Content-Type':'application/json'});res.end(await readFile(new URL('../dist'+path,import.meta.url)));return;
  }
  if(/^\/brand\.[a-z0-9-]+\.[a-f0-9]{16}\.(svg|png)$/.test(path)){
   res.writeHead(200,{'Content-Type':path.endsWith('.svg')?'image/svg+xml':'image/png'});res.end(await readFile(new URL('../dist'+path,import.meta.url)));return;
  }
  if(path==='/api/quotas'&&req.url.includes('view=quick')){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({...quotas,view:'quick',providers:quotas.providers.map(q=>q.id==='amd'?{...q,state:'pending_live'}:q)}));return;}
  const [type,body]=path==='/'?['text/html',harness]:path==='/monitor'?['text/html',frame]:path==='/app.js'?['text/javascript',js]:path==='/app.css'?['text/css',css]:['application/json',JSON.stringify(path==='/api/quotas'?quotas:snapshot)];
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(body);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{server.close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
 for(const dark of [false,true]){
  const {stdout}=await run(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,dark?'dark':'light'),...(dark?['--force-dark-mode']:[]),'--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+server.address().port+'/?dark='+(dark?'1':'0')],{timeout:35000,maxBuffer:2e6});
  assert.equal(stdout.match(/<pre id="result">([^<]+)/)?.[1],'PASS 320,390,768,1024,1440');
 }
});
