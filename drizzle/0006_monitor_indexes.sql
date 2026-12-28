-- Metadata-only indexes for fast visible-page activity polling.
-- No changes to table contents or retention policy.
CREATE INDEX IF NOT EXISTS mcp_invocations_scope_updated ON mcp_invocations(scope,updated_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS mcp_invocations_active ON mcp_invocations(scope,updated_at DESC,id DESC) WHERE state='running' AND dispatched=1;
CREATE INDEX IF NOT EXISTS mcp_invocations_completed ON mcp_invocations(scope,updated_at DESC,id DESC) WHERE state IN ('success','error') AND dispatched=1;
CREATE INDEX IF NOT EXISTS mcp_invocations_retention ON mcp_invocations(started_at);
