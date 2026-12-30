-- Private owner-configured App default; model metadata only.
CREATE TABLE IF NOT EXISTS dialogue_preferences (
 id INTEGER PRIMARY KEY CHECK(id=1),
 config_json TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
