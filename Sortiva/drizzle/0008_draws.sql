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
