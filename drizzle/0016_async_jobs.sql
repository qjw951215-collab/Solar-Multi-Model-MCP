-- Private encrypted short-lived job data, never copied into inference logs.
CREATE TABLE IF NOT EXISTS solar_async_jobs (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, fingerprint TEXT NOT NULL,
 state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, cancel_requested INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS solar_async_payloads (
 job_id TEXT NOT NULL, kind TEXT NOT NULL, seq INTEGER NOT NULL,
 iv TEXT NOT NULL, ciphertext TEXT NOT NULL,
 PRIMARY KEY(job_id,kind,seq)
);
CREATE INDEX IF NOT EXISTS solar_async_expiry ON solar_async_jobs(expires_at);
