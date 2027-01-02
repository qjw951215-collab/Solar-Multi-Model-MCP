-- Optional owner-reviewed, exact route-setting intent; no credentials/content.
CREATE TABLE IF NOT EXISTS native_model_route_intents (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_id TEXT NOT NULL,
 route_id TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 confirm_tier INTEGER NOT NULL CHECK(confirm_tier IN (0,1)), expected_revision INTEGER,
 state TEXT NOT NULL CHECK(state IN ('pending','approved','denied','stale')),
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 decided_at INTEGER, decision_id TEXT, UNIQUE(owner,request_id)
);
CREATE INDEX IF NOT EXISTS native_route_intent_owner_expiry ON native_model_route_intents(owner,expires_at);
