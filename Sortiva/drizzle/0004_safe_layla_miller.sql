CREATE TABLE `order_details` (
	`orderId` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`sessionHash` text NOT NULL,
	`idem` text NOT NULL,
	`fingerprint` text NOT NULL,
	`name` text NOT NULL,
	`cpfMask` text NOT NULL,
	`phoneMask` text NOT NULL,
	`contact` text,
	`mode` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit` integer NOT NULL,
	`numbers` text NOT NULL,
	`manualCount` integer NOT NULL,
	`ruleVersion` text NOT NULL,
	`accepted` integer NOT NULL,
	`cancelled` integer,
	`actor` text NOT NULL,
	`drawVersion` integer NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `numbered_orders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "valid_numbers" CHECK(quantity>0 AND unit>0 AND json_array_length(numbers)=quantity AND mode IN ('manual','random','mixed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_details_code_unique` ON `order_details` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_replay` ON `order_details` (`sessionHash`,`idem`);--> statement-breakpoint
CREATE INDEX `order_name` ON `order_details` (`name`);--> statement-breakpoint
CREATE TABLE `order_throttle` (
	`bucket` text PRIMARY KEY NOT NULL,
	`attempts` integer NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `throttle_until` ON `order_throttle` (`until`);
--> statement-breakpoint
CREATE INDEX checkout_ticket_order ON numbered_tickets(orderId);
--> statement-breakpoint
CREATE INDEX checkout_expiry ON numbered_orders(status,expires);
--> statement-breakpoint
CREATE INDEX checkout_owner ON numbered_orders(drawId,participant,status);
--> statement-breakpoint
CREATE INDEX checkout_history ON numbered_orders(drawId,created DESC);
--> statement-breakpoint
CREATE TRIGGER checkout_claim AFTER INSERT ON order_details BEGIN
 SELECT CASE WHEN NOT EXISTS(
 SELECT 1 FROM numbered_orders o JOIN numbered_draws d ON d.id=o.drawId WHERE o.id=NEW.orderId
 AND d.status='published' AND d.version=NEW.drawVersion AND o.status='pending'
 AND o.created=NEW.accepted AND o.expires=o.created+json_extract(d.config,'$.minutes')*60000
 AND NEW.unit=json_extract(d.config,'$.price') AND o.amount=NEW.quantity*NEW.unit
 AND NEW.quantity BETWEEN json_extract(d.config,'$.min') AND json_extract(d.config,'$.max')
 AND unixepoch(json_extract(d.config,'$.opens')||'-03:00')<=unixepoch()
 AND unixepoch(json_extract(d.config,'$.closes')||'-03:00')>unixepoch()
 ) THEN RAISE(ABORT,'checkout_closed') END;
 SELECT CASE WHEN EXISTS(
 SELECT 1 FROM numbered_orders o JOIN numbered_draws d ON d.id=o.drawId WHERE o.id=NEW.orderId
 AND json_extract(d.config,'$.limit')>0 AND NEW.quantity+(
 SELECT count(*) FROM numbered_tickets t WHERE t.drawId=o.drawId AND t.participant=o.participant AND
 (t.state='sold' OR (t.state='reserved' AND t.expires>NEW.accepted))
 )>json_extract(d.config,'$.limit')) THEN RAISE(ABORT,'checkout_limit') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM order_details x JOIN numbered_orders o ON o.id=x.orderId
 WHERE x.sessionHash=NEW.sessionHash AND x.orderId<>NEW.orderId AND o.drawId=(SELECT drawId FROM numbered_orders WHERE id=NEW.orderId)
 AND o.status='pending' AND o.expires>NEW.accepted) THEN RAISE(ABORT,'checkout_active') END;
 DELETE FROM numbered_tickets WHERE state='available' AND drawId=(SELECT drawId FROM numbered_orders WHERE id=NEW.orderId)
 AND number IN (SELECT value FROM json_each(NEW.numbers));
 INSERT INTO numbered_tickets(drawId,number,state,participant,orderId,reserved,expires)
 SELECT o.drawId,j.value,'reserved',o.participant,o.id,o.created,o.expires FROM numbered_orders o,json_each(NEW.numbers) j WHERE o.id=NEW.orderId;
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details)
 SELECT drawId,'reserve',NEW.drawVersion,created,'buyer',json_object('code',NEW.code,'quantity',NEW.quantity) FROM numbered_orders WHERE id=NEW.orderId;
END;
--> statement-breakpoint
CREATE TRIGGER checkout_transition BEFORE UPDATE OF status ON numbered_orders WHEN OLD.status<>NEW.status BEGIN
 SELECT CASE WHEN NOT ((OLD.status='pending' AND NEW.status IN ('cancelled','expired','late','paid'))
 OR (OLD.status='late' AND NEW.status IN ('paid','refunded','expired')) OR (OLD.status='paid' AND NEW.status='refunded'))
 THEN RAISE(ABORT,'illegal_transition') END;
 SELECT CASE WHEN NEW.status IN ('expired','cancelled') AND (OLD.paid IS NOT NULL OR NEW.paid IS NOT NULL OR EXISTS(
 SELECT 1 FROM pix_charges WHERE orderId=OLD.id AND reconciled IS NULL)) THEN RAISE(ABORT,'protected_payment') END;
 SELECT CASE WHEN NEW.status='paid' AND NEW.paid IS NULL THEN RAISE(ABORT,'missing_payment') END;
END;
--> statement-breakpoint
CREATE TRIGGER checkout_release AFTER UPDATE OF status ON numbered_orders WHEN OLD.status<>NEW.status BEGIN
 DELETE FROM numbered_tickets WHERE orderId=NEW.id AND drawId=NEW.drawId AND state='reserved' AND NEW.status IN ('cancelled','expired');
 UPDATE order_details SET cancelled=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) WHERE orderId=NEW.id AND NEW.status='cancelled';
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details)
 SELECT NEW.drawId,NEW.status,drawVersion,unixepoch()*1000,CASE WHEN NEW.status='cancelled' THEN actor ELSE 'system' END,json_object('code',code) FROM order_details WHERE orderId=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER checkout_hold AFTER INSERT ON pix_charges WHEN NEW.reconciled IS NULL BEGIN
 UPDATE numbered_tickets SET expires=8640000000000000 WHERE orderId=NEW.orderId AND state='reserved';
END;
--> statement-breakpoint
CREATE TRIGGER checkout_cancel_draw AFTER UPDATE OF status ON numbered_draws WHEN NEW.status='cancelled' BEGIN
 UPDATE order_details SET actor='admin' WHERE orderId IN (SELECT id FROM numbered_orders WHERE drawId=NEW.id AND status='pending');
 UPDATE numbered_orders SET status='cancelled' WHERE drawId=NEW.id AND status='pending' AND paid IS NULL AND NOT EXISTS(SELECT 1 FROM pix_charges WHERE orderId=numbered_orders.id);
END;
