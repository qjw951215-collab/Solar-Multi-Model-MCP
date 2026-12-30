-- Preserve metadata and extend the fixed client-family CHECK constraint.
CREATE TABLE mcp_client_display_next (
 scope TEXT NOT NULL,
 event_id TEXT NOT NULL,
 family TEXT NOT NULL CHECK(family IN ('solar','dialogue','chatgpt','claude','gemini','doubao','deepseek','cursor','copilot','cherry','other')),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(scope,event_id)
);
INSERT INTO mcp_client_display_next(scope,event_id,family,updated_at)
 SELECT scope,event_id,family,updated_at FROM mcp_client_display;
DROP TABLE mcp_client_display;
ALTER TABLE mcp_client_display_next RENAME TO mcp_client_display;
CREATE INDEX mcp_client_display_time ON mcp_client_display(updated_at);
