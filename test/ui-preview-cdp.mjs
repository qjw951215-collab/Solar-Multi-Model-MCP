// Screenshot the actual compiled dashboard on the isolated synthetic HTTP
// fixture. Chrome's one-shot --screenshot/virtual-time can capture a partially
// painted page after an asynchronous scroll; CDP waits for real DOM + paint.
import {spawn} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,description,timeout=15000){
 const deadline=Date.now()+timeout;
 while(Date.now()<deadline){
  try{const result=await fn();if(result)return result}catch{}
  await sleep(120);
 }
 throw Error('Preview not ready: '+description);
}
export async function captureDashboardPreviews(chrome,profile,origin,views){
 const browser=spawn(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--hide-scrollbars','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let socket,exitError;browser.on('error',error=>{exitError=error});
 const requests=new Map();let sequence=0;
 try{
  const port=await until(async()=>{
   if(exitError)throw exitError;
   const text=await readFile(join(profile,'DevToolsActivePort'),'utf8');
   const n=Number(text.split('\n')[0]);return n>0?n:null;
  },'Chrome DevTools port');
  const page=await until(async()=>{
   const rows=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
   return rows.find(row=>row.type==='page'&&row.webSocketDebuggerUrl);
  },'Chrome page');
  socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('DevTools socket timeout')),10000);
   socket.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});
   socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('DevTools socket error'))},{once:true});
  });
  socket.addEventListener('message',event=>{
   const data=JSON.parse(String(event.data));
   if(!requests.has(data.id))return;
   const {resolve,reject,timer}=requests.get(data.id);requests.delete(data.id);clearTimeout(timer);
   if(data.error)reject(Error(data.error.message));else resolve(data.result);
  });
  function send(method,params={}){
   return new Promise((resolve,reject)=>{
    const id=++sequence,timer=setTimeout(()=>{requests.delete(id);reject(Error('DevTools timeout: '+method))},15000);
    requests.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));
   });
  }
  async function evaluate(expression){
   const response=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
   if(response.exceptionDetails)throw Error('Preview fixture evaluation failed');
   return response.result.value;
  }
  await send('Page.enable');await send('Runtime.enable');
  for(const view of views){
   const url=origin+view.path;
   await send('Emulation.setDeviceMetricsOverride',{width:view.width,height:view.height,deviceScaleFactor:1,mobile:false});
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:view.dark?'dark':'light'}]});
   await send('Page.navigate',{url});
   await until(()=>evaluate(`location.href===${JSON.stringify(url)} && document.readyState==='complete' && !!document.querySelector(${JSON.stringify(view.ready)}) && document.querySelector(${JSON.stringify(view.ready)}).innerText.includes(${JSON.stringify(view.text)})`),view.name);
   if(view.section){
    const row=JSON.stringify(view.section==='quick'?0:1);
    await evaluate(`(()=>{const rows=document.querySelectorAll('.siri-summary .siri-summary-row');const target=rows[${row}];if(target?.getAttribute('aria-expanded')!=='true') target?.click();return true})()`);
    await until(()=>evaluate(`!!document.querySelector(${JSON.stringify('.siri-settings[aria-label="'+(view.section==='quick'?'语音问答':'复杂问题')+'设置"]')})`),view.name+' expanded');
   }
   if(view.scroll){
    await evaluate(`(()=>{const summary=document.querySelector(${JSON.stringify(view.scroll)});const top=summary.previousElementSibling||summary;window.scrollTo({top:Math.max(0,top.getBoundingClientRect().top+window.scrollY-15),behavior:'instant'});return true})()`);
   }
   await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
   await sleep(600);
   const shot=await send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
   const bytes=Buffer.from(shot.data,'base64');assert.ok(bytes.length>10000,'rendered '+view.name);
   await writeFile(view.target,bytes);
  }
 }finally{
  for(const {reject,timer} of requests.values()){clearTimeout(timer);reject(Error('Preview closed'))}
  if(socket)socket.close();
  browser.kill();
 }
}
