import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
export function createDB(path='data/monitor.sqlite'){
 if(path!==':memory:') mkdirSync(dirname(path),{recursive:true,mode:0o700});
 const sqlite=new DatabaseSync(path);
 if(path!==':memory:') chmodSync(path,0o600);
 sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 const migration=readFileSync(new URL('../drizzle/0000_mcp_invocation_monitor.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint','').replaceAll('CREATE TABLE ','CREATE TABLE IF NOT EXISTS ').replaceAll('CREATE INDEX ','CREATE INDEX IF NOT EXISTS ');
 sqlite.exec(migration);
 sqlite.exec(readFileSync(new URL("../drizzle/0002_route_health.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0003_route_preferences.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0004_daily_route_budgets.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0005_client_display.sql",import.meta.url),"utf8"));
 // Upgrade existing local databases once; preserve all client metadata atomically.
 sqlite.exec("BEGIN IMMEDIATE");
 try{
  const definition=sqlite.prepare("SELECT sql FROM sqlite_master WHERE type=\'table\' AND name=\'mcp_client_display\'").get()?.sql??"";
  if(!definition.includes("\'dialogue\'"))sqlite.exec(readFileSync(new URL("../drizzle/0013_dialogue_client_display.sql",import.meta.url),"utf8"));
  sqlite.exec("COMMIT");
 }catch(error){sqlite.exec("ROLLBACK");throw error;}
 sqlite.exec(readFileSync(new URL("../drizzle/0006_monitor_indexes.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0007_siri_preferences.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0008_official_quota_snapshots.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0009_monitor_failure_reset.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0012_official_balance_sync.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0014_dialogue_preferences.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0015_app_release_manifest.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0016_async_jobs.sql",import.meta.url),"utf8"));
 if(!sqlite.prepare("PRAGMA table_info(solar_async_jobs)").all().some(c=>c.name==="kind")){sqlite.exec("BEGIN IMMEDIATE");try{sqlite.exec(readFileSync(new URL("../drizzle/0017_async_workflow_progress.sql",import.meta.url),"utf8"));sqlite.exec("COMMIT")}catch(e){sqlite.exec("ROLLBACK");throw e}}
 sqlite.exec(readFileSync(new URL("../drizzle/0018_dialogue_connection_codes.sql",import.meta.url),"utf8"));
 if(!sqlite.prepare("PRAGMA table_info(dialogue_connection_codes)").all().some(c=>c.name==="format_version"))sqlite.exec(readFileSync(new URL("../drizzle/0019_dialogue_code_version.sql",import.meta.url),"utf8"));
 sqlite.exec(readFileSync(new URL("../drizzle/0020_sf_skill_confirmation.sql",import.meta.url),"utf8"));
 sqlite.prepare("DELETE FROM route_daily_usage WHERE utc_day < date('now','-7 days')").run();
 sqlite.prepare('DELETE FROM mcp_invocations WHERE started_at < ?').run(Date.now()-7*86400000);
 const DB={prepare(sql){return{bind(...params){return{sql,params,async run(){return sqlite.prepare(sql).run(...params)},async all(){return {results:sqlite.prepare(sql).all(...params)}}}}}},async batch(statements){sqlite.exec('BEGIN IMMEDIATE');try{const result=statements.map(s=>/^\s*SELECT/i.test(s.sql)?{results:sqlite.prepare(s.sql).all(...s.params)}:sqlite.prepare(s.sql).run(...s.params));sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}};
 return {DB,close:()=>sqlite.close()};
}
