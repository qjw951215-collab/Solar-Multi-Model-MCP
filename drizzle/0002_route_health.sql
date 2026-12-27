CREATE TABLE IF NOT EXISTS route_health (
  route_id TEXT PRIMARY KEY,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_status TEXT,
  last_error_code INTEGER,
  cooldown_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
