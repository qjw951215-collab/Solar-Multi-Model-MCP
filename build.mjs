import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await build({entryPoints:['web/main.tsx'],bundle:true,minify:true,format:'esm',outfile:'dist/app.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},legalComments:'linked'});
await copyFile('web/index.html','dist/index.html');
await copyFile('web/design-tokens.css','dist/design-tokens.css');
console.log('Dashboard built in dist/');
