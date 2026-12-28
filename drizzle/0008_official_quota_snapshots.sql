CREATE TABLE IF NOT EXISTS official_quota_snapshots (
  provider TEXT PRIMARY KEY,
  rows_json TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('official_console','official_api')),
  checked_at INTEGER NOT NULL
);
