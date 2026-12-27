import test from 'node:test';
import assert from 'node:assert/strict';
import {googleFailure,siriGoogleDiagnostic} from './google-diagnostics.mjs';
test('Google region failure yields only a fixed safe diagnostic',async()=>{
 const r=Response.json({error:{status:'FAILED_PRECONDITION',message:'User location is not supported for the API use.',details:[{secret:'SYNTHETIC_SECRET'}]}},{status:400});
 const error=await googleFailure(r);
 assert.equal(siriGoogleDiagnostic(error),'HTTP 400 / FAILED_PRECONDITION / Google 报告请求地区不受支持');
 assert.ok(!error.includes('SYNTHETIC_SECRET'));
});
test('invalid parameters, quota and unknown body retain HTTP status only and approved enum',async()=>{
 for(const [status,category] of [[400,'INVALID_ARGUMENT'],[429,'RESOURCE_EXHAUSTED'],[503,'UNAVAILABLE'],[400,'UNKNOWN']]){
  const error=await googleFailure(Response.json({error:{status:category,message:'SYNTHETIC_SECRET',details:[{prompt:'private synthetic text'}]}},{status}));
  assert.equal(siriGoogleDiagnostic(error),'HTTP '+status+' / '+category);
  assert.ok(!error.includes('SYNTHETIC_SECRET'));
  assert.ok(!error.includes('private synthetic text'));
 }
 assert.equal(siriGoogleDiagnostic(await googleFailure(new Response('not JSON',{status:502}))),'HTTP 502 / UNKNOWN');
 assert.equal(siriGoogleDiagnostic(await googleFailure(Response.json({error:{status:'SYNTHETIC_SECRET',message:'secret'}},{status:400}))),'HTTP 400 / UNKNOWN');
 assert.equal(siriGoogleDiagnostic(await googleFailure(new Response('x'.repeat(40000),{status:400}))),'HTTP 400 / UNKNOWN');
});
test('Siri rejects arbitrary diagnostic text and forged category',()=>{
 for(const raw of ['token=secret','Gemini API 400 (SYNTHETIC_SECRET)；未重试或切换模型。','Gemini API 400 (INVALID_ARGUMENT)；未重试或切换模型。 secret'])assert.equal(siriGoogleDiagnostic(raw),'');
 assert.equal(siriGoogleDiagnostic('Gemini 连接失败或超时；未自动重试。'),'连接失败或超时');
});
