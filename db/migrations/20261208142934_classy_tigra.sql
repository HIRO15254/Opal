CREATE TABLE `claude_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`model` text NOT NULL,
	`effort` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`cache_write_tokens` integer NOT NULL,
	`cache_read_tokens` integer NOT NULL,
	`cost_usd` real NOT NULL,
	`ok` integer NOT NULL,
	`error` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `claude_usage_created_idx` ON `claude_usage` (`created_at`);--> statement-breakpoint
CREATE INDEX `claude_usage_user_idx` ON `claude_usage` (`user_id`,`id`);--> statement-breakpoint
-- Keep the usage history (and so this month's budget) when genui_usage is dropped.
INSERT INTO `claude_usage` (`id`, `user_id`, `model`, `effort`, `input_tokens`, `output_tokens`, `cache_write_tokens`, `cache_read_tokens`, `cost_usd`, `ok`, `error`, `created_at`)
SELECT `id`, `user_id`, `model`, `effort`, `input_tokens`, `output_tokens`, `cache_write_tokens`, `cache_read_tokens`, `cost_usd`, `ok`, `error`, `created_at` FROM `genui_usage`;