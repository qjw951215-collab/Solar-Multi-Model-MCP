// Manual opt-in only: this script uses paid API credits.
import {existsSync} from "node:fs";
import {createDB} from "../lib/sqlite.mjs";
import {routeStatuses,validAccessToken} from "../lib/config-schema.mjs";
import {loadRoutePreferences} from "../lib/route-preferences.mjs";
import {readRouteHealth} from "../lib/route-health.mjs";
import {monitoredMcp} from "../lib/mcp-monitor.mjs";
if(existsSync(".env"))process.loadEnvFile(".env");
if(!process.argv.includes("--confirm-live")||!process.argv.includes("--paid")){
 console.log("Manual only: npm run smoke:live -- --confirm-live --paid (uses paid API credits).");
 process.exit(0);
}
if(!validAccessToken(process.env)){
 console.error("Configure your own MCP_ACCESS_TOKEN and verified paid provider credentials first.");
 process.exit(1);
}
const {DB,close}=createDB(process.env.DB_PATH);
const env={...process.env,SOLAR_PAID_ONLY:"true",SOLAR_SF_PRIORITY:"paid",DB,INTERNAL_SMOKE_MAX_TOKENS:8};
for(const key of ['AIHUBMIX_VERIFIED_IDS','TACKLEKEY_VERIFIED_IDS'])env[key]=(env[key]??'').split(',').map(id=>id.trim());
try{
 const status=routeStatuses(await loadRoutePreferences(env),await readRouteHealth(DB));
 const stable=Object.values(status).filter(r=>r.tier==="stable"&&r.paid&&r.ready);
 console.log("Eligible stable routes:",stable.length,"(one request per route, max output 8 tokens)");
 if(!stable.length)console.log("No configured enabled stable routes outside cooldown.");
 let failed=0;
 for(const route of stable){
  const start=Date.now();
  try {
   const res=await monitoredMcp(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json","x-solar-verified-owner":"local-owner"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"ask_model",arguments:{model:route.route_id,prompt:"Reply with OK only"}}})}),env);
   const rpc=await res.json();
   const ok=res.ok&&!rpc.error&&!rpc.result?.isError&&rpc.result?.content?.length>0;
   // Do not print upstream content, prompts, keys, or arbitrary errors.
   const after=(await readRouteHealth(DB))[route.route_id];
   console.log(JSON.stringify({route:route.route_id,provider:route.provider_id,status:ok?"ok":after?.last_status??"blocked_or_invalid_response",http_status:after?.last_error_code??null,duration_ms:Date.now()-start}));
   if(!ok)failed++;
  }catch{failed++;console.log(JSON.stringify({route:route.route_id,status:"error",duration_ms:Date.now()-start}))}
 }
 if(failed)process.exitCode=1;
}finally{close()}
