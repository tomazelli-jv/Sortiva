CREATE TABLE `numbered_audit` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`drawId` text NOT NULL,
	`action` text NOT NULL,
	`version` integer NOT NULL,
	`at` integer NOT NULL,
	`actor` text NOT NULL,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_draw` ON `numbered_audit` (`drawId`,`seq`);--> statement-breakpoint
CREATE TABLE `numbered_draws` (
	`id` text PRIMARY KEY NOT NULL,
	`config` text NOT NULL,
	`status` text NOT NULL,
	`version` integer NOT NULL,
	`updated` integer NOT NULL,
	`action` text NOT NULL,
	`ends` integer,
	`winner` integer,
	`participant` text,
	`nonce` text,
	`commitment` text,
	CONSTRAINT "numbered_status" CHECK(status IN ('draft','published','paused','closed','drawing','cancelled')),
	CONSTRAINT "numbered_json" CHECK(json_valid(config))
);
--> statement-breakpoint
CREATE INDEX `numbered_updated` ON `numbered_draws` (`updated`);--> statement-breakpoint
CREATE TABLE `pix_charges` (
	`orderId` text PRIMARY KEY NOT NULL,
	`externalId` text NOT NULL,
	`qr` text,
	`copyPaste` text,
	`expires` integer NOT NULL,
	`refundId` text,
	`reconciled` integer,
	FOREIGN KEY (`orderId`) REFERENCES `numbered_orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pix_charges_externalId_unique` ON `pix_charges` (`externalId`);--> statement-breakpoint
CREATE UNIQUE INDEX `pix_charges_refundId_unique` ON `pix_charges` (`refundId`);--> statement-breakpoint
CREATE TABLE `pix_events` (
	`eventId` text PRIMARY KEY NOT NULL,
	`chargeId` text NOT NULL,
	`verifiedAt` integer NOT NULL,
	`kind` text NOT NULL,
	`handledAt` integer,
	`payloadHash` text NOT NULL,
	FOREIGN KEY (`chargeId`) REFERENCES `pix_charges`(`externalId`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `numbered_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`drawId` text NOT NULL,
	`participant` text NOT NULL,
	`amount` integer NOT NULL,
	`status` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`paid` integer,
	FOREIGN KEY (`drawId`) REFERENCES `numbered_draws`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_amount" CHECK(amount>0 AND typeof(amount)='integer' AND expires>created),
	CONSTRAINT "order_state" CHECK(status IN ('pending','paid','expired','late','refunded','cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_owner` ON `numbered_orders` (`id`,`drawId`,`participant`);--> statement-breakpoint
CREATE INDEX `order_draw` ON `numbered_orders` (`drawId`,`status`);--> statement-breakpoint
CREATE TABLE `numbered_tickets` (
	`drawId` text NOT NULL,
	`number` integer NOT NULL,
	`state` text NOT NULL,
	`participant` text,
	`orderId` text,
	`reserved` integer,
	`expires` integer,
	`paid` integer,
	PRIMARY KEY(`drawId`, `number`),
	FOREIGN KEY (`drawId`) REFERENCES `numbered_draws`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`orderId`,`drawId`,`participant`) REFERENCES `numbered_orders`(`id`,`drawId`,`participant`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ticket_state" CHECK(typeof(number)='integer' AND ((state IN ('available','blocked') AND participant IS NULL AND orderId IS NULL AND paid IS NULL) OR (state IN ('reserved','sold') AND participant IS NOT NULL AND orderId IS NOT NULL AND reserved IS NOT NULL AND expires IS NOT NULL AND expires>reserved AND ((state='sold' AND paid IS NOT NULL AND paid>=reserved AND paid<expires) OR (state='reserved' AND paid IS NULL)))))
);
--> statement-breakpoint
CREATE INDEX `ticket_summary` ON `numbered_tickets` (`drawId`,`state`,`expires`);--> statement-breakpoint
CREATE INDEX `ticket_owner` ON `numbered_tickets` (`drawId`,`participant`);
--> statement-breakpoint
CREATE TRIGGER numbered_no_sold_update BEFORE UPDATE ON numbered_tickets
WHEN OLD.state='sold' OR NEW.drawId<>OLD.drawId OR NEW.number<>OLD.number
OR (OLD.state='reserved' AND OLD.expires>unixepoch()*1000 AND (NEW.orderId IS NOT OLD.orderId OR NEW.participant IS NOT OLD.participant))
BEGIN SELECT RAISE(ABORT,'protected ticket'); END;
--> statement-breakpoint
CREATE TRIGGER numbered_no_sold_delete BEFORE DELETE ON numbered_tickets WHEN OLD.state='sold'
BEGIN SELECT RAISE(ABORT,'protected ticket'); END;
--> statement-breakpoint
CREATE TRIGGER numbered_range BEFORE INSERT ON numbered_tickets WHEN
NOT EXISTS (SELECT 1 FROM numbered_draws WHERE id=NEW.drawId AND status='published'
AND NEW.number>=json_extract(config,'$.first') AND NEW.number<json_extract(config,'$.first')+json_extract(config,'$.count'))
OR EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=NEW.drawId AND number=NEW.number AND state='sold')
BEGIN SELECT RAISE(ABORT,'invalid ticket'); END;
--> statement-breakpoint
CREATE TRIGGER numbered_lock BEFORE UPDATE ON numbered_draws WHEN OLD.status IN ('drawing','cancelled')
OR (OLD.config<>NEW.config AND (EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=OLD.id) OR EXISTS(SELECT 1 FROM numbered_orders WHERE drawId=OLD.id)))
BEGIN SELECT RAISE(ABORT,'protected draw'); END;
--> statement-breakpoint
CREATE TRIGGER numbered_delete BEFORE DELETE ON numbered_draws WHEN OLD.status<>'draft'
BEGIN SELECT RAISE(ABORT,'protected draw'); END;
--> statement-breakpoint
CREATE TRIGGER numbered_log_INSERT AFTER INSERT ON numbered_draws BEGIN
INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(NEW.id,NEW.action,NEW.version,unixepoch()*1000,'admin',json_object('status',NEW.status,'title',json_extract(NEW.config,'$.title'),'count',json_extract(NEW.config,'$.count'),'price',json_extract(NEW.config,'$.price'),'commitment',NEW.commitment)); END;
--> statement-breakpoint
CREATE TRIGGER numbered_log_UPDATE AFTER UPDATE ON numbered_draws BEGIN
INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(NEW.id,NEW.action,NEW.version,unixepoch()*1000,'admin',json_object('status',NEW.status,'title',json_extract(NEW.config,'$.title'),'count',json_extract(NEW.config,'$.count'),'price',json_extract(NEW.config,'$.price'),'commitment',NEW.commitment)); END;
--> statement-breakpoint
CREATE TRIGGER numbered_log_DELETE AFTER DELETE ON numbered_draws BEGIN
INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(OLD.id,'delete',OLD.version,unixepoch()*1000,'admin',json_object('status',OLD.status,'title',json_extract(OLD.config,'$.title'),'count',json_extract(OLD.config,'$.count'),'price',json_extract(OLD.config,'$.price'),'commitment',OLD.commitment)); END;
