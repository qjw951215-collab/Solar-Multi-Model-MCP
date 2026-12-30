// Only a deployment-provided exact HTTPS origin. Never reflect an incoming
// redirect parameter, referrer, Host header or API credential.
export function hubDestination(env={}){
 const raw=env.MCP_HUB_ISSUER;
 if(typeof raw!=="string"||!raw||raw!==raw.trim()||raw.length>2048)return null;
 try{
  const url=new URL(raw);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/"||raw!==url.origin&&raw!==url.origin+"/")return null;
  return url.origin+"/";
 }catch{return null}
}
export function solarHubConfig(env={}){
 const keys=[env.MCP_HUB_CLIENT_SECRET,env.MCP_HUB_SESSION_KEY];
 const localSecrets=[env.MCP_ACCESS_TOKEN,env.MCP_SETTINGS_ENCRYPTION_KEY,env.SIRI_ACCESS_TOKEN,env.DIALOGUE_ACCESS_TOKEN,env.SOLAR_WEB_ADMIN_PASSWORD].filter(v=>typeof v==="string");
 if(env.MCP_HUB_CLIENT_ID!=="solar"||keys.some(k=>typeof k==="string"&&localSecrets.some(v=>v.trim().toLowerCase()===k.toLowerCase()))||env.PUBLIC_ORIGIN&&env.PUBLIC_ORIGIN!==env.MCP_HUB_PUBLIC_URL)return {};
 return {...env,MCP_HUB_LANDING_PATH:"/monitor"};
}

// Compatibility only for old standalone deployments lacking both configured
// Hub SSO and a separate admin password. Once either is configured, a model
// or MCP bearer key must not grant the human web session.
export function localWebPassword(env={},hubEnabled=false){
 const password=env.SOLAR_WEB_ADMIN_PASSWORD;
 if(password===undefined)return hubEnabled?null:(typeof env.MCP_ACCESS_TOKEN==="string"?env.MCP_ACCESS_TOKEN.trim():null);
 if(typeof password!=="string"||password!==password.trim()||password.length<32||password.length>512)return null;
 const collision=Object.entries(env).some(([key,value])=>key!=="SOLAR_WEB_ADMIN_PASSWORD"&&/(?:_API_KEY|_API_TOKEN|_ACCESS_TOKEN|_ENCRYPTION_KEY|_SECRET|_SESSION_KEY|_TOKEN)$/.test(key)&&typeof value==="string"&&value.trim().toLowerCase()===password.toLowerCase());
 return collision?null:password;
}
