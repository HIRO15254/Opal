CREATE TABLE `board_work` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`board_key` text NOT NULL,
	`engine` integer NOT NULL,
	`solved` text,
	`tries` integer DEFAULT 1 NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `board_work_user_key_idx` ON `board_work` (`user_id`,`board_key`);