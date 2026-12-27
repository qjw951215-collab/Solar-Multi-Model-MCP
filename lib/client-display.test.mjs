import {test} from "node:test";
import assert from "node:assert/strict";
import {clientFamily,safeClientFamily,displayClient} from "./client-display.mjs";
test("recognizes reported host families without saving arbitrary metadata",()=>{
 for(const [n,v] of [["ChatGPT","chatgpt"],["Gemini CLI","gemini"],["Claude Code","claude"],["豆包","doubao"],["DeepSeek","deepseek"],["VS Code","copilot"],["unknown-private-name","other"]])assert.equal(clientFamily(n),v);
 assert.equal(safeClientFamily("<script>"),"other");
 assert.equal(safeClientFamily("__proto__"),"other");
});
test("center reflects active sources, last connected client, manual selection or neutral default",()=>{
 assert.equal(displayClient(["gemini"],null,"chatgpt").family,"gemini");
 assert.equal(displayClient(["gemini","claude"]).family,"multi");
 assert.equal(displayClient([],null,"gemini").family,"gemini");
 assert.equal(displayClient([],null,null).family,"solar");
 assert.equal(displayClient([],null,"chatgpt","claude").source,"manual");
 assert.equal(displayClient(["other"],null,"chatgpt").family,"other");
});
