CREATE TABLE IF NOT EXISTS miniapp_read_sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('pair','session')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS miniapp_read_sessions_expiry ON miniapp_read_sessions(expires_at);
