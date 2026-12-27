CREATE TABLE IF NOT EXISTS route_budget_limits (
  route_id TEXT PRIMARY KEY,
  max_calls INTEGER NOT NULL CHECK(max_calls BETWEEN 1 AND 1000),
  max_tokens INTEGER NOT NULL CHECK(max_tokens BETWEEN 1 AND 2000000),
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS route_daily_usage (
  utc_day TEXT NOT NULL,
  route_id TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0 CHECK(calls >= 0),
  accounted_tokens INTEGER NOT NULL DEFAULT 0 CHECK(accounted_tokens >= 0),
  PRIMARY KEY (utc_day,route_id)
);
-- Seed existing dispatches for today. No prompt or response content is read.
-- Unreported usage is conservatively counted as 4096 tokens per past dispatch.
INSERT OR IGNORE INTO route_daily_usage(utc_day,route_id,calls,accounted_tokens)
SELECT strftime('%Y-%m-%d',started_at/1000,'unixepoch'),
       substr(tool,1,length(tool)-4),count(*),
       sum(CASE WHEN input_tokens IS NOT NULL AND output_tokens IS NOT NULL
                THEN max(0,input_tokens)+max(0,output_tokens) ELSE 4096 END)
FROM mcp_invocations
WHERE dispatched=1 AND tool LIKE '%\_ask' ESCAPE '\'
  AND started_at>=CAST(strftime('%s','now','start of day') AS INTEGER)*1000
GROUP BY strftime('%Y-%m-%d',started_at/1000,'unixepoch'),substr(tool,1,length(tool)-4);
