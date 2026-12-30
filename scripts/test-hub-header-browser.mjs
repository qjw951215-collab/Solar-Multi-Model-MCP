// Optional real browser QA: synthetic in-memory credentials, no network except
// local app. Set PLAYWRIGHT_MODULE/CHROME_BIN to a locally installed browser.
import {once} from "node:events";
import {makeServer} from "../server.mjs";
import {createDB} from "../lib/sqlite.mjs";
import assert from "node:assert/strict";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??"playwright");
const token="synthetic-browser-login-only-00000000000000";
const {DB,close}=createDB(":memory:");
const server=makeServer({MCP_ACCESS_TOKEN:token,MCP_HUB_ISSUER:"https://hub.example.invalid"},{DB,fetcher:()=>{throw Error("no external network")}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 for(const colorScheme of ["light","dark"]){
  const context=await browser.newContext({colorScheme});
  await context.request.post(base+"/login",{form:{token}});
  for(const width of [320,390,768,1280]){
   const page=await context.newPage({viewport:{width,height:844}});
   await page.setViewportSize({width,height:844});await page.goto(base+"/monitor");
   await page.locator(".hub-switch").waitFor({timeout:10000});await page.locator(".tide-ribbon").evaluate(e=>e.decode());
   const data=await page.evaluate(()=>{
    const box=q=>{const r=document.querySelector(q).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right}};
    return {head:box(".hero-head"),title:box(".centered-tide-brand h1"),logo:box(".tide-ribbon"),hub:box(".hub-switch"),width:document.documentElement.scrollWidth,viewport:innerWidth,nav:document.querySelectorAll(".navigation button").length,controls:[...document.querySelectorAll(".controls button")].map(b=>({w:b.offsetWidth,h:b.offsetHeight}))};
   });
   const center=x=>x.x+x.w/2;
   assert.ok(Math.abs(center(data.head)-center(data.title))<=2,JSON.stringify(data));
   assert.ok(Math.abs(center(data.head)-center(data.logo))<=2,JSON.stringify(data));
   assert.ok(data.width<=data.viewport+1,JSON.stringify(data));
   assert.equal(data.nav,5);assert.ok(data.hub.w>=44&&data.hub.h>=44);assert.ok(data.logo.right<=data.hub.x+1);
   assert.ok(data.controls.every(c=>c.w>=44&&c.h>=44));
   assert.equal(await page.locator(".hub-switch").getAttribute("href"),"/hub");
   assert.equal(await page.locator(".hub-switch").getAttribute("referrerpolicy"),"no-referrer");
   if(process.env.HUB_HEADER_SCREENSHOT&&width===390)await page.screenshot({path:process.env.HUB_HEADER_SCREENSHOT+"-"+colorScheme+".png"});
   await page.close();console.log("header verified",colorScheme,width);
  }
  await context.close();
 }
}finally{await browser.close();server.closeAllConnections();server.close();close()}
