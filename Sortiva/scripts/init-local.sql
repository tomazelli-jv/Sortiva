CREATE TABLE IF NOT EXISTS `draws` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`prize` text NOT NULL,
	`names` text NOT NULL,
	`total` integer NOT NULL,
	`created` integer NOT NULL,
	`ends` integer,
	winner text, commitment text, nonce text, rosterHash text
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draws_sealed_update BEFORE UPDATE ON draws
WHEN OLD.ends IS NOT NULL BEGIN SELECT RAISE(ABORT,'sealed draw'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draws_sealed_delete BEFORE DELETE ON draws
WHEN OLD.ends IS NOT NULL BEGIN SELECT RAISE(ABORT,'sealed draw'); END;

CREATE TABLE IF NOT EXISTS `numbered_audit` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`drawId` text NOT NULL,
	`action` text NOT NULL,
	`version` integer NOT NULL,
	`at` integer NOT NULL,
	`actor` text NOT NULL,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `audit_draw` ON `numbered_audit` (`drawId`,`seq`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `numbered_draws` (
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
CREATE INDEX IF NOT EXISTS `numbered_updated` ON `numbered_draws` (`updated`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `pix_charges` (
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
CREATE UNIQUE INDEX IF NOT EXISTS `pix_charges_externalId_unique` ON `pix_charges` (`externalId`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `pix_charges_refundId_unique` ON `pix_charges` (`refundId`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `pix_events` (
	`eventId` text PRIMARY KEY NOT NULL,
	`chargeId` text NOT NULL,
	`verifiedAt` integer NOT NULL,
	`kind` text NOT NULL,
	`handledAt` integer,
	`payloadHash` text NOT NULL,
	FOREIGN KEY (`chargeId`) REFERENCES `pix_charges`(`externalId`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `numbered_orders` (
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
CREATE UNIQUE INDEX IF NOT EXISTS `order_owner` ON `numbered_orders` (`id`,`drawId`,`participant`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `order_draw` ON `numbered_orders` (`drawId`,`status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `numbered_tickets` (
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
CREATE INDEX IF NOT EXISTS `ticket_summary` ON `numbered_tickets` (`drawId`,`state`,`expires`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ticket_owner` ON `numbered_tickets` (`drawId`,`participant`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_no_sold_update BEFORE UPDATE ON numbered_tickets
WHEN OLD.state='sold' OR NEW.drawId<>OLD.drawId OR NEW.number<>OLD.number
OR (OLD.state='reserved' AND OLD.expires>unixepoch()*1000 AND (NEW.orderId IS NOT OLD.orderId OR NEW.participant IS NOT OLD.participant))
BEGIN SELECT RAISE(ABORT,'protected ticket'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_no_sold_delete BEFORE DELETE ON numbered_tickets WHEN OLD.state='sold'
BEGIN SELECT RAISE(ABORT,'protected ticket'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_range BEFORE INSERT ON numbered_tickets WHEN
NOT EXISTS (SELECT 1 FROM numbered_draws WHERE id=NEW.drawId AND status='published'
AND NEW.number>=json_extract(config,'$.first') AND NEW.number<json_extract(config,'$.first')+json_extract(config,'$.count'))
OR EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=NEW.drawId AND number=NEW.number AND state='sold')
BEGIN SELECT RAISE(ABORT,'invalid ticket'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_lock BEFORE UPDATE ON numbered_draws WHEN OLD.status IN ('drawing','cancelled')
OR (OLD.config<>NEW.config AND (EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=OLD.id) OR EXISTS(SELECT 1 FROM numbered_orders WHERE drawId=OLD.id)))
BEGIN SELECT RAISE(ABORT,'protected draw'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_delete BEFORE DELETE ON numbered_draws WHEN OLD.status<>'draft'
BEGIN SELECT RAISE(ABORT,'protected draw'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_log_INSERT AFTER INSERT ON numbered_draws BEGIN
INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(NEW.id,NEW.action,NEW.version,unixepoch()*1000,'admin',json_object('status',NEW.status,'title',json_extract(NEW.config,'$.title'),'count',json_extract(NEW.config,'$.count'),'price',json_extract(NEW.config,'$.price'),'commitment',NEW.commitment)); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_log_UPDATE AFTER UPDATE ON numbered_draws BEGIN
INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(NEW.id,NEW.action,NEW.version,unixepoch()*1000,'admin',json_object('status',NEW.status,'title',json_extract(NEW.config,'$.title'),'count',json_extract(NEW.config,'$.count'),'price',json_extract(NEW.config,'$.price'),'commitment',NEW.commitment)); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_log_DELETE AFTER DELETE ON numbered_draws BEGIN
INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(OLD.id,'delete',OLD.version,unixepoch()*1000,'admin',json_object('status',OLD.status,'title',json_extract(OLD.config,'$.title'),'count',json_extract(OLD.config,'$.count'),'price',json_extract(OLD.config,'$.price'),'commitment',OLD.commitment)); END;

CREATE TABLE IF NOT EXISTS `numbered_links` (
	`drawId` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	FOREIGN KEY (`drawId`) REFERENCES `numbered_draws`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `numbered_links_slug_unique` ON `numbered_links` (`slug`);
--> statement-breakpoint
INSERT OR IGNORE INTO numbered_links(drawId,slug) SELECT id,'sorteio-'||lower(hex(randomblob(8))) FROM numbered_draws;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS numbered_public_link AFTER INSERT ON numbered_draws BEGIN
 INSERT INTO numbered_links(drawId,slug) VALUES(NEW.id,coalesce(json_extract(NEW.config,'$.publicName'),'sorteio')||'-'||lower(hex(randomblob(6))));
END;

CREATE TABLE IF NOT EXISTS `order_details` (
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
CREATE UNIQUE INDEX IF NOT EXISTS `order_details_code_unique` ON `order_details` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `order_replay` ON `order_details` (`sessionHash`,`idem`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `order_name` ON `order_details` (`name`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `order_throttle` (
	`bucket` text PRIMARY KEY NOT NULL,
	`attempts` integer NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `throttle_until` ON `order_throttle` (`until`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS checkout_ticket_order ON numbered_tickets(orderId);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS checkout_expiry ON numbered_orders(status,expires);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS checkout_owner ON numbered_orders(drawId,participant,status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS checkout_history ON numbered_orders(drawId,created DESC);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS checkout_claim AFTER INSERT ON order_details BEGIN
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
CREATE TRIGGER IF NOT EXISTS checkout_transition BEFORE UPDATE OF status ON numbered_orders WHEN OLD.status<>NEW.status BEGIN
 SELECT CASE WHEN NOT ((OLD.status='pending' AND NEW.status IN ('cancelled','expired','late','paid'))
 OR (OLD.status='late' AND NEW.status IN ('paid','refunded','expired')) OR (OLD.status='paid' AND NEW.status='refunded'))
 THEN RAISE(ABORT,'illegal_transition') END;
 SELECT CASE WHEN NEW.status IN ('expired','cancelled') AND (OLD.paid IS NOT NULL OR NEW.paid IS NOT NULL OR EXISTS(
 SELECT 1 FROM pix_charges WHERE orderId=OLD.id AND reconciled IS NULL)) THEN RAISE(ABORT,'protected_payment') END;
 SELECT CASE WHEN NEW.status='paid' AND NEW.paid IS NULL THEN RAISE(ABORT,'missing_payment') END;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS checkout_release AFTER UPDATE OF status ON numbered_orders WHEN OLD.status<>NEW.status BEGIN
 DELETE FROM numbered_tickets WHERE orderId=NEW.id AND drawId=NEW.drawId AND state='reserved' AND NEW.status IN ('cancelled','expired');
 UPDATE order_details SET cancelled=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) WHERE orderId=NEW.id AND NEW.status='cancelled';
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details)
 SELECT NEW.drawId,NEW.status,drawVersion,unixepoch()*1000,CASE WHEN NEW.status='cancelled' THEN actor ELSE 'system' END,json_object('code',code) FROM order_details WHERE orderId=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS checkout_hold AFTER INSERT ON pix_charges WHEN NEW.reconciled IS NULL BEGIN
 UPDATE numbered_tickets SET expires=8640000000000000 WHERE orderId=NEW.orderId AND state='reserved';
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS checkout_cancel_draw AFTER UPDATE OF status ON numbered_draws WHEN NEW.status='cancelled' BEGIN
 UPDATE order_details SET actor='admin' WHERE orderId IN (SELECT id FROM numbered_orders WHERE drawId=NEW.id AND status='pending');
 UPDATE numbered_orders SET status='cancelled' WHERE drawId=NEW.id AND status='pending' AND paid IS NULL AND NOT EXISTS(SELECT 1 FROM pix_charges WHERE orderId=numbered_orders.id);
END;

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pix_control(
 orderId TEXT PRIMARY KEY REFERENCES numbered_orders(id), provider TEXT NOT NULL,
 customer TEXT, state TEXT NOT NULL DEFAULT 'creating', reason TEXT, gross INTEGER, net INTEGER,
 refunded INTEGER NOT NULL DEFAULT 0, checked INTEGER, due INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
 owner TEXT, lease INTEGER DEFAULT 0, closing TEXT, qrUntil TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pix_work ON pix_control(due,lease);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pix_customers(provider TEXT, participant TEXT, customer TEXT, PRIMARY KEY(provider,participant));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pix_unmatched(eventId TEXT PRIMARY KEY, externalId TEXT, kind TEXT, at INTEGER, hash TEXT);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pix_mock(ref TEXT PRIMARY KEY, id TEXT UNIQUE, value INTEGER, status TEXT, paid INTEGER, offline INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS pix_claim AFTER INSERT ON pix_control BEGIN
 SELECT RAISE(ABORT,'inactive') WHERE NOT EXISTS(SELECT 1 FROM numbered_orders WHERE id=NEW.orderId AND status='pending' AND expires>unixepoch()*1000);
 INSERT INTO pix_charges(orderId,externalId,expires) SELECT id,'local_'||id,expires FROM numbered_orders WHERE id=NEW.orderId;
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details) SELECT o.drawId,'pix_create',x.drawVersion,unixepoch()*1000,'system',json_object('code',x.code,'provider',NEW.provider) FROM numbered_orders o JOIN order_details x ON x.orderId=o.id WHERE o.id=NEW.orderId;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS pix_sale AFTER UPDATE OF state ON pix_control WHEN NEW.state='received' AND OLD.state<>'received' BEGIN
 SELECT RAISE(ABORT,'unsafe_sale') WHERE NOT EXISTS(SELECT 1 FROM numbered_orders o JOIN order_details x ON x.orderId=o.id JOIN numbered_draws d ON d.id=o.drawId WHERE o.id=NEW.orderId AND o.status IN ('pending','late') AND d.status!='cancelled' AND o.amount=NEW.gross AND NEW.checked>=o.created AND NEW.checked<o.expires AND x.quantity=(SELECT count(*) FROM numbered_tickets t WHERE t.orderId=o.id AND t.drawId=o.drawId AND t.participant=o.participant AND t.state='reserved' AND t.number IN (SELECT value FROM json_each(x.numbers))));
 UPDATE numbered_tickets SET state='sold',paid=NEW.checked WHERE orderId=NEW.orderId AND state='reserved';
 UPDATE numbered_orders SET status='paid',paid=NEW.checked WHERE id=NEW.orderId;
 UPDATE pix_charges SET reconciled=NEW.checked,qr=NULL,copyPaste=NULL WHERE orderId=NEW.orderId;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS pix_change AFTER UPDATE OF state ON pix_control WHEN OLD.state<>NEW.state BEGIN
 UPDATE numbered_orders SET status='late' WHERE id=NEW.orderId AND status='pending' AND NEW.state='review';
 UPDATE pix_charges SET reconciled=NEW.checked,qr=NULL,copyPaste=NULL WHERE orderId=NEW.orderId AND NEW.state IN ('cancelled','expired','refunded');
 UPDATE numbered_orders SET status=iif(status='late','expired',NEW.state) WHERE id=NEW.orderId AND status IN ('pending','late') AND NEW.state IN ('expired','cancelled');
 UPDATE numbered_orders SET status='refunded' WHERE id=NEW.orderId AND status='paid' AND NEW.state='refunded';
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details) SELECT o.drawId,'pix_'||NEW.state,x.drawVersion,unixepoch()*1000,'system',json_object('code',x.code,'reason',NEW.reason,'gross',NEW.gross) FROM numbered_orders o JOIN order_details x ON x.orderId=o.id WHERE o.id=NEW.orderId;
END;

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS buyer_sessions (hash TEXT PRIMARY KEY NOT NULL, device TEXT NOT NULL, participant TEXT, recipient TEXT, expires INTEGER NOT NULL, revoked INTEGER);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS buyer_device ON buyer_sessions(device);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS buyer_otp (pair TEXT PRIMARY KEY NOT NULL, request TEXT NOT NULL UNIQUE, device TEXT NOT NULL, participant TEXT NOT NULL, recipient TEXT NOT NULL, proof TEXT NOT NULL, issued INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used TEXT, sealed TEXT);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS buyer_access (seq INTEGER PRIMARY KEY AUTOINCREMENT, device TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS buyer_accept AFTER UPDATE OF used ON buyer_otp WHEN OLD.used IS NULL AND NEW.used IS NOT NULL BEGIN
 UPDATE buyer_sessions SET revoked=unixepoch()*1000 WHERE device=NEW.device AND participant IS NOT NULL AND revoked IS NULL;
 INSERT INTO buyer_sessions(hash,device,participant,recipient,expires) SELECT NEW.used,NEW.device,NEW.participant,NEW.recipient,min(expires,unixepoch()*1000+43200000) FROM buyer_sessions WHERE hash=NEW.device AND revoked IS NULL AND expires>unixepoch()*1000;
 INSERT INTO buyer_access(device,action,at) VALUES(NEW.device,'verified',unixepoch()*1000);
END;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS buyer_order_session ON order_details(sessionHash);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_sessions(token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_log(at INTEGER NOT NULL, action TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_config(id INTEGER PRIMARY KEY, settings TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_refunds(orderId TEXT,cumulative INTEGER,amount INTEGER NOT NULL,at INTEGER,PRIMARY KEY(orderId,cumulative));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS refunds_date ON admin_refunds(at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orders_paid ON numbered_orders(paid);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orders_created ON numbered_orders(created);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS admin_activity ON numbered_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_fees(orderId TEXT PRIMARY KEY,fee INTEGER);
--> statement-breakpoint
INSERT OR IGNORE INTO admin_fees SELECT o.id,o.amount-f.net FROM numbered_orders o JOIN pix_control f ON f.orderId=o.id WHERE o.paid IS NOT NULL AND f.state='received' AND f.net BETWEEN 0 AND o.amount;
--> statement-breakpoint
INSERT OR IGNORE INTO admin_refunds SELECT orderId,refunded,refunded,NULL FROM pix_control WHERE refunded>0 AND orderId NOT IN (SELECT orderId FROM admin_refunds);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS admin_fee AFTER UPDATE ON pix_control WHEN NEW.state='received' AND NEW.net BETWEEN 0 AND NEW.gross BEGIN INSERT OR IGNORE INTO admin_fees VALUES(NEW.orderId,NEW.gross-NEW.net); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS admin_refund AFTER UPDATE OF refunded ON pix_control WHEN NEW.refunded>0 BEGIN INSERT OR IGNORE INTO admin_refunds SELECT NEW.orderId,NEW.refunded,NEW.refunded-coalesce(max(cumulative),0),NEW.checked FROM admin_refunds WHERE orderId=NEW.orderId HAVING NEW.refunded>coalesce(max(cumulative),0); END;
--> statement-breakpoint
CREATE VIEW IF NOT EXISTS ops_orders AS SELECT o.*,x.code,x.name,x.phoneMask,x.cpfMask,x.quantity,x.numbers,CASE WHEN x.code IS NULL THEN 'legacy' ELSE coalesce(f.provider,'local') END source,CASE WHEN f.state='review' THEN 'late' ELSE o.status END situation,f.state reconciliation,f.checked,f.attempts,f.reason,a.fee,coalesce((SELECT max(cumulative) FROM admin_refunds WHERE orderId=o.id),0) returned,json_extract(d.config,'$.title') title FROM numbered_orders o JOIN numbered_draws d ON d.id=o.drawId LEFT JOIN order_details x ON x.orderId=o.id LEFT JOIN pix_control f ON f.orderId=o.id LEFT JOIN admin_fees a ON a.orderId=o.id;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS draw_runs(id TEXT PRIMARY KEY,drawId TEXT NOT NULL UNIQUE REFERENCES numbered_draws(id),closed INTEGER NOT NULL,frozen INTEGER NOT NULL,total INTEGER NOT NULL CHECK(total BETWEEN 1 AND 100000),rules TEXT NOT NULL,actor TEXT NOT NULL,engine TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS draw_entries(run TEXT NOT NULL REFERENCES draw_runs(id),idx INTEGER NOT NULL,number INTEGER NOT NULL,orderId TEXT NOT NULL,buyer TEXT NOT NULL,label TEXT NOT NULL,mask TEXT NOT NULL,paid INTEGER NOT NULL,PRIMARY KEY(run,idx),UNIQUE(run,number));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS entries_buyer ON draw_entries(run,buyer);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS draw_results(run TEXT PRIMARY KEY REFERENCES draw_runs(id),idx INTEGER NOT NULL,selected INTEGER NOT NULL,ends INTEGER NOT NULL,hash TEXT NOT NULL,nonce TEXT NOT NULL,commitment TEXT NOT NULL,FOREIGN KEY(run,idx) REFERENCES draw_entries(run,idx));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS draw_marks(run TEXT NOT NULL REFERENCES draw_results(run),kind TEXT NOT NULL CHECK(kind IN ('reveal','publish')),at INTEGER NOT NULL,PRIMARY KEY(run,kind));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS draw_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,drawId TEXT NOT NULL,action TEXT NOT NULL,at INTEGER NOT NULL,actor TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS draw_events_ref ON draw_events(drawId,at);
--> statement-breakpoint
CREATE VIEW IF NOT EXISTS draw_paid AS SELECT o.drawId,o.id orderId,o.participant buyer,o.paid,x.ruleVersion,x.numbers,x.quantity,x.cpfMask mask,substr(trim(x.name),1,instr(trim(x.name)||' ',' ')-1)||' '||substr(ltrim(substr(trim(x.name),instr(trim(x.name),' ')+1)),1,1)||'.' label FROM numbered_orders o JOIN order_details x ON x.orderId=o.id JOIN pix_control p ON p.orderId=o.id JOIN pix_charges c ON c.orderId=o.id WHERE o.status='paid' AND p.provider='mock' AND p.state='received' AND p.refunded=0 AND p.gross=o.amount AND p.reason IS NULL AND p.attempts=0 AND p.lease<=unixepoch()*1000 AND c.reconciled IS NOT NULL AND c.externalId NOT LIKE 'local_%' AND o.paid>=o.created AND o.paid<o.expires AND length(o.participant)=64 AND o.participant NOT GLOB '*[^a-f0-9]*' AND x.cancelled IS NULL AND instr(trim(x.name),' ')>1 AND x.cpfMask IS NOT NULL AND x.cpfMask!='—' AND x.quantity*x.unit=o.amount AND x.accepted=o.created AND NOT EXISTS(SELECT 1 FROM admin_refunds WHERE orderId=o.id);
--> statement-breakpoint
CREATE VIEW IF NOT EXISTS draw_eligible AS SELECT p.drawId,t.number,p.orderId,p.buyer,p.paid,p.ruleVersion,p.mask,p.label FROM draw_paid p CROSS JOIN json_each(p.numbers) j CROSS JOIN numbered_tickets t INDEXED BY sqlite_autoindex_numbered_tickets_1 ON t.drawId=p.drawId AND t.number=j.value AND t.orderId=p.orderId AND t.participant=p.buyer AND t.paid=p.paid AND t.state='sold' WHERE j.type='integer';
--> statement-breakpoint
CREATE VIEW IF NOT EXISTS draw_issues AS SELECT o.drawId,o.id,o.status FROM numbered_orders o LEFT JOIN pix_control p ON p.orderId=o.id LEFT JOIN order_details x ON x.orderId=o.id WHERE o.status IN ('pending','late') OR p.state IN ('review','creating','pending') OR p.lease>unixepoch()*1000 OR (p.refunded>0 AND p.refunded!=o.amount) OR (o.status='paid' AND NOT EXISTS(SELECT 1 FROM draw_paid v WHERE v.orderId=o.id)) OR (o.status='refunded' AND (coalesce(p.state,'')!='refunded' OR p.refunded!=o.amount)) OR (o.status IN ('cancelled','expired') AND (o.paid IS NOT NULL OR p.state='received')) OR EXISTS(SELECT 1 FROM pix_events e JOIN pix_charges c ON c.externalId=e.chargeId WHERE c.orderId=o.id AND e.handledAt IS NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_freeze AFTER INSERT ON draw_runs BEGIN
 SELECT RAISE(ABORT,'not_closed') WHERE NOT EXISTS(SELECT 1 FROM numbered_draws d WHERE d.id=NEW.drawId AND d.status='closed' AND d.ends IS NULL AND d.winner IS NULL);
 SELECT RAISE(ABORT,'busy') WHERE EXISTS(SELECT 1 FROM draws WHERE ends>NEW.frozen) OR EXISTS(SELECT 1 FROM numbered_draws WHERE ends>NEW.frozen) OR EXISTS(SELECT 1 FROM draw_runs r WHERE r.id!=NEW.id AND NOT EXISTS(SELECT 1 FROM draw_results s WHERE s.run=r.id));
 SELECT RAISE(ABORT,'pending') WHERE EXISTS(SELECT 1 FROM draw_issues WHERE drawId=NEW.drawId) OR EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=NEW.drawId AND state='reserved');
 INSERT INTO draw_entries SELECT NEW.id,row_number() OVER(ORDER BY number)-1,number,orderId,buyer,label,mask,paid FROM draw_eligible WHERE drawId=NEW.drawId AND ruleVersion=NEW.rules ORDER BY number;
 SELECT RAISE(ABORT,'mismatch') WHERE NEW.total!=(SELECT count(*) FROM draw_entries WHERE run=NEW.id) OR NEW.total!=(SELECT sum(quantity) FROM draw_paid WHERE drawId=NEW.drawId) OR NEW.total!=(SELECT count(*) FROM numbered_tickets t LEFT JOIN numbered_orders o ON o.id=t.orderId WHERE t.drawId=NEW.drawId AND t.state='sold' AND coalesce(o.status,'')!='refunded');
 INSERT INTO draw_events(drawId,action,at,actor) VALUES(NEW.drawId,'freeze',NEW.frozen,NEW.actor);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_limit BEFORE INSERT ON draw_entries WHEN NEW.idx<0 OR NEW.idx>=(SELECT total FROM draw_runs WHERE id=NEW.run) BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_protect BEFORE UPDATE ON numbered_draws WHEN EXISTS(SELECT 1 FROM draw_runs WHERE drawId=OLD.id) AND NOT (OLD.status='closed' AND NEW.status='drawing' AND EXISTS(SELECT 1 FROM draw_results s JOIN draw_runs r ON r.id=s.run WHERE r.drawId=OLD.id AND s.ends=NEW.ends AND s.commitment=NEW.commitment)) BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_set AFTER INSERT ON draw_results BEGIN
 UPDATE numbered_draws SET status='drawing',ends=NEW.ends,winner=(SELECT number FROM draw_entries WHERE run=NEW.run AND idx=NEW.idx),participant=(SELECT buyer FROM draw_entries WHERE run=NEW.run AND idx=NEW.idx),commitment=NEW.commitment,updated=NEW.selected,version=version+1,action='start' WHERE id=(SELECT drawId FROM draw_runs WHERE id=NEW.run);
 INSERT INTO draw_events(drawId,action,at,actor) SELECT drawId,'selected',NEW.selected,actor FROM draw_runs WHERE id=NEW.run;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_mark BEFORE INSERT ON draw_marks BEGIN
 SELECT RAISE(ABORT,'early') WHERE NEW.at<(SELECT ends FROM draw_results WHERE run=NEW.run) OR (NEW.kind='publish' AND NOT EXISTS(SELECT 1 FROM draw_marks WHERE run=NEW.run AND kind='reveal'));
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_mark_log AFTER INSERT ON draw_marks BEGIN INSERT INTO draw_events(drawId,action,at,actor) SELECT drawId,NEW.kind,NEW.at,actor FROM draw_runs WHERE id=NEW.run; END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_later AFTER UPDATE ON pix_control WHEN NEW.state!=OLD.state OR NEW.refunded!=OLD.refunded BEGIN INSERT INTO draw_events(drawId,action,at,actor) SELECT o.drawId,'financial_after_freeze',unixepoch()*1000,'system' FROM numbered_orders o JOIN draw_runs r ON r.drawId=o.drawId WHERE o.id=NEW.orderId; END;
--> statement-breakpoint
CREATE VIEW IF NOT EXISTS draw_official AS SELECT r.id ref,r.drawId,r.total,r.closed,r.frozen,r.actor,r.engine,s.selected,s.ends,s.hash,s.nonce,s.commitment,s.idx,e.number,e.buyer,e.orderId,e.label,m.at revealed,p.at published FROM draw_runs r JOIN draw_results s ON s.run=r.id JOIN draw_entries e ON e.run=r.id AND e.idx=s.idx LEFT JOIN draw_marks m ON m.run=r.id AND m.kind='reveal' LEFT JOIN draw_marks p ON p.run=r.id AND p.kind='publish';
--> statement-breakpoint

--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_close_event AFTER UPDATE OF status ON numbered_draws WHEN NEW.status='closed' AND OLD.status!='closed' BEGIN INSERT INTO draw_events(drawId,action,at,actor) VALUES(NEW.id,'close',NEW.updated,'admin'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_runs_UPDATE BEFORE UPDATE ON draw_runs BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_runs_DELETE BEFORE DELETE ON draw_runs BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_entries_UPDATE BEFORE UPDATE ON draw_entries BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_entries_DELETE BEFORE DELETE ON draw_entries BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_results_UPDATE BEFORE UPDATE ON draw_results BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_results_DELETE BEFORE DELETE ON draw_results BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_marks_UPDATE BEFORE UPDATE ON draw_marks BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_marks_DELETE BEFORE DELETE ON draw_marks BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_events_UPDATE BEFORE UPDATE ON draw_events BEGIN SELECT RAISE(ABORT,'immutable'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS draw_events_DELETE BEFORE DELETE ON draw_events BEGIN SELECT RAISE(ABORT,'immutable'); END;

CREATE TABLE IF NOT EXISTS `buyer_history` (
	`orderId` text PRIMARY KEY NOT NULL,
	`participant` text NOT NULL,
	`recipient` text,
	`device` text NOT NULL,
	`created` integer NOT NULL,
	`code` text NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order_details`(`orderId`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `history_device` ON `buyer_history` (`device`,`created`,`code`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `history_verified` ON `buyer_history` (`participant`,`recipient`,`created`,`code`);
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

