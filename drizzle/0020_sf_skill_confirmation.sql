-- Independent specialist attestation; never stores the API key or user data.
CREATE TABLE IF NOT EXISTS solar_sf_skill_confirmation (
 id INTEGER PRIMARY KEY CHECK(id=1),
 key_sha256 TEXT NOT NULL CHECK(length(key_sha256)=64),
 models TEXT NOT NULL,
 confirmed_at INTEGER NOT NULL
);
