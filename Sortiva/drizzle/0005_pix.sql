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