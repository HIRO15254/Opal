CREATE TABLE `boards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tournament_id` integer NOT NULL,
	`board_no` integer NOT NULL,
	`dealer` text NOT NULL,
	`vulnerable` text NOT NULL,
	`deal` text NOT NULL,
	`status` text NOT NULL,
	`declarer` text,
	`contract` text,
	`tricks` integer,
	`score` real,
	`rank` integer,
	`participant_count` integer,
	`raw_score` integer,
	`lead` text,
	`auction` text,
	`play` text,
	`contract_groups` text,
	`round_number` integer,
	`match_board_number` integer,
	`imp_delta` real,
	`opponent_contract` text,
	`opponent_raw_score` integer,
	`opponent_tricks` integer,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `boards_tournament_idx` ON `boards` (`tournament_id`,`board_no`);--> statement-breakpoint
CREATE TABLE `matches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tournament_id` integer NOT NULL,
	`round` integer NOT NULL,
	`source_match_id` text NOT NULL,
	`status` text NOT NULL,
	`boards` integer NOT NULL,
	`opponent_id` text,
	`our_score` real,
	`their_score` real,
	`winner_id` text,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `matches_tournament_idx` ON `matches` (`tournament_id`);--> statement-breakpoint
CREATE TABLE `tournaments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`source` text DEFAULT 'funbridge' NOT NULL,
	`source_id` text NOT NULL,
	`name` text NOT NULL,
	`date` text NOT NULL,
	`family` text NOT NULL,
	`kind` text,
	`scoring` text NOT NULL,
	`hero_seat` text DEFAULT 'S' NOT NULL,
	`board_count` integer NOT NULL,
	`played_board_count` integer NOT NULL,
	`all_played` integer NOT NULL,
	`participant_count` integer,
	`rank` integer,
	`score` real,
	`level` text,
	`region` text,
	`coefficient` text,
	`awarded` real,
	`period_start_at` text,
	`period_end_at` text,
	`outcome` text,
	`end_at` text,
	`played_at` text,
	`imported_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tournaments_user_source_idx` ON `tournaments` (`user_id`,`source`,`source_id`);--> statement-breakpoint
CREATE INDEX `tournaments_user_date_idx` ON `tournaments` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` integer,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`password` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`userId`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`token` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`userId`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`image` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);