ALTER TABLE `draws` ADD `commitment` text;--> statement-breakpoint
ALTER TABLE `draws` ADD `nonce` text;--> statement-breakpoint
ALTER TABLE `draws` ADD `rosterHash` text;--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draws_sealed_update BEFORE UPDATE ON draws
WHEN OLD.ends IS NOT NULL BEGIN SELECT RAISE(ABORT,'sealed draw'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draws_sealed_delete BEFORE DELETE ON draws
WHEN OLD.ends IS NOT NULL BEGIN SELECT RAISE(ABORT,'sealed draw'); END;
