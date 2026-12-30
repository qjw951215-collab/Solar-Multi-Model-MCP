import test from "node:test";
import assert from "node:assert/strict";
import {mediaLimits,maxMcpBody,maxPromptChars,maxTextBody,readBoundedJson,mapBounded,MiB} from "./request-limits.mjs";
test("large but bounded transport values are explicit, not model token limits",()=>{
 assert.equal(maxPromptChars(),2000000);
 assert.equal(maxPromptChars({SOLAR_TEXT_MAX_CHARS:"4000000"}),4000000);
 assert.equal(maxPromptChars({SOLAR_TEXT_MAX_CHARS:"999999999999"}),2000000);
 assert.equal(maxTextBody(),8*MiB);
 assert.equal(mediaLimits().maxBytes,8*MiB);
 assert.ok(maxMcpBody()>=8*MiB+4*Math.ceil(8*MiB/3));
 assert.ok(maxMcpBody({SOLAR_TEXT_BODY_MAX_BYTES:String(16*MiB),SOLAR_MEDIA_MAX_BYTES:String(12*MiB)})<=20*MiB);
});
test("bounded chunked JSON rejects actual bytes before complete read and reports invalid JSON separately",async()=>{
 const valid=new Request('https://example.test',{method:"POST",body:JSON.stringify({x:"内容".repeat(5000)})});
 const {body,size}=await readBoundedJson(valid,32000,{withSize:true});assert.equal(body.x.length,10000);assert.ok(size>30000);
 const oversized=new Request('https://example.test',{method:"POST",duplex:"half",body:new ReadableStream({start(c){c.enqueue(new Uint8Array(8));c.enqueue(new Uint8Array(8));c.close()}})});
 await assert.rejects(readBoundedJson(oversized,10),{code:"BODY_TOO_LARGE",status:413});
 await assert.rejects(readBoundedJson(new Request('https://example.test',{method:"POST",body:"invalid"}),128),{code:"INVALID_JSON",status:400});
});
test("bounded parallel mapping keeps every requested result in input order",async()=>{
 let active=0,max=0;
 const out=await mapBounded([0,1,2,3,4,5,6],3,async i=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,7-i));active--;return i*i});
 assert.deepEqual(out,[0,1,4,9,16,25,36]);assert.ok(max<=3);
});
