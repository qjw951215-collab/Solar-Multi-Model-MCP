-- Account-scoped provider request throttling. No response body or credentials.
CREATE TABLE IF NOT EXISTS official_balance_sync_attempts (
  provider TEXT PRIMARY KEY,
  attempted_at INTEGER NOT NULL
);
