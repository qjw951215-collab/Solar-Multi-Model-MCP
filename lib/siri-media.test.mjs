import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSiriMedia,allowedMediaRoute,MAX_MEDIA_BYTES} from './siri-media.mjs';
import {googleMediaCount,googleChat} from './google-transport.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3l8AAAAASUVORK5CYII=';
test('only bounded inline media with allowed MIME and dimensions accepted',()=>{
 const media=parseSiriMedia({mime_type:'image/png',data:png});
 assert.ok(media?.image);assert.ok(allowedMediaRoute('cf_llama4',media));assert.ok(allowedMediaRoute('gemini',media));assert.ok(!allowedMediaRoute('sf_glm',media));
 assert.equal(parseSiriMedia({mime_type:'image/png',data:'https://example.com/a.png'}),null);
 assert.equal(parseSiriMedia({mime_type:'image/jpeg',data:png}),null);
 assert.equal(parseSiriMedia({mime_type:'image/png',data:png,url:'https://example.com'}),null);
 assert.equal(parseSiriMedia({mime_type:'image/png',data:'A'.repeat(4*Math.ceil(MAX_MEDIA_BYTES/3)+4)}),null);
 const oversized=Buffer.from(png,'base64');oversized.writeUInt32BE(2049,16);
 assert.equal(parseSiriMedia({mime_type:'image/png',data:oversized.toString('base64')}),null);
 const pdf=parseSiriMedia({mime_type:'application/pdf',data:Buffer.from('%PDF-1.7\nsynthetic').toString('base64')});
 assert.ok(pdf&&!pdf.image);assert.ok(!allowedMediaRoute('cf_llama4',pdf));
});
test('Google media count and inference use native inlineData, no URL or tools',async()=>{
 const media=parseSiriMedia({mime_type:'image/png',data:png}),seen=[];
 const fetcher=async(url,init)=>{seen.push(url);const body=JSON.parse(init.body);
 assert.equal(body.contents[0].parts[1].inlineData.mimeType,'image/png');assert.equal(body.contents[0].parts[1].inlineData.data,png);
 assert.equal(body.tools,undefined);assert.equal(init.redirect,'manual');
 assert.equal(!!init.signal,url.endsWith(':countTokens'));
 return url.endsWith(':countTokens')?Response.json({totalTokens:100}):Response.json({candidates:[{content:{parts:[{text:'OK'}]}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:2}})};
 const opts={model:'gemini-3.5-flash-lite',key:'fake-key',prompt:'test',media,fetcher,maxTokens:100,thinkingLevel:'MINIMAL'};
 assert.equal((await googleMediaCount(opts)).reserve,637);
 assert.equal((await googleChat(opts)).answer,'OK');
 assert.equal(seen.length,2);
});
