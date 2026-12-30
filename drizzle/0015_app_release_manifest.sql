-- Owner attested APP release metadata only; no credentials or dialogue contents.
CREATE TABLE IF NOT EXISTS app_release_manifest (
 id INTEGER PRIMARY KEY CHECK(id=1),
 manifest_json TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
