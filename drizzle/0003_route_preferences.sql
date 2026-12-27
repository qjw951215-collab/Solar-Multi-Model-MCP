CREATE TABLE IF NOT EXISTS route_preferences (
  route_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  tier_opt_in INTEGER NOT NULL DEFAULT 0 CHECK(tier_opt_in IN (0,1)),
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS panel_preferences (
  id INTEGER PRIMARY KEY CHECK(id=1),
  legacy_tools INTEGER NOT NULL CHECK(legacy_tools IN (0,1)),
  updated_at INTEGER NOT NULL
);
