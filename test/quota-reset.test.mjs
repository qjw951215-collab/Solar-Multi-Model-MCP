import {test} from "node:test";
import assert from "node:assert/strict";
import {fixedQuotaReset,fixedQuotaRows,formatCountdown} from "../web/quota-reset.mjs";
const at=s=>Date.parse(s);
test("fixed provider reset schedules convert to Beijing correctly",()=>{
 const now=at("2026-12-28T13:10:00Z");
 for(const [id,nextAt,beijingTime,countdown] of [
  ["amd","2026-12-28T16:00:00Z","00:00","02:50:00"],
  ["cloudflare","2026-12-29T00:00:00Z","08:00","10:50:00"],
  ["openrouter","2026-12-29T00:00:00Z","08:00","10:50:00"],
  ["orcarouter","2026-12-29T00:00:00Z","08:00","10:50:00"],
  ["google","2026-12-29T08:00:00Z","16:00","18:50:00"]
 ]){
  const q=fixedQuotaReset(id,now);
  assert.equal(q.nextAt,at(nextAt));assert.equal(q.beijingTime,beijingTime);
  assert.equal(q.countdown,countdown);assert.equal(q.beijingDate,"2026-12-29");
 }
});
test("Gemini uses the offset at next Pacific midnight, including both DST transitions",()=>{
 for(const [now,next,time,countdown] of [
  ["2027-03-14T08:00:00Z","2027-03-15T07:00:00Z","15:00","23:00:00"],
  ["2027-11-07T07:00:00Z","2027-11-08T08:00:00Z","16:00","25:00:00"],
  ["2027-07-01T05:00:00Z","2027-07-01T07:00:00Z","15:00","02:00:00"]
 ]){
  const q=fixedQuotaReset("google",at(now));
  assert.equal(q.nextAt,at(next));assert.equal(q.beijingTime,time);assert.equal(q.countdown,countdown);
 }
});
test("countdown reaches the next day correctly, including sub-second and year rollover",()=>{
 const before=fixedQuotaReset("cloudflare",at("2026-12-31T23:59:59.999Z"));
 assert.equal(before.countdown,"00:00:01");assert.equal(before.beijingDate,"2027-01-01");
 const after=fixedQuotaReset("cloudflare",at("2027-01-01T00:00:00Z"));
 assert.equal(after.countdown,"24:00:00");assert.equal(after.beijingDate,"2027-01-02");
 assert.equal(formatCountdown(0),"00:00:00");
});
test("no invented daily timer for non-fixed plans or unconfigured providers",()=>{
 for(const id of ["siliconflow","groq","nim","ark","zai","unknown","__proto__"])assert.equal(fixedQuotaReset(id,Date.now()),null);
 assert.equal(fixedQuotaReset("google",NaN),null);
 const rows=fixedQuotaRows([{id:"google",state:"console"},{id:"cloudflare",state:"unconfigured"},{id:"amd",state:"unavailable"},{id:"groq",state:"console"},{id:"openrouter",state:"live"},{id:"orcarouter",state:"limit_only"}],at("2026-12-28T13:10:00Z"));
 assert.deepEqual(rows.map(x=>x.provider.id),["amd","openrouter","orcarouter","google"]);
});
