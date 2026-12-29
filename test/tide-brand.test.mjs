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
 for(const color of ['#D9C3DC','#E7C8BC','#B8D8D1','#070B18','#111027','#09191F'])assert.ok(css.includes(color));
 assert.match(css,/prefers-color-scheme:dark/);assert.match(css,/prefers-reduced-transparency:reduce/);
});
