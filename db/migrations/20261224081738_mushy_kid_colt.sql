-- void:allow-destructive
CREATE TABLE `board_figures` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`board_key` text NOT NULL,
	`version` integer NOT NULL,
	`double` text NOT NULL,
	`guesses` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `board_figures_user_key_idx` ON `board_figures` (`user_id`,`board_key`);--> statement-breakpoint
ALTER TABLE `board_reviews` DROP COLUMN `lab`;