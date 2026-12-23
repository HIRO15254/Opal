CREATE TABLE `drill_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`drill_id` integer NOT NULL,
	`question_id` integer NOT NULL,
	`choice` text NOT NULL,
	`grade` text NOT NULL,
	`loss` real NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`drill_id`) REFERENCES `drills`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `drill_questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drill_answers_user_question_idx` ON `drill_answers` (`user_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `drill_answers_drill_idx` ON `drill_answers` (`drill_id`);--> statement-breakpoint
CREATE TABLE `drill_questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text,
	`engine` text NOT NULL,
	`question` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `drill_questions_key_idx` ON `drill_questions` (`key`,`engine`);--> statement-breakpoint
CREATE TABLE `drill_stocks` (
	`key` text PRIMARY KEY NOT NULL,
	`spec` text NOT NULL,
	`engine` text NOT NULL,
	`goal` integer NOT NULL,
	`asked_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `drills` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`spec` text NOT NULL,
	`used_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drills_user_key_idx` ON `drills` (`user_id`,`key`);