import {build} from 'esbuild';
import {mkdir,copyFile,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {brandAssets} from './web/brand-assets.mjs';
import {dashboardBootstrap,dashboardBootstrapHash} from './lib/web-assets.mjs';
import {tideRibbonPath,tideBrandHead} from './lib/web-brand.mjs';
await mkdir('dist',{recursive:true});
const tideRibbon=await readFile('web/tide-ribbon.webp');
if(!tideRibbonPath.includes(createHash('sha256').update(tideRibbon).digest('hex').slice(0,16)))throw Error('Tide artwork fingerprint mismatch');
for(const file of await readdir('dist'))if(/^brand\.tide-ribbon\.[a-f0-9]{16}\.webp$/.test(file))await rm('dist/'+file);
await writeFile('dist'+tideRibbonPath,tideRibbon);
// Extract the existing exact logo bytes into immutable same-origin assets.
// Large unused data URIs no longer need to be parsed in the first app bundle.
const brands={};
for(const file of await readdir('dist'))if(/^(?:brand\.[a-z0-9-]+\.[a-f0-9]{16}\.(svg|png)|brand-fallback\.[a-f0-9]{16}\.json)$/.test(file))await rm('dist/'+file);
for(const [name,asset] of Object.entries(brandAssets)){
 const match=asset.uri.match(/^data:image\/(svg\+xml|png);base64,([A-Za-z0-9+/=]+)$/);
 if(!match||!/^[-a-z0-9]+$/.test(name))throw Error('Invalid bundled brand');
 const bytes=Buffer.from(match[2],'base64'),ext=match[1]==='png'?'png':'svg',hash=createHash('sha256').update(bytes).digest('hex').slice(0,16);
 const file='brand.'+name+'.'+hash+'.'+ext;await writeFile('dist/'+file,bytes);brands[name]={file:asset.file,uri:'/'+file};
}
// Only transfer the original inline artwork if an individual image request
// fails. Normal loads retain the small entry bundle and per-image cache.
const fallbackData=JSON.stringify(Object.fromEntries(Object.entries(brandAssets).map(([name,asset])=>[name,asset.uri])));
const fallbackPath='brand-fallback.'+createHash('sha256').update(fallbackData).digest('hex').slice(0,16)+'.json';
await writeFile('dist/'+fallbackPath,fallbackData);
const brandPlugin={name:'fingerprinted-brand-assets',setup(b){
 b.onResolve({filter:/^\.\/brand-assets\.mjs$/},()=>({path:'brands',namespace:'solar-brand'}));
 b.onLoad({filter:/.*/,namespace:'solar-brand'},()=>({contents:'export const brandAssets=Object.freeze('+JSON.stringify(brands)+');export const brandFallbackUrl='+JSON.stringify('/'+fallbackPath)+';',loader:'js'}));
}};
await build({entryPoints:['web/main.tsx'],bundle:true,minify:true,format:'esm',outfile:'dist/app.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},legalComments:'linked',plugins:[brandPlugin]});
// The content digest changes only when this asset changes. Keep old stable
// paths for local clients/tests, but new pages always load immutable URLs.
for(const file of await readdir('dist'))if(/^app\.[a-f0-9]{16}\.(js|css)$/.test(file))await rm('dist/'+file);
let html=await readFile('web/index.html','utf8');
if('sha256-'+createHash('sha256').update(dashboardBootstrap).digest('base64')!==dashboardBootstrapHash)throw Error('Dashboard bootstrap CSP hash mismatch');
html=html.replace('<!-- SOLAR_BRAND_HEAD -->',tideBrandHead);
html=html.replace('<!-- SOLAR_BOOTSTRAP -->','<script>'+dashboardBootstrap+'</script>');
for(const ext of ['js','css']){
 const data=await readFile('dist/app.'+ext),hash=createHash('sha256').update(data).digest('hex').slice(0,16);
 const file='app.'+hash+'.'+ext;
 await writeFile('dist/'+file,data);
 html=html.replace('/app.'+ext,'/'+file);
}
await writeFile('dist/index.html',html);
await copyFile('web/design-tokens.css','dist/design-tokens.css');
console.log('Dashboard built in dist/');
