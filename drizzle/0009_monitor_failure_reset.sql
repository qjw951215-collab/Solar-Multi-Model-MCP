-- Display-only checkpoint. Preserve invocation history, model cooldowns and billing.
CREATE TABLE IF NOT EXISTS monitor_failure_reset (
 scope TEXT PRIMARY KEY NOT NULL,
 reset_at INTEGER NOT NULL
);
