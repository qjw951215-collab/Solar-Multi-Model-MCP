-- Independent, revocable device credentials. Neither master credentials nor
-- cleartext issued credentials are persisted.
CREATE TABLE IF NOT EXISTS dialogue_connection_codes (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
