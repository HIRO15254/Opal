CREATE TABLE `lesson_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`lesson` text NOT NULL,
	`exercise` text NOT NULL,
	`choice` text NOT NULL,
	`right` integer NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `lesson_answers_user_lesson_idx` ON `lesson_answers` (`user_id`,`lesson`);--> statement-breakpoint
CREATE TABLE `lesson_passes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`lesson` text NOT NULL,
	`passed_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lesson_passes_user_lesson_idx` ON `lesson_passes` (`user_id`,`lesson`);