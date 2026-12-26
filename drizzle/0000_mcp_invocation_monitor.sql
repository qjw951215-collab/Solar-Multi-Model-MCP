CREATE TABLE `mcp_invocations` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`tool` text NOT NULL,
	`model` text NOT NULL,
	`provider` text NOT NULL,
	`state` text NOT NULL,
	`started_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`dispatched` integer DEFAULT 0 NOT NULL,
	`duration_ms` integer,
	`input_tokens` integer,
	`output_tokens` integer,
	`cost_usd` real,
	`http_status` integer,
	`error_code` text
);
--> statement-breakpoint
CREATE INDEX `mcp_invocations_scope_time` ON `mcp_invocations` (`scope`,`started_at`);--> statement-breakpoint
CREATE INDEX `mcp_invocations_scope_tool_time` ON `mcp_invocations` (`scope`,`tool`,`started_at`);