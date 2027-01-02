// Shared, dependency-free WebCrypto RP for Node 24 and Workers. This module
// does not know or handle an MCP bearer, database credential, or provider key.
const E=new TextEncoder(),D=new TextDecoder();
const ID=/^[a-z][a-z0-9-]{1,31}$/,HEX=/^[0-9a-f]{64}$/i,B64=/^[A-Za-z0-9_-]+$/,SUB=/^[A-Za-z0-9_-]{16,128}$/;
const LOOPBACK=new Set(['localhost','127.0.0.1','[::1]']);
const controls={'Cache-Control':'no-store, private','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"};
const response=(body,status,headers={})=>new Response(body,{status,headers:{...controls,'Content-Type':'text/plain; charset=utf-8',...headers}});
const fail=(status=400)=>response('统一登录未完成，请重新开始登录。',status);
export const base64url=bytes=>{let s='';for(let i=0;i<bytes.length;i+=4096)s+=String.fromCharCode(...bytes.subarray(i,i+4096));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
export const unbase64url=s=>{if(typeof s!=='string'||!B64.test(s)||s.length%4===1)throw Error('invalid encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))};
export const randomToken=(n=32)=>base64url(crypto.getRandomValues(new Uint8Array(n)));
export const sha256=async s=>base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',E.encode(s))));
export const timingSafeString=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0};
export function exactOrigin(value,local=false){try{const u=new URL(value);if(u.origin!==value||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;if(u.protocol!=='https:'&&!(local&&u.protocol==='http:'&&LOOPBACK.has(u.hostname)))return null;const labels=u.hostname.split('.');if(!(local&&LOOPBACK.has(u.hostname))&&(labels.length<2||u.hostname.length>253||labels.some(label=>! /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))))return null;return u}catch{return null}}
export function safeLanding(value='/monitor'){return typeof value==='string'&&/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/.test(value)&&value.length<=128?value:null}
function config(env){
 const local=env.MCP_HUB_TEST_LOOPBACK==='true';
 const issuer=exactOrigin(env.MCP_HUB_ISSUER,local),pub=exactOrigin(env.MCP_HUB_PUBLIC_URL,local),id=env.MCP_HUB_CLIENT_ID,secret=env.MCP_HUB_CLIENT_SECRET,session=env.MCP_HUB_SESSION_KEY,sub=env.MCP_HUB_OWNER_SUB,landing=safeLanding(env.MCP_HUB_LANDING_PATH??'/monitor');
 if(!issuer||!pub||!ID.test(id??'')||!HEX.test(secret??'')||!HEX.test(session??'')||secret.toLowerCase()===session.toLowerCase()||!SUB.test(sub??'')||!landing||issuer.origin===pub.origin||(!local&&issuer.hostname===pub.hostname))return null;
 if(local&&(!LOOPBACK.has(issuer.hostname)||!LOOPBACK.has(pub.hostname)))return null;
 return {issuer:issuer.origin,pub:pub.origin,id,secret,session,sub,landing,callback:pub.origin+'/sso/callback',cookie:'__Host-mcp_hub_'+id};
}
async function aes(c){return crypto.subtle.importKey('raw',Uint8Array.from(c.session.match(/../g),x=>parseInt(x,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
const aad=c=>E.encode('solar-hub-rp-v1:'+c.issuer+':'+c.pub+':'+c.id);
async function seal(c,v){const iv=crypto.getRandomValues(new Uint8Array(12)),body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(c)},await aes(c),E.encode(JSON.stringify(v)));return base64url(iv)+'.'+base64url(new Uint8Array(body))}
async function open(c,s){if(typeof s!=='string'||s.length>4096)throw Error('invalid state');const [iv,data,...extra]=s.split('.');if(extra.length||!iv||!data)throw Error('invalid state');return JSON.parse(D.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64url(iv),additionalData:aad(c)},await aes(c),unbase64url(data))))}
function cookieValue(req,name){const values=(req.headers.get('Cookie')??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));return values.length===1?values[0].slice(name.length+1):null}
const cookie=(name,value,age)=>name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
const singleParams=(params,allowed)=>[...params.keys()].every(k=>allowed.includes(k)&&params.getAll(k).length===1);
async function jsonBounded(r,limit=65536){if(!r.ok||Number(r.headers.get('content-length')||0)>limit)throw Error('unexpected response');const reader=r.body?.getReader();if(!reader)throw Error('empty response');let bytes=0;const dc=new TextDecoder();let v='';for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw Error('response too large')}v+=dc.decode(value,{stream:true})}return JSON.parse(v+dc.decode())}
async function verifyToken(token,c,pending,fetcher,now){
 if(typeof token!=='string'||token.length>8192)throw Error('invalid token');
 const [h,p,s,...extra]=token.split('.');if(extra.length||!h||!p||!s)throw Error('invalid token');
 const header=JSON.parse(D.decode(unbase64url(h))),claim=JSON.parse(D.decode(unbase64url(p)));
 if(header.alg!=='ES256'||typeof header.kid!=='string'||!B64.test(header.kid)||header.kid.length>128||Object.keys(header).some(k=>!['alg','typ','kid'].includes(k))||header.typ!==undefined&&header.typ!=='JWT')throw Error('invalid JWT header');
 const jwks=await jsonBounded(await fetcher(c.issuer+'/jwks',{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}}));
 const matches=Array.isArray(jwks.keys)?jwks.keys.filter(k=>k.kid===header.kid&&k.kty==='EC'&&k.crv==='P-256'&&k.alg==='ES256'&&k.use==='sig'&&!k.d):[];if(matches.length!==1)throw Error('invalid signing key');
 const key=await crypto.subtle.importKey('jwk',matches[0],{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,unbase64url(s),E.encode(h+'.'+p)))throw Error('invalid signature');
 const t=Math.floor(now()/1000);
 if(claim.iss!==c.issuer||claim.aud!==c.id||claim.sub!==c.sub||claim.nonce!==pending.nonce||claim.azp!==undefined&&claim.azp!==c.id||!Number.isInteger(claim.iat)||!Number.isInteger(claim.exp)||claim.iat>t+30||claim.iat<t-300||claim.exp<=t||claim.exp>claim.iat+300||!Number.isInteger(claim.auth_time)||claim.auth_time>claim.iat+30||claim.auth_time<t-43230||typeof claim.jti!=='string'||!B64.test(claim.jti))throw Error('invalid claims');
 return {subject:claim.sub,authTime:claim.auth_time};
}
function validSessionCookie(s){
 if(typeof s!=='string'||s.length>4096||/[\x00-\x1f\x7f]/.test(s))return false;
 const [pair,...attrs]=s.split(';');if(!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+=[!-~]+$/.test(pair)||pair.includes(','))return false;
 const map=new Map();for(const item of attrs){const [name,...values]=item.trim().split('=');const k=name.trim().toLowerCase(),v=values.join('=').trim();if(map.has(k)||!['path','secure','httponly','samesite','max-age','expires','priority'].includes(k))return false;map.set(k,v)}
 return map.get('secure')===''&&map.get('httponly')===''&&map.get('path')==='/'&&['lax','strict'].includes(map.get('samesite')?.toLowerCase());
}
// Fixed UI destinations, NOT a general return/redirect URL. This only
// changes navigation after the same independent owner authentication.
const solarViews=Object.freeze({home:'/monitor',models:'/monitor?tab=models',tasks:'/monitor?tab=siri',balance:'/monitor?tab=quota',history:'/monitor?tab=history',access:'/monitor?tab=xt',settings:'/monitor?tab=settings',providers:'/setup'});
const viewLanding=(c,view)=>c.id==='solar'&&typeof view==='string'&&Object.hasOwn(solarViews,view)?solarViews[view]:null;
export function createHubRp(env,{fetcher=fetch,now=Date.now}={}){
 const c=config(env);
 return {enabled:!!c,async handle(req,{createSession}={}){
  const url=new URL(req.url);if(!['/sso/login','/sso/callback'].includes(url.pathname))return null;
  if(!c)return fail(503);
  if(req.method!=='GET')return response('GET required',405,{Allow:'GET'});
  if(url.origin!==c.pub)return fail(400);
  const clear=cookie(c.cookie,'',0);
  try{
   if(url.pathname==='/sso/login'){
    if(url.hash||url.search&&!singleParams(url.searchParams,['view']))return fail();
    const view=url.searchParams.get('view');
    if(url.search&&!viewLanding(c,view))return fail();
    const pending={state:randomToken(),nonce:randomToken(),verifier:randomToken(),exp:now()+300000,...(view?{view}:{})};
    const params=new URLSearchParams({response_type:'code',client_id:c.id,redirect_uri:c.callback,scope:'openid',state:pending.state,nonce:pending.nonce,code_challenge:await sha256(pending.verifier),code_challenge_method:'S256'});
    return response('',303,{Location:c.issuer+'/authorize?'+params,'Set-Cookie':cookie(c.cookie,await seal(c,pending),300)});
   }
   if(!singleParams(url.searchParams,['code','state','iss','error','error_description'])||url.searchParams.has('error')||url.searchParams.get('iss')!==c.issuer)return fail();
   const code=url.searchParams.get('code'),state=url.searchParams.get('state');if(!code||!state||code.length!==43||!B64.test(code)||state.length!==43||!B64.test(state))return fail();
   const pending=await open(c,cookieValue(req,c.cookie));
   if(!Number.isInteger(pending.exp)||pending.exp<=now()||pending.exp>now()+300000||!timingSafeString(pending.state,state)||!B64.test(pending.nonce??'')||!B64.test(pending.verifier??''))return fail();
   const landing=pending.view===undefined?c.landing:viewLanding(c,pending.view);if(!landing)return fail();
   const form=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:c.callback,code_verifier:pending.verifier});
   const exchange=await jsonBounded(await fetcher(c.issuer+'/token',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:'Basic '+btoa(c.id+':'+c.secret),Accept:'application/json'},body:form.toString()}));
   if(exchange.token_type!=='Bearer'||exchange.scope!=='openid'||!Number.isInteger(exchange.expires_in)||exchange.expires_in<1||exchange.expires_in>300||typeof exchange.access_token!=='string'||exchange.access_token.length!==43||!B64.test(exchange.access_token))throw Error('invalid token response');
   const identity=await verifyToken(exchange.id_token,c,pending,fetcher,now);
   if(typeof createSession!=='function')throw Error('session handler unavailable');
   const local=await createSession(identity);if(!validSessionCookie(local))throw Error('unsafe local session');
   // Optional last-success connection proof. Only after verified identity and
   // local host session minting; never report service uptime. Failure cannot
   // undo the already-valid local login. No token reaches the browser.
   if(typeof exchange.access_token==='string'&&exchange.access_token.length===43&&B64.test(exchange.access_token)){try{await jsonBounded(await fetcher(c.issuer+'/connection/verify',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3000),headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:'Basic '+btoa(c.id+':'+c.secret),Accept:'application/json'},body:new URLSearchParams({access_token:exchange.access_token}).toString()}))}catch{}}
   const out=response('',303,{Location:landing});out.headers.append('Set-Cookie',local);out.headers.append('Set-Cookie',clear);return out;
  }catch{const r=fail();if(url.pathname==='/sso/callback')r.headers.append('Set-Cookie',clear);return r}
 }};
}
