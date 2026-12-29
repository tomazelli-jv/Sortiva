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