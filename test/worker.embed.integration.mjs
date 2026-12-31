import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
// Local Miniflare dispatch only, not real hosts or provider requests.
const origin='https://model.test-account.workers.dev',hub='https://hub.test-account.workers.dev';
const password=randomBytes(32).toString('hex');
const mf=new Miniflare(convertV4MiniflareOptions({
 modules:true,scriptPath:'.worker-build/index.js',compatibilityDate:'2026-12-24',
 compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],kvNamespaces:['OAUTH_KV'],d1Databases:['DB'],
 bindings:{MCP_ACCESS_TOKEN:password,MCP_SETTINGS_ENCRYPTION_KEY:randomBytes(32).toString('hex'),MCP_HUB_ISSUER:hub,MCP_HUB_PUBLIC_URL:origin,MCP_HUB_EMBED_ENABLED:'true'},
 outboundService:()=>{throw Error('No external request admitted in this test')},
 serviceBindings:{ASSETS:async req=>{const path=new URL(req.url).pathname;return new Response(await readFile('dist'+(path==='/'?'/index.html':path)),{headers:{'Content-Type':path.endsWith('.html')?'text/html':'text/plain'}})}}
}));
const frame={'Sec-Fetch-Dest':'iframe','Sec-Fetch-Site':'same-site'};
const r=(path,opts={})=>mf.dispatchFetch(origin+path,{redirect:'manual',...opts});
try{
 const loggedOut=await r('/monitor',{headers:frame});
 assert.equal(loggedOut.status,200);assert.equal(loggedOut.headers.get('X-Frame-Options'),'DENY');
 assert.match(loggedOut.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 assert.doesNotMatch(await loggedOut.text(),/data-hub-embedded/);
 const login=await r('/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({token:password})});
 assert.equal(login.status,303);const cookie=login.headers.get('Set-Cookie')?.split(';')[0];assert.ok(cookie);
 const standalone=await r('/monitor',{headers:{cookie}});
 assert.equal(standalone.status,200);assert.equal(standalone.headers.get('X-Frame-Options'),'DENY');
 assert.match(standalone.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 const embedded=await r('/monitor',{headers:{cookie,...frame}});
 assert.equal(embedded.status,200);assert.equal(embedded.headers.get('X-Frame-Options'),null);
 assert.ok(embedded.headers.get('Content-Security-Policy').includes('frame-ancestors '+hub));
 assert.match(embedded.headers.get('Content-Security-Policy'),/form-action 'self'/);
 assert.match(await embedded.text(),/<html data-hub-embedded(?:\s|>)/);
 const cross=await r('/monitor',{headers:{cookie,...frame,'Sec-Fetch-Site':'cross-site'}});
 assert.equal(cross.headers.get('X-Frame-Options'),'DENY');assert.match(cross.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 const health=await r('/health',{headers:{cookie,...frame}});
 assert.equal(health.headers.get('X-Frame-Options'),'DENY');
 console.log('PASS real local Worker: unauthenticated and standalone deny framing, other sites deny, authenticated monitor exact hub CSP only.');
}finally{await mf.dispose()}
