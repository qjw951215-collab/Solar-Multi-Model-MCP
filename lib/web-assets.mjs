// Only build-generated, content-fingerprinted static assets may be cached. Private
// HTML, API responses, OAuth and unversioned assets remain no-store.
export const fingerprintedAsset=path=>/^\/(?:app\.[a-f0-9]{16}\.(?:js|css)|brand\.[a-z0-9-]+\.[a-f0-9]{16}\.(?:svg|png|webp)|brand-fallback\.[a-f0-9]{16}\.json)$/.test(path);
export const assetContentType=path=>path.endsWith(".js")?"text/javascript; charset=utf-8":path.endsWith(".svg")?"image/svg+xml":path.endsWith(".png")?"image/png":path.endsWith(".webp")?"image/webp":path.endsWith(".json")?"application/json; charset=utf-8":"text/css; charset=utf-8";
export const immutableAssetCache="private, max-age=31536000, immutable";

// Runs before the app module downloads/parses. Only an authenticated,
// same-origin no-store metadata GET, never persistent storage or inference.
export const dashboardBootstrap='(()=>{const c=new AbortController();const t=setTimeout(()=>c.abort(),15000);window.__solarBoot={controller:c,response:fetch("/api/monitor?view=summary",{credentials:"same-origin",cache:"no-store",signal:c.signal}).catch(()=>null).finally(()=>clearTimeout(t))}})();';

export const dashboardBootstrapHash="sha256-Gc4brATUj/NT//HrteZiSbZtKZyBxclhz9qVZJh/gN8=";
export const dashboardPolicy=policy=>policy.replace("script-src 'self'","script-src 'self' '"+dashboardBootstrapHash+"'");
