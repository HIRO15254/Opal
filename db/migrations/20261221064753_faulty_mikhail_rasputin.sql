CREATE TABLE `review_questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`board_key` text NOT NULL,
	`reviewed_at` text NOT NULL,
	`decision` text NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`cost_usd` real NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `review_questions_user_key_idx` ON `review_questions` (`user_id`,`board_key`);--> statement-breakpoint
ALTER TABLE `board_reviews` ADD `sheet` text;