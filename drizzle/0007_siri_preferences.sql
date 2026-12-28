CREATE TABLE IF NOT EXISTS siri_preferences (
  id INTEGER PRIMARY KEY CHECK(id=1),
  config_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sf_balance_snapshot (
  id INTEGER PRIMARY KEY CHECK(id=1),
  balance_text TEXT NOT NULL,
  checked_at INTEGER NOT NULL
);
