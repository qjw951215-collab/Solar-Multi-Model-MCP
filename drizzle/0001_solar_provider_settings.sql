CREATE TABLE IF NOT EXISTS solar_provider_settings (
 provider TEXT PRIMARY KEY NOT NULL,
 iv TEXT NOT NULL,
 ciphertext TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
