// Local browser-only capability, distinct from MCP, Siri, provider credentials
// and the emergency web session. HKDF domain-separates the signing material
// from the RP's AES state key. No shared cross-domain cookie or identity token.
import {base64url,randomToken,timingSafeString} from "./hub-rp.mjs";
const E=new TextEncoder(),HEX=/^[0-9a-f]{64}$/i,FORMAT=/^(\d{13})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;
const name="__Host-solar_hub_session",ttl=86400000;
const flags="Path=/; HttpOnly; Secure; SameSite=Lax";
export const clearSolarHubSession=()=>name+"=; "+flags+"; Max-Age=0";
async function signer(config,value){
 const raw=Uint8Array.from(config.MCP_HUB_SESSION_KEY.match(/../g),x=>parseInt(x,16));
 const key=await crypto.subtle.importKey("raw",raw,"HKDF",false,["deriveKey"]);
 const context=E.encode(JSON.stringify([config.MCP_HUB_ISSUER,config.MCP_HUB_PUBLIC_URL,"solar",config.MCP_HUB_OWNER_SUB]));
 const derived=await crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:context,info:E.encode("solar-human-web-session-v1")},key,{name:"HMAC",hash:"SHA-256",length:256},false,["sign"]);
 return base64url(new Uint8Array(await crypto.subtle.sign("HMAC",derived,E.encode(value))));
}
export async function createSolarHubSession(config,identity,now=Date.now()){
 if(!HEX.test(config.MCP_HUB_SESSION_KEY??"")||identity?.subject!==config.MCP_HUB_OWNER_SUB)throw Error("SSO session unavailable");
 const value=String(now+ttl)+"."+randomToken();
 return name+"="+value+"."+await signer(config,value)+"; "+flags+"; Max-Age="+Math.floor(ttl/1000);
}
export async function validSolarHubSession(config,enabled,cookie,now=Date.now()){
 if(!enabled||!HEX.test(config.MCP_HUB_SESSION_KEY??"")||typeof cookie!=="string")return false;
 const values=cookie.split(";").map(v=>v.trim()).filter(v=>v.startsWith(name+"="));
 if(values.length!==1)return false;
 const val=values[0].slice(name.length+1),m=FORMAT.exec(val);
 if(!m||Number(m[1])<=now||Number(m[1])>now+ttl)return false;
 try{return timingSafeString(m[3],await signer(config,m[1]+"."+m[2]))}catch{return false}
}
