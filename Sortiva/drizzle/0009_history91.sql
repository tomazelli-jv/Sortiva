CREATE TABLE `buyer_history` (
	`orderId` text PRIMARY KEY NOT NULL,
	`participant` text NOT NULL,
	`recipient` text,
	`device` text NOT NULL,
	`created` integer NOT NULL,
	`code` text NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order_details`(`orderId`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `history_device` ON `buyer_history` (`device`,`created`,`code`);--> statement-breakpoint
CREATE INDEX `history_verified` ON `buyer_history` (`participant`,`recipient`,`created`,`code`);
--> statement-breakpoint
INSERT OR IGNORE INTO buyer_history(orderId,participant,device,created,code)
 SELECT o.id,o.participant,x.sessionHash,o.created,x.code FROM numbered_orders o JOIN order_details x ON x.orderId=o.id;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS history_insert AFTER INSERT ON order_details BEGIN
 INSERT INTO buyer_history(orderId,participant,device,created,code)
 SELECT id,participant,NEW.sessionHash,created,NEW.code FROM numbered_orders WHERE id=NEW.orderId;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS history_contact AFTER UPDATE OF contact,sessionHash,code ON order_details BEGIN
 UPDATE buyer_history SET recipient=CASE WHEN OLD.contact IS NEW.contact THEN recipient ELSE NULL END,device=NEW.sessionHash,code=NEW.code WHERE orderId=NEW.orderId;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS history_owner AFTER UPDATE OF participant,created ON numbered_orders BEGIN
 UPDATE buyer_history SET participant=NEW.participant,created=NEW.created WHERE orderId=NEW.id;
END;
