CREATE TABLE `board_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`board_key` text NOT NULL,
	`reading` text NOT NULL,
	`review` text,
	`claims` text,
	`model` text NOT NULL,
	`cost_usd` real NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `board_reviews_user_key_idx` ON `board_reviews` (`user_id`,`board_key`);