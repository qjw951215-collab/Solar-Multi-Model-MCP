import {test} from "node:test";
import assert from "node:assert/strict";
import {renderLoginPage} from "../lib/web-login.mjs";

test("native password autofill has standard username and masked current-password fields",()=>{
 const html=renderLoginPage();
 assert.match(html,/<title>JT 多模型 2\.3 · 安全登录<\/title>/);
 assert.match(html,/<h1>JT 多模型 2\.3<\/h1>/);
 assert.match(html,/<footer class="foot">JT 多模型 2\.3 · 正式版<\/footer>/);
 assert.match(html,/<form method="post" action="\/login" autocomplete="on">/);
 assert.match(html,/<input id="solar-account" name="username" type="text" autocomplete="username" value="SolarOS"/);
 assert.match(html,/<input id="solar-token" name="token" type="password" autocomplete="current-password" required minlength="32"/);
 assert.match(html,/<label class="autofill" for="solar-token">/);
 assert.match(html,/name="remember" value="yes" checked/);
 assert.doesNotMatch(html,/<script|localStorage|sessionStorage|value="[0-9a-f]{32,}"/i);
 assert.match(html,/跟随|color-scheme/);
});
test("failed login retains only allowlisted next location and never echoes an entered credential",()=>{
 const html=renderLoginPage({next:'"><script>alert(1)</script>',invalid:true,remember:false});
 assert.match(html,/name="next" value="\/monitor"/);
 assert.match(html,/role="alert"/);
 assert.doesNotMatch(html,/<script|alert\(1\)|name="remember" value="yes" checked/);
 assert.match(renderLoginPage({next:"/setup"}),/name="next" value="\/setup"/);
 const nodeLogin=renderLoginPage({rememberDays:1,allowRemember:false});
 assert.match(nodeLogin,/本次登录有效 1 天/);assert.doesNotMatch(nodeLogin,/name="remember"/);
});
