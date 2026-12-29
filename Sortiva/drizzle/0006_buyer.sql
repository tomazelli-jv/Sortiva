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
