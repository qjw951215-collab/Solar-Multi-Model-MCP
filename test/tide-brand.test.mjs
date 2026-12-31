import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tideRibbonPath,tideMark,tideFavicon,tideBrandHead} from '../lib/web-brand.mjs';
import {fingerprintedAsset,assetContentType} from '../lib/web-assets.mjs';
import {renderLoginPage} from '../lib/web-login.mjs';
test('approved Tide assets are local, compact and content-fingerprinted',async()=>{
 const b=await readFile(new URL('../web/tide-ribbon.webp',import.meta.url));
 assert.ok(b.length<60000);assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
 assert.ok(tideRibbonPath.includes(createHash('sha256').update(b).digest('hex').slice(0,16)));
 assert.ok(fingerprintedAsset(tideRibbonPath));assert.equal(assetContentType(tideRibbonPath),'image/webp');
 assert.ok(!fingerprintedAsset('/tide-ribbon.webp'));assert.match(tideMark,/^data:image\/webp;base64,/);assert.match(tideFavicon,/^data:image\/png;base64,/);
 assert.ok(renderLoginPage().includes(tideMark));assert.ok(renderLoginPage().includes(tideBrandHead));
});
test('shared themes honor system and reduced-transparency settings',async()=>{
 const css=await readFile(new URL('../web/design-tokens.css',import.meta.url),'utf8');
 // The owner approved a new cold titanium/pearl + OLED palette instead
 // of the previous pastel gradients. Test the actual appearance contract
 // and contrast, not the now-obsolete color literals alone.
 for(const color of ['#F2F5FA','#FFFFFF','#075BBF','#090C11','#121923','#80B9FF'])assert.ok(css.includes(color));
 assert.match(css,/prefers-color-scheme:dark/);assert.match(css,/prefers-reduced-transparency:reduce/);assert.match(css,/forced-colors:active/);
 assert.match(css,/--panel:var\(--panel-solid\);--nav:var\(--nav-solid\)/);
 const schemes=[css.slice(0,css.indexOf('@media(prefers-color-scheme:dark)')),css.split('@media(prefers-color-scheme:dark)')[1].split('@media(prefers-reduced-transparency:reduce)')[0]];
 const color=(scheme,token)=>scheme.match(new RegExp('--'+token+':(#[0-9A-F]{6})(?:;|\\s)','i'))?.[1];
 const luminance=hex=>{const c=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
 for(const scheme of schemes)for(const ink of ['text','muted','accent'])for(const background of ['bg','panel-solid']){
  const fg=color(scheme,ink),bg=color(scheme,background);assert.ok(fg&&bg,ink+' '+background+' needs explicit colors');
  const a=luminance(fg),b=luminance(bg);assert.ok((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)>=4.5,ink+' on '+background+' contrast');
 }
});
