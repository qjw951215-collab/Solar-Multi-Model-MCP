import {authorizeNativeModelIntent} from './native-admin-models.mjs';
import {routes,enabledTiers,validAccessToken} from '../lib/config-schema.mjs';
import {randomToken} from '../lib/hub-rp.mjs';
const TTL=600_000,RETAIN=7*86_400_000;
const idRe=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const exact=(a,keys)=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===keys.length&&keys.every(k=>Object.hasOwn(a,k));
const ready=env=>env.JT_NATIVE_MODEL_INTENTS_ENABLED==='true'&&env.JT_NATIVE_MODEL_ADMIN_ENABLED==='true'&&env.MCP_HUB_CLIENT_ID==='solar'&&typeof env.PUBLIC_ORIGIN==='string'&&env.PUBLIC_ORIGIN===env.MCP_HUB_PUBLIC_URL&&validAccessToken(env)&&!!env.DB&&typeof env.MCP_HUB_OWNER_SUB==='string'&&!!env.MCP_HUB_OWNER_SUB;
const one=async(env,q,...args)=>(await env.DB.prepare(q).bind(...args).all()).results?.[0];
const stmt=(env,q,...args)=>env.DB.prepare(q).bind(...args);
const rowFor=(env,id)=>one(env,'SELECT * FROM native_model_route_intents WHERE id=? AND owner=?',id,env.MCP_HUB_OWNER_SUB);
const state=(r,now)=>r.state==='pending'&&r.expires_at<=now?'expired':r.state;
const view=(r,now)=>({id:r.id,route_id:r.route_id,enabled:r.enabled===1,confirm_tier:r.confirm_tier===1,revision:r.expected_revision??null,state:state(r,now),expires_at:r.expires_at,confirmation_path:'/native-route-approve/'+r.id});
function validInput(a){return exact(a,['route_id','enabled','confirm_tier','revision','request_id'])&&typeof a.route_id==='string'&&Object.hasOwn(routes,a.route_id)&&typeof a.enabled==='boolean'&&typeof a.confirm_tier==='boolean'&&(a.revision===null||Number.isSafeInteger(a.revision)&&a.revision>=0)&&typeof a.request_id==='string'&&uuid.test(a.request_id)}
function validChoice(env,a){const allowed=enabledTiers(env),outside=!allowed.has(routes[a.route_id].tier);return !a.enabled||allowed.size>0&&(!outside||a.confirm_tier)}
export async function prepareNativeRouteIntent(env,proof,args,now=Date.now()){
 if(!ready(env)||!validInput(args)||!validChoice(env,args)||!await authorizeNativeModelIntent(env,proof,'models:route:prepare',args,now))throw Error('Route intent denied');
 const owner=env.MCP_HUB_OWNER_SUB,id=randomToken();
 // This request never modifies route_preferences. It only records an exact
 // short-lived request for owner review, with a stable replay key.
 await env.DB.batch([
  stmt(env,'DELETE FROM native_model_route_intents WHERE owner=? AND expires_at<?',owner,now-RETAIN),
  stmt(env,"INSERT INTO native_model_route_intents(id,owner,request_id,route_id,enabled,confirm_tier,expected_revision,state,created_at,expires_at) SELECT ?,?,?,?,?,?,?,'pending',?,? WHERE (SELECT COUNT(*) FROM native_model_route_intents WHERE owner=? AND state='pending' AND expires_at>?)<32 ON CONFLICT(owner,request_id) DO NOTHING",id,owner,args.request_id,args.route_id,args.enabled?1:0,args.confirm_tier?1:0,args.revision,now,now+TTL,owner,now)
 ]);
 const r=await one(env,'SELECT * FROM native_model_route_intents WHERE owner=? AND request_id=?',owner,args.request_id);
 if(!r||r.route_id!==args.route_id||r.enabled!==(args.enabled?1:0)||r.confirm_tier!==(args.confirm_tier?1:0)||(r.expected_revision??null)!==args.revision)throw Error('Route intent conflict or unavailable');
 return view(r,now)
}
export async function ownerRouteIntent(env,id,now=Date.now()){
 if(!ready(env)||typeof id!=='string'||!idRe.test(id))throw Error('Route intent denied');
 const r=await rowFor(env,id);if(!r)throw Error('Route intent unavailable');
 return view(r,now)
}
export async function nativeRouteIntentStatus(env,proof,args,now=Date.now()){
 if(!ready(env)||!exact(args,['id'])||typeof args.id!=='string'||!idRe.test(args.id)||!await authorizeNativeModelIntent(env,proof,'models:route:status',args,now))throw Error('Route intent denied');
 return ownerRouteIntent(env,args.id,now)
}
// The only caller must authenticate the service owner session and check an
// explicit independent confirmation + same-origin session-bound CSRF.
export async function decideOwnerRouteIntent(env,id,decision,now=Date.now()){
 const before=await ownerRouteIntent(env,id,now);
 if(before.state!=='pending')return before;
 if(!['allow','deny'].includes(decision))throw Error('Invalid decision');
 if(decision==='deny'){
  await stmt(env,"UPDATE native_model_route_intents SET state='denied',decided_at=? WHERE id=? AND owner=? AND state='pending' AND expires_at>?",now,id,env.MCP_HUB_OWNER_SUB,now).run();
  return ownerRouteIntent(env,id,now)
 }
 if(!validChoice(env,before))throw Error('Tier confirmation required');
 const marker=randomToken(),outside=!enabledTiers(env).has(routes[before.route_id].tier),revision=Math.max(now,(before.revision??0)+1);
 // Atomic batch: exact compare-and-set revision; only an intent atomically
 // marked with this unique decision marker may perform one route update.
 await env.DB.batch([
  stmt(env,"UPDATE native_model_route_intents SET state='approved',decided_at=?,decision_id=? WHERE id=? AND owner=? AND state='pending' AND expires_at>? AND expected_revision IS (SELECT updated_at FROM route_preferences WHERE route_id=native_model_route_intents.route_id)",now,marker,id,env.MCP_HUB_OWNER_SUB,now),
  stmt(env,"INSERT INTO route_preferences(route_id,enabled,tier_opt_in,updated_at) SELECT route_id,enabled,CASE WHEN enabled=1 AND ?=1 THEN 1 ELSE 0 END,? FROM native_model_route_intents WHERE id=? AND owner=? AND state='approved' AND decision_id=? ON CONFLICT(route_id) DO UPDATE SET enabled=excluded.enabled,tier_opt_in=excluded.tier_opt_in,updated_at=excluded.updated_at",outside?1:0,revision,id,env.MCP_HUB_OWNER_SUB,marker),
  stmt(env,"UPDATE native_model_route_intents SET state='stale',decided_at=? WHERE id=? AND owner=? AND state='pending' AND expires_at>? AND expected_revision IS NOT (SELECT updated_at FROM route_preferences WHERE route_id=native_model_route_intents.route_id)",now,id,env.MCP_HUB_OWNER_SUB,now)
 ]);
 return ownerRouteIntent(env,id,now)
}
