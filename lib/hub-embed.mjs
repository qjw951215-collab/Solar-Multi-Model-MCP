// Opt-in framing for the five workers of one private workers.dev account only.
// Never changes authentication, CSRF, cookies, redirect URIs or data routing.
function workerAccount(value){
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.origin!==value||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;
  const m=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.workers\.dev$/.exec(u.hostname);
  return m?m[1]:null;
 }catch{return null}
}
export function sameAccountHub(hub,service){
 const a=workerAccount(hub),b=workerAccount(service);
 return !!a&&a===b&&hub!==service&&new URL(hub).hostname!==new URL(service).hostname;
}
// Fetch metadata is browser supplied. CSP is the final exact-ancestor
// enforcement; same-site alone NEVER permits another sibling to frame.
export function embeddedAdminRequest(req,env,serviceOrigin){
 const hub=env.MCP_HUB_ISSUER;
 if(env.MCP_HUB_EMBED_ENABLED!=='true'||env.MCP_HUB_PUBLIC_URL!==serviceOrigin||!sameAccountHub(hub,serviceOrigin))return null;
 if(new URL(req.url).origin!==serviceOrigin||req.headers.get('Sec-Fetch-Dest')!=='iframe'||!['same-origin','same-site'].includes(req.headers.get('Sec-Fetch-Site')))return null;
 return hub;
}
// Call ONLY after the service's ordinary owner authentication/CSRF checks,
// with a fixed authenticated management HTML response (not a login, generic
// proxy, MCP API, OAuth consent, token or other public response).
export async function embedAdminHtml(req,res,env,serviceOrigin){
 const hub=embeddedAdminRequest(req,env,serviceOrigin);
 if(!hub||!res.ok||!res.headers.get('Content-Type')?.toLowerCase().startsWith('text/html'))return res;
 const csp=res.headers.get('Content-Security-Policy');
 if(typeof csp!=='string'||!/(?:^|;\s*)frame-ancestors\s+'none'(?=;|$)/.test(csp)||res.headers.get('X-Frame-Options')?.toLowerCase()!=='deny')return res;
 const text=await res.text();
 const body=text.replace(/^(<!doctype html>\s*<html)(?=\s|>)/i,'$1 data-hub-embedded');
 const headers=new Headers(res.headers);
 if(body!==text){
  headers.delete('X-Frame-Options');
  headers.set('Content-Security-Policy',csp.replace(/(^|;\s*)frame-ancestors\s+'none'(?=;|$)/,'$1frame-ancestors '+hub));
 }
 headers.delete('Content-Length');headers.delete('ETag');headers.set('Cache-Control','no-store, private');
 headers.append('Vary','Sec-Fetch-Dest, Sec-Fetch-Site');
 return new Response(body,{status:res.status,statusText:res.statusText,headers});
}
