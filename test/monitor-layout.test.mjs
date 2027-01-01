import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {monitorModels} from '../lib/mcp-monitor.mjs';
import {providerQuotas} from '../lib/quotas.mjs';
import {dashboardBootstrap} from '../lib/web-assets.mjs';
import {captureDashboardPreviews} from './ui-preview-cdp.mjs';
import {routeStatuses} from '../lib/config-schema.mjs';
import {effectiveTaskRoutes} from '../lib/selection.mjs';
import {tackleModels} from '../lib/tacklekey.mjs';
import {hubModels} from '../lib/aihubmix.mjs';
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
 const snapshot={healthRevision:'before',events,latest:events,activeEvents:[active],serverTime:now,models,stats:{calls:207,success:192,errors:15,inputTokens:80310,outputTokens:11528,inputReported:1,outputReported:1},historyIncluded:true,settings:{legacyTools:false,serviceTools:{tools:["ask_model","cross_check","models_status","model_workflow","submit_model_job","model_job_status","model_job_result"],model_job:true,workflow_job:false,image_job:false,sync_recovery:"同步超时可能已计费，请勿重发",async_recovery:"原 request_id 查询状态或结果",scope:"合成工具"},siri:{mode:'auto',primary:null,reviewers:[]},dialogue:{mode:'auto',model:null,fallback:false,selectable:['gemini','cf_llama_33','sf_qwen'],effective:'gemini',effectiveProvider:'Google AI Studio'}},sfBalance:{balance:'12.3456…',checkedAt:now,stale:false,source:'official_console_snapshot'},siliconflow:{dailyCost:.002,monthlyCost:.027,unlimited:true,pending:0,models:[{name:'Example',cost:.027,calls:2}]}};
 snapshot.tasks=[{id:"general",label:"日常问答",primary:{route_id:"sf_deepseek",model:"DeepSeek-V4.1-Flash",provider:"SiliconFlow",provider_id:"siliconflow",verified:true},backup:{route_id:"sf_glm",model:"GLM-5.3",provider:"SiliconFlow",provider_id:"siliconflow",verified:false}},{id:"agent",label:"复杂任务 / 推理",primary:null,backup:null}];
 snapshot.todayStats={...snapshot.stats};snapshot.failureStats={count:2,since:now-3600000,dayStart:now-3600000,nextReset:now+82800000};
 const quotas={providers:(await providerQuotas({})).map(q=>["amd","cloudflare","openrouter","orcarouter","google","groq","siliconflow","nim"].includes(q.id)?{...q,state:"console"}:q),serverTime:Date.parse("2026-12-28T13:10:00Z")};
 quotas.providers.find(q=>q.id==="siliconflow").billingMode="paid";
 const groqQuota=quotas.providers.find(q=>q.id==="groq");groqQuota.officialSnapshot={source:"official_console",checkedAt:quotas.serverTime,stale:true,rows:[{label:"日上限",value:"100 次"}]};
 quotas.providers.push({id:"test_future_provider",provider:"Future API",billingMode:"paid",url:"https://example.invalid/console",note:"Synthetic provider",state:"console",officialSnapshotWritable:true,officialSnapshot:{source:"official_console",checkedAt:quotas.serverTime,stale:false,rows:[{label:"账户可用余额",value:"¥27.65（显示精度）"},{label:"总消耗",value:"¥0.0042"}]}});
 quotas.providers.push({id:"test_future_free",provider:"Future Free API",billingMode:"free",url:"https://example.invalid/free",note:"Synthetic free provider",state:"limit_only",limit:500,unit:"requests",officialSnapshotWritable:false});
 // Screenshot-only synthetic paid fixture; no account data, secrets or real inference.
 const demoKey='sk-synthetic-ui-preview-not-a-secret',demoEnv={SOLAR_PAID_ONLY:'true',SOLAR_SF_PRIORITY:'paid',MCP_ENABLED_TIERS:'all',SILICONFLOW_API_KEY:demoKey,SILICONFLOW_FREE_CONFIRMED:'true',SILICONFLOW_PAID_CONFIRMED:'true',TACKLEKEY_API_KEY:demoKey,TACKLEKEY_CONFIRMED:'true',TACKLEKEY_VERIFIED_IDS:Object.keys(tackleModels),AIHUBMIX_API_KEY:demoKey,AIHUBMIX_CONFIRMED:'true',AIHUBMIX_VERIFIED_IDS:Object.keys(hubModels),DB:{}};
 const demoBudget={available:true,unlimited:true},demoHealth=Object.fromEntries(Object.keys(routeStatuses(demoEnv)).map(id=>[id,{last_status:'ok',updated_at:now,consecutive_failures:0}]));
 demoHealth.sf_hy_flash={last_status:'rate_limited',updated_at:now,cooldown_until:now+300000,consecutive_failures:1};
 demoHealth.sf_glm={last_status:'upstream_error',updated_at:now-1000,consecutive_failures:1};
 demoHealth.sf_longcat={last_status:'rate_limited',updated_at:now-2000,cooldown_until:now-1000,consecutive_failures:1};
 demoHealth.glm_47_flash={last_status:'upstream_error',updated_at:now-3000,consecutive_failures:1};
 demoHealth.claude_sonnet_56={last_status:'upstream_error',updated_at:now+1,consecutive_failures:1};
 demoHealth.sf_deepseek={last_status:'rate_limited',updated_at:now+1,cooldown_until:now-1000,consecutive_failures:1};
 const demoModels=monitorModels(demoEnv,demoHealth,{},demoBudget),demoTasks=effectiveTaskRoutes(routeStatuses(demoEnv,demoHealth,now,{},demoBudget),now,demoEnv);
 const demoEvents=['claude_sonnet_56','sf_deepseek','sf_qwen'].map((id,i)=>{const m=demoModels.find(m=>m.tool===id);return {id:'synthetic'+i,tool:id+'_ask',model:m.model,provider:m.provider,state:'success',started_at:now-i*8000-1500,updated_at:now-i*8000,dispatched:1,duration_ms:1500,input_tokens:125,output_tokens:50,client_family:'chatgpt'}});
 const previewSnapshot={...snapshot,models:demoModels,tasks:demoTasks,events:demoEvents,latest:demoEvents,activeEvents:[],settings:{...snapshot.settings,siri:{mode:'custom',primary:'sf_kimi_code',reviewers:['sf_qwen','sf_glm_flash'],quick:{mode:'custom',primary:'claude_haiku_55',reviewers:[]},complex:{mode:'custom',primary:'sf_kimi_code',reviewers:['sf_qwen','sf_glm_flash']},native:{quick:true,complex:true}},siriQuick:'claude_haiku_55',dialogue:{mode:'fixed',model:'sf_qwen',fallback:true,selectable:['sf_qwen','claude_haiku_55','sf_kimi_code'],effective:'sf_qwen',effectiveProvider:'SiliconFlow'}}};
 const legacyProofModels=demoModels.map(m=>{const common={...m,configured:true,state:'ready',health:{last_status:'ok',updated_at:now,consecutive_failures:0},catalogOnly:false};if(['sf_hunyuan_mt','sf_glm_z1','sf_qwen3_8b'].includes(m.tool))return {...common,catalogOnly:true,health:{last_status:'upstream_error',updated_at:now,consecutive_failures:1}};if(m.tool==='glm_47_flash')return {...common,catalogOnly:true,actualVerification:{source:'actual_provider_success',provider_id:m.provider_id,model:m.model,verified_at:now}};if(m.tool==='claude_fable_52')return {...common,health:{last_status:null,updated_at:null,consecutive_failures:0},legacyHealth:{last_status:'ok',updated_at:now-1000,consecutive_failures:0},historicalVerification:{source:'managed_provider_probe',provider_id:m.provider_id,model:m.model,verified_at:null}};return common});
 const legacyProofSnapshot={...previewSnapshot,models:legacyProofModels,events:[],latest:[],activeEvents:[]};
 const appReleaseFixture={app_release_configured:true,app_update:{version:"1.4.0",build:5,download_url:"https://github.com/example-owner/solar-dialogue-demo/releases/download/v1.4.0/SolarDialogue.ipa",sha256:"a".repeat(64),size_bytes:123456,release_notes:"合成界面预览"}};
 const previewQuota={...quotas,providers:[{...quotas.providers.find(q=>q.id==='siliconflow'),billingMode:'paid'},...['AIHubMix','TackleKey'].map((provider,i)=>({id:provider.toLowerCase(),provider,billingMode:'paid',url:'https://example.invalid/console',note:'合成预览数据',state:'console',officialSnapshotWritable:true,officialSnapshot:{source:'official_api',checkedAt:now,stale:false,rows:[{label:'账户可用余额',value:i?'¥10.4321':'$1.2345'}]}}))]};
 const expectedVersion=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version.split('.').slice(0,2).join('.');
 const [js,css]=await Promise.all(['js','css'].map(ext=>readFile(new URL('../dist/app.'+ext,import.meta.url))));
 const frame='<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><div id="root"></div><script>window.onerror=m=>window.failure=m;const transport=window.fetch.bind(window);window.fetch=(url,opts)=>{if(location.search.includes("preview=1")&&String(url).startsWith("/api/"))url=String(url)+(String(url).includes("?")?"&":"?")+"preview=1";if(location.search.includes("legacyProof=1")&&String(url).startsWith("/api/monitor"))url=String(url)+"&legacyProof=1";if(window.pendingRecovered&&String(url).startsWith("/api/monitor"))url=String(url)+"&pendingRecovered=1";if((window.stateOffline||location.search.includes("offline=1"))&&String(url).startsWith("/api/monitor"))url=String(url)+"&offline=1";if(location.search.includes("holdInitial=1")&&!window.initialReleased&&String(url).includes("view=summary"))return new Promise(resolve=>{window.releaseInitial=()=>{window.initialReleased=true;transport(url,opts).then(resolve)}});if(window.holdQuota&&String(url)==="/api/quotas"){window.quotaStarted=true;return new Promise((resolve,reject)=>{window.releaseQuota=()=>transport(url,opts).then(resolve,reject);opts.signal?.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")),{once:true})})}if(window.holdLive&&String(url).includes("view=live")){window.liveStarted=true;return new Promise((resolve,reject)=>{const signal=opts?.signal;if(!signal){window.liveMissingSignal=true;return}const stop=()=>{window.liveAborted=true;reject(new DOMException("Aborted","AbortError"))};if(signal.aborted)stop();else signal.addEventListener("abort",stop,{once:true})})}return transport(url,opts)};if(location.search.includes("dialogueOpen=1")){const t=setInterval(()=>{const row=document.querySelector(".dialogue-summary-row");if(row){clearInterval(t);row.click()}},80)}if(location.search.includes("siriSplitOpen=1")){const t=setInterval(()=>{const rows=document.querySelectorAll(".siri-summary .siri-summary-row");if(rows.length===2&&rows[0].innerText.includes("Claude")){clearInterval(t);if(location.search.includes("siriQuickOpen=1"))rows[0].click();if(location.search.includes("siriComplexOpen=1"))rows[1].click();const finish=setInterval(()=>{const summary=document.querySelector(".siri-summary");if(summary){clearInterval(finish);const top=summary.previousElementSibling;window.scrollTo(0,Math.max(0,(top||summary).getBoundingClientRect().top+window.scrollY-20))}},100)}},80)}if(location.search.includes("releaseOpen=1")){const t=setInterval(()=>{const detail=document.querySelector(".app-release-details");if(detail&&detail.parentElement.innerText.includes("1.4.0")){clearInterval(t);detail.open=true}},80)}</script><script>'+dashboardBootstrap+'</script><script type="module" src="/app.js"></script>';
 const harness=`<!doctype html><meta charset="utf-8"><body><pre id="result">loading</pre><script>
 const version=${JSON.stringify(expectedVersion)};
 localStorage.setItem('solar-theme','dark');
 const wait=()=>new Promise(r=>setTimeout(r,80));
 async function check(w){
  const el=document.createElement('iframe');el.width=w;el.height=844;el.src='/monitor';document.body.append(el);
  const d=()=>el.contentDocument,one=q=>d().querySelector(q),all=q=>[...d().querySelectorAll(q)];
  for(let i=0;i<35&&!one('.call');i++)await wait();
  const verify=tag=>{
   if(d().documentElement.scrollWidth>w+1)throw Error(tag+' page overflow '+w);
   for(const n of all('header,section,article,.model-row,.orbit-head,summary,.call,.task-row,.task-primary,.navigation,.metrics,.hero-head h1,.settings-card,.model-list,.tag,.quota-reset-row,.quota-reset-value,.paid-quota-row,.paid-quota-list,.state-model-list,.state-model-row,.state-model-name,.state-page-heading')){
    if(n.offsetWidth&&n.scrollWidth>n.clientWidth+2){const outer=n.getBoundingClientRect(),children=[...n.querySelectorAll('*')].map(c=>({el:c,rect:c.getBoundingClientRect()})).filter(c=>c.rect.right>outer.right+2||c.rect.left<outer.left-2).map(c=>c.el.tagName+'.'+c.el.className+' '+Math.round(c.rect.right-outer.right)+'px').slice(0,8);throw Error(tag+' '+w+' overflow '+n.tagName+' '+n.className+' parent='+n.parentElement.className+' '+n.scrollWidth+'/'+n.clientWidth+' descendants='+children.join('|')+' '+n.outerHTML.slice(0,180));}
   }
   for(const n of all('.controls button,nav button,.model-switch,.siri-summary-row,.task-row summary,.state-model-row,.state-back,[data-state-link]'))if(n.offsetWidth&&(n.offsetHeight<44||n.offsetWidth<44))throw Error(tag+' target below 44px '+n.className+' '+n.offsetWidth+'x'+n.offsetHeight);
  };
  if(one('.quota-reset-card')||one('.planet')||one('.topology').open||one('.spend')||one('.sf-balance')||one('.siri-settings')||!one('.focus-stream .call').innerText.includes('调用中')||!one('.focus-stream .call').innerText.includes('GPT'))throw Error('overview '+w+' '+d().body.innerText.slice(0,160)+' '+(el.contentWindow.failure||''));
  if(one('.hero-head h1 .brand-text small')?.textContent!==version||one('.hero-head h1 .brand-text')?.firstChild?.textContent!=='JT 多模型'||one('.footer-brand')?.textContent!=='JT 多模型 '+version+' · 正式版')throw Error('dashboard version mismatch '+w+' '+one('.hero-head h1')?.textContent);
  if(!one('.brand-badge img'))throw Error('brand marks not rendered');
  if(w===390){
   const badge=all('.brand-badge').find(n=>n.querySelector('img'));const picture=badge.querySelector('img');picture.dispatchEvent(new Event('error'));
   for(let j=0;j<35&&!badge.querySelector('img[src^="data:image/"]');j++)await wait();
   if(!badge.querySelector('img[src^="data:image/"]'))throw Error('weak-network logo fallback did not recover');
  }
  if(el.contentWindow.performance.getEntriesByType("resource").filter(r=>r.name.includes("/api/monitor?view=summary")).length!==1)throw Error("bootstrap request not reused");
  if(d().documentElement.dataset.theme!=='auto'||el.contentWindow.localStorage.getItem('solar-theme'))throw Error('theme override');
  const bg=el.contentWindow.getComputedStyle(d().body).backgroundColor;const prefersDark=el.contentWindow.matchMedia('(prefers-color-scheme: dark)').matches;if(location.search.includes('dark=1')&&!prefersDark)throw Error('dark system emulation unavailable');if(bg!==(prefersDark?'rgb(9, 12, 17)':'rgb(242, 245, 250)'))throw Error('theme '+bg);
  const ribbon=one('.tide-ribbon');for(let j=0;j<35&&!ribbon?.naturalWidth;j++)await wait();if(!ribbon||!ribbon.naturalWidth||!ribbon.getAttribute('src').endsWith('.webp')||ribbon.getAttribute('alt')!==''||!one('.focus-stream .call .client-meta').innerText.includes('客户端'))throw Error('Tide artwork or explicit client label missing');
  for(let j=0;j<35&&!one('.hub-switch');j++)await wait();
  const head=one('.hero-head').getBoundingClientRect(),title=one('.hero-head h1').getBoundingClientRect(),logo=ribbon.getBoundingClientRect(),hub=one('.hub-switch')?.getBoundingClientRect();
  const center=r=>(r.left+r.right)/2;
  if(Math.abs(center(head)-center(title))>2||Math.abs(center(head)-center(logo))>2||!hub||Math.abs(hub.left-head.left)>3||one(".hub-switch span")?.textContent!=="总控制台"||!one(".hub-switch span").offsetHeight||one(".hub-switch span").getBoundingClientRect().top<one(".hub-switch svg").getBoundingClientRect().bottom||hub.width<44||hub.height<44||one('.hub-switch').getAttribute('href')!=='/hub'||one('.hub-switch').getAttribute('referrerpolicy')!=='no-referrer')throw Error('centered Tide header / configured Hub link '+w);
  if(!one('.ds-page-heading')||!one('.focus-metrics')||one('.ds-failure-reset')||one('.ds-overview-balance')||all('nav button').length!==6)throw Error('SolarOS shared overview');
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
  const setSearch=(value)=>{const n=one('[aria-label="搜索当前状态模型"]');Object.getOwnPropertyDescriptor(el.contentWindow.HTMLInputElement.prototype,'value').set.call(n,value);n.dispatchEvent(new Event('input',{bubbles:true}))};
  const homepageCounts=Object.fromEntries(all('[data-state-link]').map(n=>[n.dataset.stateLink,Number(n.querySelector('strong').textContent)]));
  if(one('#attention-panel')||homepageCounts['state-enabled']!==44||homepageCounts['state-verified']!==43||homepageCounts['state-pending']!==1)throw Error('home metric counts');
  for(const category of ['state-enabled','state-verified','state-pending']){
   one('[data-state-link="'+category+'"]').click();await wait();
   if(one('.overview')||!one('[data-state-page="'+category+'"]')||one('.focus-metrics')||one('.model-group')||!one('.state-back')||all('.state-model-row').length!==homepageCounts[category]||!one('.state-page-count').textContent.includes(String(homepageCounts[category]))||!el.contentWindow.location.search.includes('tab='+category)||all('nav button')[0].getAttribute('aria-current')!=='page')throw Error('independent state page/count '+category+' '+w);
   if(category==='state-pending'){
    if(one('[aria-label="搜索当前状态模型"]')||one('.state-model-row').dataset.route!=='doubao'||!one('.state-model-reason').innerText.includes('限流')||one('.state-model-reason').innerText.includes('待复核'))throw Error('pending only / nonduplicate reason');
   }else{
    if(!one('[aria-label="搜索当前状态模型"]'))throw Error('category search absent');
    if(category==='state-verified'&&all('.state-model-row').some(n=>n.dataset.route==='doubao'||n.querySelector('.state-model-badge').dataset.kind!=='verified'))throw Error('verified contains unverified');
    if(w===390){setSearch('豆包');await wait();if(all('.state-model-row').length!==(category==='state-enabled'?1:0))throw Error('scoped search '+category);setSearch('');await wait();if(all('.state-model-row').length!==homepageCounts[category])throw Error('search reset')}
   }
   const badgeColor=el.contentWindow.getComputedStyle(one('.state-model-row .brand-badge')).backgroundColor;
   if(badgeColor!=='rgb(244, 248, 251)')throw Error('dark-compatible model badge contrast');
   if(all('.state-model-row').some(n=>!n.querySelector('.chevron')||!n.querySelector('.state-model-name small').innerText.includes('API')))throw Error('missing row affordance/maker provider');
   verify(category);
   if(w===320&&category==='state-pending'){const texts=all('.state-model-name b,.state-model-name small,.state-model-badge');for(const n of texts)n.style.fontSize=(2*parseFloat(el.contentWindow.getComputedStyle(n).fontSize))+'px';await wait();verify('state pending 200% text');for(const n of texts)n.style.fontSize='';}
   if(w===390){
    const win=el.contentWindow,before=win.performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/')).length,beforeUrl=win.location.href;
    one('.state-model-row').click();await wait();if(!one('dialog[open]')||one('dialog').innerText.includes('关闭模型')&&one('dialog .detail-actions').innerText.includes('关闭模型')||one('dialog .budget-form')||one('dialog .budget-head button')||win.location.href!==beforeUrl)throw Error('read-only state item detail '+category);
    one('[aria-label="关闭模型详情"]').click();await wait();if(one('dialog[open]')||!one('.state-model-row'))throw Error('state detail close '+category);
    const extra=win.performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/')).slice(before);
    if(extra.some(e=>!e.name.includes('/api/monitor')))throw Error('unexpected API from state item');
    if(category==='state-pending'){
     win.stateOffline=true;one('[aria-label="刷新数据"]').click();for(let j=0;j<35&&!one('.state-page-note')?.innerText.includes('保留上次状态');j++)await wait();
     if(all('.state-model-row').length!==1||!one('.state-page-note').innerText.includes('保留上次状态'))throw Error('offline cached state lost');win.stateOffline=false;
     win.pendingRecovered=true; // no manual refresh; live revision must trigger authoritative reload
     for(let j=0;j<70&&!one('.model-state-page')?.innerText.includes('没有待处理模型');j++)await wait();
     if(all('.state-model-row').length||!one('.state-page-count').textContent.includes('0')||!one('.model-state-page').innerText.includes('没有待处理模型'))throw Error('state live recovery/zero '+one('.model-state-page').innerText.slice(0,150)+' '+win.performance.getEntriesByType('resource').filter(r=>r.name.includes('pendingRecovered')).map(r=>r.name.split('?')[1]).join(','));
     win.pendingRecovered=false;one('[aria-label="刷新数据"]').click();for(let j=0;j<35&&!one('.state-model-row');j++)await wait();
    }
   }
   // Use bottom Home while six frames run in parallel. Dedicated back/forward
   // is tested separately in an isolated iframe once these have been removed.
   all('nav button')[0].click();await wait();
   if(!one('.overview')||one('.model-state-page'))throw Error('return home from '+category);
  }
  verify('home');one('.topology').open=true;for(let j=0;j<35&&!one('.planet');j++)await wait();if(!one('.vector-brand image'))throw Error('lazy topology brand');one('.planet').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await wait();
  if(!one('dialog[open]'))throw Error('keyboard dialogue');el.contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await wait();if(one('dialog[open]'))throw Error('keyboard escape');
  for(const i of [1,2,3,4,5,6]){
   if(w===390&&i===3)el.contentWindow.holdQuota=true;
   (i===5?one('.settings-link'):all('nav button')[i===6?5:i]).click();await wait();
   if(i===1){
    if(!one('[aria-label="已启用"]')||!one('[aria-label="已关闭"]'))throw Error('groups');
    if(w===390){
     const model=all('.model-row').find(n=>n.innerText.includes('OSS 20B'));if(!model)throw Error('switch target');
     model.querySelector('[role="switch"]').click();for(let i=0;i<35&&!one('[aria-label="已关闭"]').innerText.includes('OSS 20B');i++)await wait();
     if(!one('[aria-label="已关闭"]').innerText.includes('OSS 20B'))throw Error('disabled group move');
     one('[aria-label="已关闭"]').querySelector('[role="switch"]').click();for(let i=0;i<35&&!one('[aria-label="已启用"]').innerText.includes('OSS 20B');i++)await wait();
     if(!one('[aria-label="已启用"]').innerText.includes('OSS 20B'))throw Error('enabled group move');
    }
    const p=one('[aria-label="供应商"]');p.value='SiliconFlow';p.dispatchEvent(new Event('change',{bubbles:true}));await wait();
    if(all('.model-row').length!==12||all('.model-row').some(n=>!n.innerText.includes('硅基流动')||!n.querySelector('[data-provider-brand=\"siliconflow\"] img')))throw Error('filter or provider mark');
   }
   if(i===2){if(!one('.siri-summary')||one('.siri-settings')||!one('.task-list')||!one('.task-list:not(.dialogue-summary)').innerText.includes('深度求索')||!one('.task-list:not(.dialogue-summary)').innerText.includes('硅基流动')||!one('.task-list:not(.dialogue-summary)').innerText.includes('暂无可用主力'))throw Error('task and Siri settings absent');one('.task-row summary').click();await wait();if(!one('.task-row').open||!one('.task-row').innerText.includes('下一可选模型')||!one('.task-row').innerText.includes('本次未实测'))throw Error('task details');if(!one('.dialogue-summary-row')||one('.dialogue-panel'))throw Error('APP settings absent');one('.dialogue-summary-row').click();await wait();if(!one('.dialogue-panel'))throw Error('APP settings did not expand');one('[aria-label="APP 对话模式"] button:nth-child(2)').click();await wait();if(!one('[aria-label="APP 指定模型"]')||!one('.dialogue-fallback input'))throw Error('APP model/fallback controls absent');verify('APP settings');one('.dialogue-summary-row').click();await wait();const siriRows=all('.siri-summary .siri-summary-row');siriRows[0].click();await wait();if(all('.siri-settings').length!==1||!one('[aria-label="语音问答设置"]'))throw Error('independent quick panel absent');one('[aria-label="语音问答模式"] button:nth-child(2)').click();await wait();if(!one('[aria-label="Siri 语音问答模型"]')||one('[aria-label="搜索协同模型"]'))throw Error('quick must be single model');siriRows[1].click();await wait();if(all('.siri-settings').length!==2||!one('[aria-label="复杂问题设置"]'))throw Error('independent complex panel absent');one('[aria-label="复杂问题模式"] button:nth-child(2)').click();await wait();if(!one('[aria-label="Siri 复杂问题主模型"]')||!one('[aria-label="搜索协同模型"]'))throw Error('complex collaborators absent');if(!one('[aria-label="语音问答模式"] button:nth-child(2)').matches('[aria-pressed="true"]'))throw Error('complex modified quick setting');verify('Siri split settings');siriRows[0].click();await wait();if(one('[aria-label="语音问答设置"]')||!one('[aria-label="复杂问题设置"]'))throw Error('quick collapse affected complex');}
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
   if(i===4){if(one('[role="timer"]'))throw Error('countdown outside quota');if(!one('.history-stats')||!one('.ds-failure-reset button'))throw Error('history stats');if(w===390){one('.ds-failure-reset button').click();await wait();if(!one('.reset-confirm'))throw Error('confirm first step absent');one('.reset-confirm button').click();await wait();if(one('.reset-confirm'))throw Error('cancel failed');one('.ds-failure-reset button').click();await wait();one('.reset-confirm button:last-child').click();for(let j=0;j<35&&!d().body.innerText.includes('统计已清零');j++)await wait();if(!d().body.innerText.includes('统计已清零'))throw Error('failure reset UI')}const range=one('[aria-label="时间范围"]');range.value='all';range.dispatchEvent(new Event('change',{bubbles:true}));await wait();one('.more').click();await wait();if(all('.history-item').length<=25)throw Error('history')}
   if(i===5){if(!one('.ds-page-heading')?.innerText.includes('JT 多模型 '+version))throw Error('settings release version mismatch');if(one('.siri-settings')||!one('.settings-card')||!d().body.innerText.includes('跟随系统')||!one('.provider-list'))throw Error('settings not separated');if(w===390){for(let j=0;j<20&&!one('.app-release-panel')?.innerText.includes('1.4.0');j++)await wait();if(!one('.app-release-panel')||!one('.app-release-panel').innerText.includes('1.4.0')||d().body.innerText.includes('公开源码版本')||d().body.innerText.includes('打开 ChatGPT 插件页'))throw Error('APP release or removed host update UI');one('.app-release-details summary').click();await wait();if(!one('[aria-label="APP 发行版本"]')||one('[aria-label="APP 发行版本"]').value!=='1.4.0')throw Error('APP release metadata editing absent');verify('APP manifest');one('.app-release-details summary').click();await wait();const before=el.contentWindow.performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/quotas')).length;all('nav button')[3].click();await wait();if(!one('.paid-quota-list')||!one('[data-quota-id="amd"]')||one('[role="timer"]'))throw Error('cached quota view missing');const after=el.contentWindow.performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/quotas')).length;if(after!==before)throw Error('duplicate quota request')}}
   if(i===6){
    for(let j=0;j<35&&!one('[aria-label="XT 连接名称"]');j++)await wait();
    if(!one('.xt-connect-page')||!one('[aria-label="XT 连接名称"]')||!one('[aria-label="APP 对话模式"]')||!el.contentWindow.location.search.includes('tab=xt')||all('nav button')[5].getAttribute('aria-current')!=='page')throw Error('XT dedicated page');
    if(w===390){
     const field=one('[aria-label="XT 连接名称"]');Object.getOwnPropertyDescriptor(el.contentWindow.HTMLInputElement.prototype,'value').set.call(field,'测试手机');field.dispatchEvent(new Event('input',{bubbles:true}));await wait();
     const checks=all('.xt-code-manager input[type="checkbox"]');checks[0].click();await wait();const content=one('[aria-label="XT 自定义内容"]');if(!content)throw Error('XT custom content input');all('.xt-code-manager input[type="checkbox"]')[1].click();await wait();if(!one('.xt-code-manager .primary-button').disabled)throw Error('empty custom input accepted');Object.getOwnPropertyDescriptor(el.contentWindow.HTMLInputElement.prototype,'value').set.call(content,'自定义内容ABC123');content.dispatchEvent(new Event('input',{bubbles:true}));await wait();
     const make=one('.xt-code-manager .primary-button');if(make.disabled)throw Error('XT generation not enabled');make.click();for(let j=0;j<35&&!one('[aria-label="生成的 XT 连接码"]');j++)await wait();if(!one('[aria-label="生成的 XT 连接码"]')?.value.startsWith('XT2.'))throw Error('XT one-time code not displayed');
     one('.xt-code-secret button:last-child').click();await wait();if(one('.xt-code-secret'))throw Error('XT code not hidden');const row=all('.xt-code-list li').find(n=>n.innerText.includes('测试手机'));if(!row)throw Error('XT code list missing');row.querySelector('button').click();await wait();row.querySelector('button').click();for(let j=0;j<35&&all('.xt-code-list li').some(n=>n.innerText.includes('测试手机'));j++)await wait();if(all('.xt-code-list li').some(n=>n.innerText.includes('测试手机')))throw Error('XT revoke failed');
    }
   }
   verify('tab'+i);
   if(i===2&&w===768){const text=all('.task-label,.task-primary b,.task-primary small,.task-detail-row b,.task-detail-row small,.siri-summary-row b,.siri-summary-row small');for(const n of text)n.style.fontSize=(2*parseFloat(el.contentWindow.getComputedStyle(n).fontSize))+'px';await wait();verify('tasks 200% text');for(const n of text)n.style.fontSize='';await wait();}
   if(i===2&&w===390&&!el.contentWindow.location.search.includes('tab=siri'))throw Error('legacy Siri deep-link id not preserved');
  }
  el.remove();return w;
 }
 async function stateHistory(){
  const el=document.createElement('iframe');el.width=390;el.height=844;el.src='/monitor?tab=state-pending&holdInitial=1';document.body.append(el);
  const win=()=>el.contentWindow,one=q=>el.contentDocument.querySelector(q);
  const until=async(predicate,label)=>{for(let j=0;j<35&&!predicate();j++)await wait();if(!predicate())throw Error(label)};
  await until(()=>one('.model-state-page')&&win().releaseInitial,'deep link loading page');
  if(!one('.model-state-page').innerText.includes('正在读取模型状态')||one('.state-page-count').textContent!=='—')throw Error('loading must not show zero');
  win().releaseInitial();await until(()=>one('.state-model-row'),'deep link first data');
  one('.state-back').click();await until(()=>one('.overview'),'deep link return Home');
  one('[data-state-link="state-verified"]').click();await until(()=>one('[data-state-page="state-verified"]'),'history state link');
  win().history.back();await until(()=>one('.overview'),'browser back');
  win().history.forward();await until(()=>one('[data-state-page="state-verified"]'),'browser forward');
  one('.state-back').click();await until(()=>one('.overview'),'explicit back to Home');
  el.remove();
  const offline=document.createElement('iframe');offline.width=390;offline.height=844;offline.src='/monitor?tab=state-pending&offline=1';document.body.append(offline);
  await until(()=>offline.contentDocument.querySelector('.model-state-page')?.innerText.includes('模型状态暂不可用'),'offline deep link state');
  if(offline.contentDocument.querySelector('.state-page-count').textContent!=='—'||offline.contentDocument.querySelector('.state-model-row'))throw Error('offline unknown wrongly zero/rows');
  offline.remove();
  const proof=document.createElement('iframe');proof.width=390;proof.height=844;proof.src='/monitor?legacyProof=1';document.body.append(proof);
  const pd=()=>proof.contentDocument,po=q=>pd().querySelector(q);
  await until(()=>po('[data-state-link="state-verified"] strong')?.textContent==='39','historic proof homepage: '+po('[data-state-link="state-verified"]')?.textContent);
  if(po('[data-state-link="state-enabled"] strong').textContent!=='43'||po('[data-state-link="state-pending"] strong').textContent!=='4')throw Error('historic proof exact counts');
  po('[data-state-link="state-verified"]').click();await until(()=>po('[data-route="glm_47_flash"]'),'historic proof verified rows');
  if(!po('[data-route="glm_47_flash"]').innerText.includes('真实调用成功')||po('[data-route="claude_fable_52"]'))throw Error('proof sources not distinguished');
  po('.state-back').click();await until(()=>po('[data-state-link="state-pending"]'),'proof return');
  po('[data-state-link="state-pending"]').click();await until(()=>pd().querySelectorAll('.state-model-row').length===4,'historic pending four');
  if(po('[data-route="glm_47_flash"]')||!po('[data-route="claude_fable_52"]').innerText.includes('历史实测'))throw Error('recent and historic verification not separated');
  proof.remove();
  const toolsFrame=document.createElement('iframe');toolsFrame.width=390;toolsFrame.height=844;toolsFrame.src='/monitor?tab=settings';document.body.append(toolsFrame);
  await until(()=>toolsFrame.contentDocument.querySelector('[aria-label="MCP 工具与断线恢复"]')?.innerText.includes('公开 7 个工具'),'tool recovery panel');
  const panel=toolsFrame.contentDocument.querySelector('[aria-label="MCP 工具与断线恢复"]');
  if(!panel.innerText.includes('后台文本')||!panel.innerText.includes('request_id')||!panel.innerText.includes('请勿重发'))throw Error('missing actual recovery state');
  toolsFrame.remove();
 }
 Promise.all([320,375,390,768,1024,1440].map(check)).then(async v=>{await stateHistory();document.getElementById('result').textContent='PASS '+v}).catch(e=>document.getElementById('result').textContent=String(e));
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
  if(/^\/brand\.[a-z0-9-]+\.[a-f0-9]{16}\.(svg|png|webp)$/.test(path)){
   res.writeHead(200,{'Content-Type':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.webp')?'image/webp':'image/png'});res.end(await readFile(new URL('../dist'+path,import.meta.url)));return;
  }
  if(path==='/api/dialogue-codes'&&req.method==='POST'){
   let raw='';for await(const c of req)raw+=c;const v=JSON.parse(raw),entry={id:'synthetic-test-id',label:v.label??'测试手机',created_at:now};const result=v.action==='issue'&&v.custom_content!=='自定义内容ABC123'?{ok:false,reason:'invalid_custom_content'}:v.action==='issue'?{ok:true,entry,code:'XT2.synthetic_fixture_not_a_secret'}:v.action==='revoke'?{ok:true,id:v.id}:{ok:true,configured:true,can_issue:true,secure_origin:true,codes:req.url.includes('preview=1')?[{id:'synthetic-preview-record',label:'示例连接 · iPhone',created_at:now}]:[]};
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));return;
  }
  if(path==='/api/app-release'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(appReleaseFixture));return;}
  if(path==='/api/hub-link'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({configured:true}));return;}
  if(req.url.includes('offline=1')&&path==='/api/monitor'){res.writeHead(503);res.end('offline');return;}
  if(req.url.includes('legacyProof=1')&&path==='/api/monitor'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(legacyProofSnapshot));return;}
  if(req.url.includes('pendingRecovered=1')&&path==='/api/monitor'){
   const recoveredModels=snapshot.models.map(m=>m.tool==='doubao'?{...m,health:{last_status:'ok',updated_at:now}}:m);
   const payload=req.url.includes('view=live')?{view:'live',healthRevision:'after',events:[],activeEvents:[active],recentCompleted:null,lastClient:null,serverTime:snapshot.serverTime}:{...snapshot,healthRevision:'after',models:recoveredModels};
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(payload));return;
  }
  if(req.url.includes('preview=1')&&(path==='/api/monitor'||path==='/api/quotas')){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(path==='/api/monitor'?previewSnapshot:previewQuota));return;}
  if(path==='/api/quotas'&&req.url.includes('view=quick')){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({...quotas,view:'quick',providers:quotas.providers.map(q=>q.id==='amd'?{...q,state:'pending_live'}:q)}));return;}
  const [type,body]=path==='/'?['text/html',harness]:path==='/monitor'?['text/html',frame]:path==='/app.js'?['text/javascript',js]:path==='/app.css'?['text/css',css]:['application/json',JSON.stringify(path==='/api/quotas'?quotas:snapshot)];
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(body);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{server.close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
 for(const dark of [false,true]){
  const {stdout}=await run(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,dark?'dark':'light'),...(dark?['--force-dark-mode']:[]),'--virtual-time-budget=18000','--dump-dom','http://127.0.0.1:'+server.address().port+'/?dark='+(dark?'1':'0')],{timeout:35000,maxBuffer:2e6});
  assert.equal(stdout.match(/<pre id="result">([^<]+)/)?.[1],'PASS 320,375,390,768,1024,1440');
 }
 if(process.env.SOLAR_SIRI_SPLIT_PREVIEWS==='true'){
  await mkdir('test-artifacts/solar-ui',{recursive:true});
  const base='/monitor?tab=siri&preview=1';
  const views=['overview','quick','complex'].map(section=>({name:'siri-split-'+section,path:base,ready:'.siri-summary',text:'Claude',section:section==='overview'?null:section,scroll:'.siri-summary',width:390,height:section==='complex'?1380:1000,dark:false,target:'test-artifacts/solar-ui/siri-split-'+section+'.png'}));
  for(const dark of [false,true])views.push({name:'xt-'+(dark?'dark':'light'),path:'/monitor?tab=xt&preview=1',ready:'.xt-code-manager',text:'示例连接',width:390,height:1380,dark,target:'test-artifacts/solar-ui/xt-'+(dark?'dark':'light')+'.png'});
  await captureDashboardPreviews(chrome,join(dir,'preview-cdp'),'http://127.0.0.1:'+server.address().port,views);
 }
 if(process.env.SOLAR_UI_PREVIEWS==='true'){
  await mkdir('test-artifacts/solar-ui',{recursive:true});
  for(const dark of [false,true])for(const tab of ['overview','state-enabled','state-verified','state-pending','models','siri','dialogue-expanded','xt','quota','history','settings','release-expanded']){
   const name=tab+'-'+(dark?'dark':'light'),target='test-artifacts/solar-ui/'+name+'.png';
   await run(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--hide-scrollbars','--user-data-dir='+join(dir,'preview-'+name),...(dark?['--force-dark-mode']:[]),(['release-expanded','xt'].includes(tab)?'--window-size=390,1380':'--window-size=390,844'),'--virtual-time-budget=2200','--screenshot='+target,'http://127.0.0.1:'+server.address().port+'/monitor?tab='+(tab==='dialogue-expanded'?'siri':tab==='release-expanded'?'settings':tab)+'&preview=1'+(tab==='dialogue-expanded'?'&dialogueOpen=1':tab==='release-expanded'?'&releaseOpen=1':'')],{timeout:25000,maxBuffer:2e6});
   assert.ok((await readFile(target)).length>10000,'rendered '+name);
  }
 }

});
