CREATE TABLE `numbered_links` (
	`drawId` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	FOREIGN KEY (`drawId`) REFERENCES `numbered_draws`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `numbered_links_slug_unique` ON `numbered_links` (`slug`);
--> statement-breakpoint
INSERT OR IGNORE INTO numbered_links(drawId,slug) SELECT id,'sorteio-'||lower(hex(randomblob(8))) FROM numbered_draws;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_public_link AFTER INSERT ON numbered_draws BEGIN
 INSERT INTO numbered_links(drawId,slug) VALUES(NEW.id,coalesce(json_extract(NEW.config,'$.publicName'),'sorteio')||'-'||lower(hex(randomblob(6))));
END;
