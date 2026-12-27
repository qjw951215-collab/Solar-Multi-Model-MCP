-- Fixed, cosmetic client-family codes only, never store raw client names/IDs.
CREATE TABLE IF NOT EXISTS mcp_client_display (
 scope TEXT NOT NULL,
 event_id TEXT NOT NULL,
 family TEXT NOT NULL CHECK(family IN ('solar','chatgpt','claude','gemini','doubao','deepseek','cursor','copilot','cherry','other')),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(scope,event_id)
);
CREATE INDEX IF NOT EXISTS mcp_client_display_time ON mcp_client_display(updated_at);
