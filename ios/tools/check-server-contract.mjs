// Optional integration test against an explicitly supplied existing Solar checkout.
// Starts a loopback-only Node server with in-memory DB and synthetic credentials.
// All outbound inference goes through a mock, never the internet.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=process.argv[2];
if(!root)throw Error('Usage: node tools/check-server-contract.mjs /path/to/existing/solar-checkout');
const {makeServer}=await import(pathToFileURL(resolve(root,'server.mjs')));
const {createDB}=await import(pathToFileURL(resolve(root,'lib/sqlite.mjs')));
const {DB,close}=createDB(':memory:');
const owner='synthetic-owner-not-a-secret-1234567890',siri='a'.repeat(64),dialogue='c'.repeat(64);
let called=0;
const mock=async(url,init)=>{
  called++;
  assert.match(String(url),/^https:\/\/generativelanguage\.googleapis\.com\//);
  const body=JSON.parse(init.body);
  assert.ok(body.contents[0].parts.length);
  if(String(url).endsWith(':countTokens'))return Response.json({totalTokens:20});
  return Response.json({candidates:[{content:{parts:[{text:'synthetic local contract answer'}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:6}});
};
const server=makeServer({MCP_ACCESS_TOKEN:owner,SIRI_ACCESS_TOKEN:siri,SOLAR_DIALOGUE_TOKEN:dialogue,GEMINI_API_KEY:'mock-key-not-real-00000',GEMINI_FREE_TIER_CONFIRMED:'true',MCP_ENABLED_TIERS:'stable'},{DB,fetcher:mock});
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const post=(body,token=dialogue)=>fetch(base+'/api/dialogue',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
try{
 const bad=await post({mode:'status'},'b'.repeat(64));assert.equal(bad.status,401);assert.equal(called,0);
 const wrongPurpose=await post({mode:'status'},siri);assert.equal(wrongPurpose.status,401);assert.equal(called,0);
 const status=await post({mode:'status'});assert.equal(status.status,200);assert.equal((await status.json()).ok,true);assert.equal(called,0);
 const result=await post({mode:'ask',model:'auto',prompt:'synthetic question'});
 assert.equal(result.status,200);const answer=await result.json();assert.equal(answer.ok,true);assert.equal(answer.reply,'synthetic local contract answer');assert.equal(called,1);
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
 assert.equal((await post({mode:'media',model:'auto',prompt:'synthetic media',consent:false,media:{mime_type:'image/png',data:png}})).status,400);
 assert.equal(called,1);
 const media=await post({mode:'media',model:'auto',prompt:'synthetic media',consent:true,media:{mime_type:'image/png',data:png}});
 assert.equal(media.status,200);assert.equal((await media.json()).ok,true);assert.equal(called,3);
 const monitor=await (await fetch(base+'/api/monitor',{headers:{authorization:'Bearer '+owner}})).json();
 assert.equal(monitor.stats.calls,2);assert.ok(!JSON.stringify(monitor).includes('synthetic question'));assert.ok(!JSON.stringify(monitor).includes('synthetic local contract answer'));
 console.log('Actual loopback /api/dialogue: status read-only, invalid auth rejected, auto ask, media consent, real metadata-only monitor verified. No external inference.');
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));close()}
