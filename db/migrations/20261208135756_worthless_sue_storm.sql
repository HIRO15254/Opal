ALTER TABLE `tournaments` ADD `parent_source_id` text;--> statement-breakpoint
ALTER TABLE `tournaments` ADD `completed` integer DEFAULT false NOT NULL;