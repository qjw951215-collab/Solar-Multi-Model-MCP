-- Version-tag independent XT credentials for an explicit owner cutover.
-- Existing credentials remain version 1 until the owner switches to v2-only.
ALTER TABLE dialogue_connection_codes ADD COLUMN format_version INTEGER NOT NULL DEFAULT 1 CHECK (format_version IN (1,2));
