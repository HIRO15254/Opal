CREATE TABLE `genui_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `genui_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`doc_id` integer,
	`model` text NOT NULL,
	`effort` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`cache_write_tokens` integer NOT NULL,
	`cache_read_tokens` integer NOT NULL,
	`web_searches` integer DEFAULT 0 NOT NULL,
	`web_fetches` integer DEFAULT 0 NOT NULL,
	`cost_usd` real NOT NULL,
	`ok` integer NOT NULL,
	`error` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`doc_id`) REFERENCES `ui_docs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `genui_usage_created_idx` ON `genui_usage` (`created_at`);--> statement-breakpoint
CREATE INDEX `genui_usage_user_idx` ON `genui_usage` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `ui_doc_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`doc_id` integer NOT NULL,
	`spec` text NOT NULL,
	`note` text NOT NULL,
	`model` text,
	`cost_usd` real,
	`sources` text,
	`user_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`doc_id`) REFERENCES `ui_docs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ui_doc_versions_doc_idx` ON `ui_doc_versions` (`doc_id`,`id`);--> statement-breakpoint
CREATE TABLE `ui_docs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`owner_id` text NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`spec` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ui_docs_part_name_idx` ON `ui_docs` (`title`) WHERE kind = 'part';--> statement-breakpoint
CREATE INDEX `ui_docs_owner_idx` ON `ui_docs` (`owner_id`,`kind`);--> statement-breakpoint
CREATE INDEX `ui_docs_public_idx` ON `ui_docs` (`kind`,`visibility`);