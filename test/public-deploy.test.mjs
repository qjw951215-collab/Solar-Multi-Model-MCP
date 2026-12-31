import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {publicConfig, readJsonc} from "../scripts/prepare-public-deploy.mjs";

const root = readJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const fixture = {
  ...root, name: "buyer-solar", vars: {...root.vars, API_KEY: "fake-not-a-secret", PUBLIC_ORIGIN: "https://wrong.example"},
  routes: [{pattern: "wrong.example/*", zone_name: "wrong.example"}],
  d1_databases: [{binding: "DB", database_name: "buyer-db", database_id: "12345678-abcd-1234-abcd-123456789abc", preview_database_id: "not-own"}],
  kv_namespaces: [{binding: "OAUTH_KV", id: "abcdef0123456789abcdef0123456789", preview_id: "not-own"}],
};
test("public config retains only buyer resource IDs and safe vars, not author profile", () => {
  const c = publicConfig(fixture);
  assert.equal(c.name, "buyer-solar");
  assert.deepEqual(c.vars, {SOLAR_PAID_ONLY: "false", SOLAR_LOCAL_QUOTAS: "on", SOLAR_SF_PRIORITY: "free", XT_CONNECTION_CODE_V2_ONLY: "true"});
  assert.equal(c.d1_databases[0].database_name, "buyer-db");
  assert.equal(c.d1_databases[0].database_id, fixture.d1_databases[0].database_id);
  assert.equal(c.kv_namespaces[0].id, fixture.kv_namespaces[0].id);
  assert.equal(c.routes, undefined);
  assert.equal(c.d1_databases[0].preview_database_id, undefined);
  assert.equal(c.kv_namespaces[0].preview_id, undefined);
  assert.equal(c.assets.binding, "ASSETS");
});
test("initial missing, malformed or duplicated resource IDs fail closed", () => {
  assert.throws(() => publicConfig(root));
  assert.throws(() => publicConfig({...fixture, kv_namespaces: []}));
  assert.throws(() => publicConfig({...fixture, d1_databases: [...fixture.d1_databases,...fixture.d1_databases]}));
  assert.throws(() => publicConfig({...fixture, name: "https://wrong.example"}));
  assert.throws(() => publicConfig({...fixture, d1_databases: [{...fixture.d1_databases[0],database_id:"wrong"}]}));
});
test("JSONC comments, trailing comma, and URLs parse safely", () => {
  assert.deepEqual(readJsonc('{"url":"https://example.org/","v":1, /* comment */}'), {url:"https://example.org/",v:1});
});
test("public command migrates buyer DB before deployment; existing production command retained", () => {
  const p=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
  assert.match(p.scripts.deploy,/prepare-public-deploy.*migrations apply DB --remote.*&& wrangler deploy --config wrangler.public.generated.jsonc/);
  assert.equal(p.scripts["deploy:worker"],"npm run build && wrangler d1 migrations apply solar-mcp-monitor --remote && wrangler deploy");
});
