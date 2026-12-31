import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {once} from "node:events";
import {request as httpRequest} from "node:http";
import {makeServer} from "../server.mjs";
import {createDB} from "../lib/sqlite.mjs";

const rand=()=>randomBytes(32).toString("hex");
const origin="https://xt.example.invalid",host="xt.example.invalid";
const issuance={action:"issue",label:"我的 iPhone",confirmed:true};
const json=(data)=>JSON.stringify(data);
const decode=code=>JSON.parse(Buffer.from(code.slice(4),"base64url").toString("utf8"));
for(const legacy of [true,false])test("Node HTTP XT pairing; HTTPS proxy origin, scoped revocation, "+(legacy?"legacy compatibility":"fresh activation"),async t=>{
 const {DB,close}=createDB(":memory:");
 const token=rand(),siri=rand(),dialogue=rand(),admin=rand();
 let outbound=0;
 const srv=makeServer({
  MCP_ACCESS_TOKEN:token,SIRI_ACCESS_TOKEN:siri,...(legacy?{SOLAR_DIALOGUE_TOKEN:dialogue}:{}),SOLAR_WEB_ADMIN_PASSWORD:admin,GEMINI_API_KEY:"mock-code-provider-key-not-real",GEMINI_FREE_TIER_CONFIRMED:"true"
 },{DB,fetcher:async()=>{outbound++;return Response.json({candidates:[{content:{parts:[{text:"synthetic answer"}]}}]})}});
 srv.listen(0,"127.0.0.1");await once(srv,"listening");t.after(()=>{srv.closeAllConnections();srv.close();close()});
 // Simulated local reverse proxy forwarding its exact public host/origin.
 // Requests are loopback only; no DNS or real TLS/provider access.
 const req=(path,data,headers={},method="POST")=>new Promise((resolve,reject)=>{
  const q=httpRequest({hostname:"127.0.0.1",port:srv.address().port,path,method,headers:{host,"content-type":"application/json",...headers}},r=>{
   let text="";r.setEncoding("utf8");r.on("data",v=>text+=v);r.on("end",()=>resolve({status:r.statusCode,headers:r.headers,text,json:()=>JSON.parse(text)}));
  });q.on("error",reject);q.end(data??"");
 });
 const bearer=authorization=>({authorization:"Bearer "+authorization});
 const login=await req("/login","token="+admin,{origin,"content-type":"application/x-www-form-urlencoded"});assert.equal(login.status,303);
 const cookie=login.headers["set-cookie"][0].split(";")[0],owner={cookie,origin},codes=(data,headers=owner)=>req("/api/dialogue-codes",json(data),headers);
 assert.equal((await codes(issuance,{origin})).status,401);
 assert.equal((await codes(issuance,{origin,...bearer(token)})).status,401); // owner MCP bearer is not a human web session
 assert.equal((await codes(issuance,{cookie})).status,403);
 assert.equal((await codes(issuance,{cookie,origin:"https://evil.invalid"})).status,403);
 assert.equal((await codes(issuance,{...owner,"sec-fetch-site":"cross-site"})).status,403);
 assert.equal((await codes(issuance,{cookie,origin:"http://"+host})).json().reason,"https_origin_required");
 assert.equal((await codes({...issuance,extra:"x".repeat(2100)})).status,413);
 const initial=await codes({action:"list"});assert.equal(initial.json().configured,legacy);assert.equal(initial.json().can_issue,true);
 if(!legacy)assert.equal((await req("/api/dialogue",json({mode:"status"}),bearer(rand()))).status,503);
 const response=await codes(issuance);assert.equal(response.status,200,response.text);assert.match(response.headers["cache-control"],/no-store/);
 const entry=response.json().entry,{endpoint,token:scoped}=decode(response.json().code);assert.equal(endpoint,origin+"/api/dialogue");assert.notEqual(scoped,dialogue);
 const listing=(await codes({action:"list"})).json();assert.equal(listing.codes.length,1);assert.equal(listing.codes[0].id,entry.id);assert.ok(!JSON.stringify(listing).includes(scoped));
 const native={...bearer(scoped),"X-Solar-Dialogue-Protocol":"2"};
 const talk=(body,headers=native)=>req("/api/dialogue",json(body),headers);
 const status=await talk({mode:"status"});assert.equal(status.status,200,status.text);assert.equal(status.json().ok,true);assert.equal(outbound,0);
 const voiceStatus=await talk({mode:"status"},{...native,"X-XT-Client-Hint":"voice"});assert.equal(voiceStatus.json().voice_capabilities,true);assert.equal(outbound,0);
 assert.equal((await req("/api/siri",json({mode:"status"}),native)).status,401);
 assert.equal((await req("/mcp",json({jsonrpc:"2.0",id:1,method:"tools/list"}),native)).status,401);
 assert.equal((await codes({action:"list"},native)).status,401);
 assert.equal((await req("/api/monitor",undefined,native,"GET")).status,401);
 assert.equal((await req("/api/dialogue-settings",json({mode:"fixed",model:"gemini",fallback:false}),native)).status,401);
 const override=await talk({mode:"ask",model:"gemini",prompt:"synthetic"});assert.equal(override.status,400);assert.equal(outbound,0);
 const fixed={mode:"fixed",model:"gemini",fallback:false};assert.equal((await req("/api/dialogue-settings",json(fixed),owner)).status,200);
 const actual=await talk({mode:"ask",model:"auto",prompt:"synthetic"});assert.equal(actual.status,200,actual.text);assert.equal(actual.json().reply,"synthetic answer");assert.equal(outbound,1);
 assert.equal((await codes({action:"revoke",id:entry.id})).status,200);
 assert.equal((await talk({mode:"status"})).status,legacy?401:503);assert.equal(outbound,1);
 assert.equal((await talk({mode:"status"},bearer(dialogue))).status,legacy?200:503);assert.equal(outbound,1);
});
