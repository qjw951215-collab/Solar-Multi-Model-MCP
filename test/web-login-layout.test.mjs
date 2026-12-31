import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renderLoginPage} from '../lib/web-login.mjs';
const run=promisify(execFile);

test('login fits narrow and wide screens, uses native focus and dark/light tokens',async t=>{
 const chrome=process.env.CHROME_BIN||'google-chrome';
 try{await run(chrome,['--version'])}catch{return t.skip('Chrome unavailable')}
 const dir=await mkdtemp(join(tmpdir(),'solar-login-ui-'));
 const css=await readFile(new URL('../web/design-tokens.css',import.meta.url));
 const harness=`<!doctype html><pre id="result">loading</pre><script>
 const wait=()=>new Promise(r=>setTimeout(r,70));
 async function check(w){
   const frame=document.createElement('iframe');frame.width=w;frame.height=844;frame.src='/login-preview';document.body.append(frame);
   for(let i=0;i<35&&(!frame.contentDocument.querySelector('#solar-token')||!frame.contentWindow.getComputedStyle(frame.contentDocument.documentElement).getPropertyValue('--canvas')||!frame.contentDocument.querySelector('.hero img.logo')?.naturalWidth);i++)await wait();
   const d=frame.contentDocument,win=frame.contentWindow,one=s=>d.querySelector(s);
   if(d.documentElement.scrollWidth>w+1)throw Error('horizontal overflow '+w);
   const pwd=one('#solar-token'),label=one('.autofill');
   if(!one('.hero img.logo')?.naturalWidth||!pwd||!label||pwd.type!=='password'||pwd.autocomplete!=='current-password'||one('#solar-account').autocomplete!=='username')throw Error('native form metadata');
   if(pwd.value||one('#solar-account').value!=='SolarOS'||!one('input[name=remember]').checked)throw Error('empty secure field');
   label.click();if(d.activeElement!==pwd)throw Error('focus label did not focus the password field');
   if(label.getBoundingClientRect().height<44||one('.submit').getBoundingClientRect().height<44)throw Error('small tap target');
   const dark=win.matchMedia('(prefers-color-scheme: dark)').matches,bg=win.getComputedStyle(d.documentElement).backgroundColor;
   if(bg!==(dark?'rgb(9, 12, 17)':'rgb(242, 245, 250)'))throw Error('scheme '+bg);
   if(location.search.includes('dark=1')&&!dark)throw Error('dark system emulation');
   for(const e of d.querySelectorAll('.login,.hero,.card,.field,.remember,.security,.foot'))if(e.getBoundingClientRect().right>w+1)throw Error('element overflow '+e.className);
   frame.remove();return w;
 }
 (async()=>{for(const w of [320,390,768])await check(w);document.querySelector('#result').textContent='PASS'})().catch(e=>document.querySelector('#result').textContent=String(e));
 </script>`;
 const server=createServer((req,res)=>{if(req.url==='/design-tokens.css'){res.writeHead(200,{'Content-Type':'text/css'});res.end(css)}else{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(req.url==='/login-preview'?renderLoginPage():harness)}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
 for(const dark of [false,true]){
  // Chromium can occasionally return a blank document under parallel UI load.
  // Retry only a missing harness/launch timeout once with an independent profile;
  // a returned assertion failure (including loading) is never retried.
  let result;
  for(let attempt=0;attempt<2;attempt++){
   try{
    const {stdout}=await run(chrome,['--headless','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,(dark?'dark':'light')+'-'+attempt),...(dark?['--force-dark-mode']:[]),'--virtual-time-budget=5000','--dump-dom','http://127.0.0.1:'+server.address().port+'/?dark='+(dark?'1':'0')],{timeout:35000,maxBuffer:2e6});
    result=stdout.match(/<pre id="result">([^<]+)/)?.[1];
    if(result!==undefined)break;
   }catch(error){if(attempt||!error.killed)throw error;}
  }
  assert.equal(result,'PASS','Native login browser harness must return PASS');
 }
 if(process.env.SOLAR_UI_PREVIEWS==='true'){
  await mkdir('test-artifacts/solar-ui',{recursive:true});
  for(const dark of [false,true]){
   const target='test-artifacts/solar-ui/login-'+(dark?'dark':'light')+'.png';
   await run(chrome,['--headless','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--hide-scrollbars','--user-data-dir='+join(dir,'preview-'+(dark?'dark':'light')),...(dark?['--force-dark-mode']:[]),'--window-size=390,844','--virtual-time-budget=1800','--screenshot='+target,'http://127.0.0.1:'+server.address().port+'/login-preview'],{timeout:35000,maxBuffer:2e6});
   assert.ok((await readFile(target)).length>5000,'rendered login '+dark);
  }
 }
});
