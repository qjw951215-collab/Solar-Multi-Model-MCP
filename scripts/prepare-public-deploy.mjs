import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Cloudflare's public deploy wizard writes account-specific resource IDs into
// the buyer's cloned root config. Never import its vars, routes, or secrets.
export function readJsonc(text) {
  const stripped = text.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, token => token[0] === '"' ? token : " ");
  return JSON.parse(stripped.replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, token => token === "," ? "" : token));
}
export function publicConfig(source) {
  const db = source.d1_databases?.filter(x => x.binding === "DB") ?? [];
  const kv = source.kv_namespaces?.filter(x => x.binding === "OAUTH_KV") ?? [];
  if (db.length !== 1 || kv.length !== 1 ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(db[0].database_id ?? "") ||
      !/^[0-9a-f]{32}$/i.test(kv[0].id ?? "") ||
      !db[0].database_name ||
      !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(source.name ?? "")) {
    throw new Error("请先在自己的 Cloudflare 账户创建并绑定 DB / OAUTH_KV，填写有效资源 ID；未发布任何 Worker。");
  }
  return {
    $schema: "./node_modules/wrangler/config-schema.json",
    name: source.name,
    main: "worker/index.mjs",
    compatibility_date: source.compatibility_date,
    compatibility_flags: ["nodejs_compat"],
    workers_dev: true,
    preview_urls: false,
    keep_vars: true,
    vars: {SOLAR_PAID_ONLY: "false", SOLAR_LOCAL_QUOTAS: "on", SOLAR_SF_PRIORITY: "free"},
    assets: {directory: "./dist", binding: "ASSETS", run_worker_first: true},
    d1_databases: [{binding: "DB", database_name: db[0].database_name, database_id: db[0].database_id, migrations_dir: "./drizzle"}],
    kv_namespaces: [{binding: "OAUTH_KV", id: kv[0].id}],
    version_metadata: {binding:"CF_VERSION_METADATA"},
    observability: {enabled: false},
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = publicConfig(readJsonc(readFileSync("wrangler.jsonc", "utf8")));
  writeFileSync("wrangler.public.generated.jsonc", JSON.stringify(config, null, 2) + "\n", {mode: 0o600});
  console.log("公开独立部署配置已生成；默认保留本地保护，不自动开启付费模型。");
}
