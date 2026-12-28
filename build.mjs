import {build} from 'esbuild';
import {mkdir,copyFile,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
await mkdir('dist',{recursive:true});
await build({entryPoints:['web/main.tsx'],bundle:true,minify:true,format:'esm',outfile:'dist/app.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},legalComments:'linked'});
// The content digest changes only when this asset changes. Keep old stable
// paths for local clients/tests, but new pages always load immutable URLs.
for(const file of await readdir('dist'))if(/^app\.[a-f0-9]{16}\.(js|css)$/.test(file))await rm('dist/'+file);
let html=await readFile('web/index.html','utf8');
for(const ext of ['js','css']){
 const data=await readFile('dist/app.'+ext),hash=createHash('sha256').update(data).digest('hex').slice(0,16);
 const file='app.'+hash+'.'+ext;
 await writeFile('dist/'+file,data);
 html=html.replace('/app.'+ext,'/'+file);
}
await writeFile('dist/index.html',html);
await copyFile('web/design-tokens.css','dist/design-tokens.css');
console.log('Dashboard built in dist/');
