CREATE TABLE `draws` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`prize` text NOT NULL,
	`names` text NOT NULL,
	`total` integer NOT NULL,
	`created` integer NOT NULL,
	`ends` integer,
	`winner` text
);
