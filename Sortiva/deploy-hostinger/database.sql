SET NAMES utf8mb4 COLLATE utf8mb4_bin;
SET @sortiva_mode=@@SESSION.sql_mode;
SET SESSION sql_mode='STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,PIPES_AS_CONCAT,ANSI_QUOTES';
SET time_zone='+00:00';
CREATE TABLE draws (
	id VARCHAR(191) PRIMARY KEY NOT NULL,
	title LONGTEXT NOT NULL,
	prize LONGTEXT NOT NULL,
	names LONGTEXT NOT NULL,
	total BIGINT NOT NULL,
	created BIGINT NOT NULL,
	ends BIGINT,
	winner LONGTEXT, commitment VARCHAR(191), nonce VARCHAR(191), rosterHash VARCHAR(191)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE numbered_audit (
	seq BIGINT PRIMARY KEY AUTO_INCREMENT NOT NULL,
	drawId VARCHAR(191) NOT NULL,
	action VARCHAR(191) NOT NULL,
	version BIGINT NOT NULL,
	at BIGINT NOT NULL,
	actor VARCHAR(191) NOT NULL,
	details LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX admin_activity ON numbered_audit(at);
CREATE INDEX `audit_draw` ON `numbered_audit` (`drawId`,`seq`);
CREATE TABLE numbered_draws (
	id VARCHAR(191) PRIMARY KEY NOT NULL,
	config LONGTEXT NOT NULL,
	status VARCHAR(191) NOT NULL,
	version BIGINT NOT NULL,
	updated BIGINT NOT NULL,
	action VARCHAR(191) NOT NULL,
	ends BIGINT,
	winner BIGINT,
	participant VARCHAR(191),
	nonce VARCHAR(191),
	commitment VARCHAR(191),
	CONSTRAINT "numbered_status" CHECK(status IN ('draft','published','paused','closed','drawing','cancelled')),
	CONSTRAINT "numbered_json" CHECK(json_valid(config))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX `numbered_updated` ON `numbered_draws` (`updated`);
CREATE TABLE numbered_links (
	drawId VARCHAR(191) PRIMARY KEY NOT NULL,
	slug VARCHAR(191) NOT NULL,
	FOREIGN KEY (drawId) REFERENCES numbered_draws(id) ON UPDATE no action ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE UNIQUE INDEX `numbered_links_slug_unique` ON `numbered_links` (`slug`);
CREATE TABLE numbered_orders (
	id VARCHAR(191) PRIMARY KEY NOT NULL,
	drawId VARCHAR(191) NOT NULL,
	participant VARCHAR(191) NOT NULL,
	amount BIGINT NOT NULL,
	status VARCHAR(191) NOT NULL,
	created BIGINT NOT NULL,
	expires BIGINT NOT NULL,
	paid BIGINT,
	FOREIGN KEY (drawId) REFERENCES numbered_draws(id) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_amount" CHECK(amount>0 AND expires>created),
	CONSTRAINT "order_state" CHECK(status IN ('pending','paid','expired','late','refunded','cancelled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX checkout_expiry ON numbered_orders(status,expires);
CREATE INDEX checkout_history ON numbered_orders(drawId,created DESC);
CREATE INDEX checkout_owner ON numbered_orders(drawId,participant,status);
CREATE INDEX `order_draw` ON `numbered_orders` (`drawId`,`status`);
CREATE UNIQUE INDEX `order_owner` ON `numbered_orders` (`id`,`drawId`,`participant`);
CREATE INDEX orders_created ON numbered_orders(created);
CREATE INDEX orders_paid ON numbered_orders(paid);
CREATE TABLE numbered_tickets (
	drawId VARCHAR(191) NOT NULL,
	number BIGINT NOT NULL,
	state VARCHAR(191) NOT NULL,
	participant VARCHAR(191),
	orderId VARCHAR(191),
	reserved BIGINT,
	expires BIGINT,
	paid BIGINT,
	PRIMARY KEY(drawId, number),
	FOREIGN KEY (drawId) REFERENCES numbered_draws(id) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (orderId,drawId,participant) REFERENCES numbered_orders(id,drawId,participant) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ticket_state" CHECK(((state IN ('available','blocked') AND participant IS NULL AND orderId IS NULL AND paid IS NULL) OR (state IN ('reserved','sold') AND participant IS NOT NULL AND orderId IS NOT NULL AND reserved IS NOT NULL AND expires IS NOT NULL AND expires>reserved AND ((state='sold' AND paid IS NOT NULL AND paid>=reserved AND paid<expires) OR (state='reserved' AND paid IS NULL)))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX checkout_ticket_order ON numbered_tickets(orderId);
CREATE INDEX `ticket_owner` ON `numbered_tickets` (`drawId`,`participant`);
CREATE INDEX `ticket_summary` ON `numbered_tickets` (`drawId`,`state`,`expires`);
CREATE TABLE order_details (
	orderId VARCHAR(191) PRIMARY KEY NOT NULL,
	code VARCHAR(191) NOT NULL,
	sessionHash VARCHAR(191) NOT NULL,
	idem VARCHAR(191) NOT NULL,
	fingerprint VARCHAR(191) NOT NULL,
	name VARCHAR(191) NOT NULL,
	cpfMask VARCHAR(191) NOT NULL,
	phoneMask VARCHAR(191) NOT NULL,
	contact LONGTEXT,
	mode VARCHAR(191) NOT NULL,
	quantity BIGINT NOT NULL,
	unit BIGINT NOT NULL,
	numbers LONGTEXT NOT NULL,
	manualCount BIGINT NOT NULL,
	ruleVersion VARCHAR(191) NOT NULL,
	accepted BIGINT NOT NULL,
	cancelled BIGINT,
	actor VARCHAR(191) NOT NULL,
	drawVersion BIGINT NOT NULL,
	FOREIGN KEY (orderId) REFERENCES numbered_orders(id) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "valid_numbers" CHECK(quantity>0 AND unit>0 AND JSON_VALID(numbers) AND JSON_TYPE(numbers)='ARRAY' AND JSON_LENGTH(numbers)=quantity AND mode IN ('manual','random','mixed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX buyer_order_session ON order_details(sessionHash);
CREATE UNIQUE INDEX `order_details_code_unique` ON `order_details` (`code`);
CREATE INDEX `order_name` ON `order_details` (`name`);
CREATE UNIQUE INDEX `order_replay` ON `order_details` (`sessionHash`,`idem`);
CREATE TABLE order_throttle (
	bucket VARCHAR(191) PRIMARY KEY NOT NULL,
	attempts BIGINT NOT NULL,
	`until` BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX `throttle_until` ON `order_throttle` (`until`);
CREATE TABLE buyer_history (
	orderId VARCHAR(191) PRIMARY KEY NOT NULL,
	participant VARCHAR(191) NOT NULL,
	recipient VARCHAR(191),
	device VARCHAR(191) NOT NULL,
	created BIGINT NOT NULL,
	code VARCHAR(191) NOT NULL,
	FOREIGN KEY (orderId) REFERENCES order_details(orderId) ON UPDATE no action ON DELETE cascade
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX `history_device` ON `buyer_history` (`device`,`created`,`code`);
CREATE INDEX `history_verified` ON `buyer_history` (`participant`,`recipient`,`created`,`code`);
CREATE TABLE pix_charges (
	orderId VARCHAR(191) PRIMARY KEY NOT NULL,
	externalId VARCHAR(191) NOT NULL,
	qr LONGTEXT,
	copyPaste LONGTEXT,
	expires BIGINT NOT NULL,
	refundId VARCHAR(191),
	reconciled BIGINT,
	FOREIGN KEY (orderId) REFERENCES numbered_orders(id) ON UPDATE no action ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE UNIQUE INDEX `pix_charges_externalId_unique` ON `pix_charges` (`externalId`);
CREATE UNIQUE INDEX `pix_charges_refundId_unique` ON `pix_charges` (`refundId`);
CREATE TABLE pix_events (
	eventId VARCHAR(191) PRIMARY KEY NOT NULL,
	chargeId VARCHAR(191) NOT NULL,
	verifiedAt BIGINT NOT NULL,
	kind VARCHAR(191) NOT NULL,
	handledAt BIGINT,
	payloadHash VARCHAR(191) NOT NULL,
	FOREIGN KEY (chargeId) REFERENCES pix_charges(externalId) ON UPDATE no action ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE pix_control(
 orderId VARCHAR(191) PRIMARY KEY REFERENCES numbered_orders(id), provider VARCHAR(191) NOT NULL,
 customer VARCHAR(191), state VARCHAR(191) NOT NULL DEFAULT 'creating', reason LONGTEXT, gross BIGINT, net BIGINT,
 refunded BIGINT NOT NULL DEFAULT 0, `checked` BIGINT, due BIGINT NOT NULL DEFAULT 0, attempts BIGINT NOT NULL DEFAULT 0,
 owner VARCHAR(191), lease BIGINT DEFAULT 0, closing VARCHAR(191), qrUntil VARCHAR(191)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX pix_work ON pix_control(due,lease);
CREATE TABLE pix_customers(provider VARCHAR(191), participant VARCHAR(191), customer VARCHAR(191), PRIMARY KEY(provider,participant)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE pix_unmatched(eventId VARCHAR(191) PRIMARY KEY, externalId VARCHAR(191), kind VARCHAR(191), at BIGINT, hash VARCHAR(191)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE buyer_sessions (hash VARCHAR(191) PRIMARY KEY NOT NULL, device VARCHAR(191) NOT NULL, participant VARCHAR(191), recipient VARCHAR(191), expires BIGINT NOT NULL, revoked BIGINT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX buyer_device ON buyer_sessions(device);
CREATE TABLE buyer_otp (pair VARCHAR(191) PRIMARY KEY NOT NULL, request VARCHAR(191) NOT NULL UNIQUE, device VARCHAR(191) NOT NULL, participant VARCHAR(191) NOT NULL, recipient VARCHAR(191) NOT NULL, proof VARCHAR(191) NOT NULL, issued BIGINT NOT NULL, expires BIGINT NOT NULL, attempts BIGINT NOT NULL DEFAULT 0, used VARCHAR(191), sealed LONGTEXT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE buyer_access (seq BIGINT PRIMARY KEY AUTO_INCREMENT, device VARCHAR(191) NOT NULL, action VARCHAR(191) NOT NULL, at BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE admin_sessions(token VARCHAR(191) PRIMARY KEY, expires BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE admin_log(at BIGINT NOT NULL, action VARCHAR(191) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE admin_config(id BIGINT PRIMARY KEY, settings LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE admin_refunds(orderId VARCHAR(191),cumulative BIGINT,amount BIGINT NOT NULL,at BIGINT,PRIMARY KEY(orderId,cumulative)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX refunds_date ON admin_refunds(at);
CREATE TABLE admin_fees(orderId VARCHAR(191) PRIMARY KEY,fee BIGINT) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE draw_runs(id VARCHAR(191) PRIMARY KEY,drawId VARCHAR(191) NOT NULL UNIQUE REFERENCES numbered_draws(id),closed BIGINT NOT NULL,frozen BIGINT NOT NULL,total BIGINT NOT NULL CHECK(total BETWEEN 1 AND 100000),rules LONGTEXT NOT NULL,actor VARCHAR(191) NOT NULL,engine VARCHAR(191) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE draw_entries(run VARCHAR(191) NOT NULL REFERENCES draw_runs(id),idx BIGINT NOT NULL,number BIGINT NOT NULL,orderId VARCHAR(191) NOT NULL,buyer VARCHAR(191) NOT NULL,label LONGTEXT NOT NULL,mask VARCHAR(191) NOT NULL,paid BIGINT NOT NULL,PRIMARY KEY(run,idx),UNIQUE(run,number)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX entries_buyer ON draw_entries(run,buyer);
CREATE TABLE draw_results(run VARCHAR(191) PRIMARY KEY REFERENCES draw_runs(id),idx BIGINT NOT NULL,selected BIGINT NOT NULL,ends BIGINT NOT NULL,hash VARCHAR(191) NOT NULL,nonce VARCHAR(191) NOT NULL,commitment VARCHAR(191) NOT NULL,FOREIGN KEY(run,idx) REFERENCES draw_entries(run,idx)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE draw_marks(run VARCHAR(191) NOT NULL REFERENCES draw_results(run),kind VARCHAR(191) NOT NULL CHECK(kind IN ('reveal','publish')),at BIGINT NOT NULL,PRIMARY KEY(run,kind)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE draw_events(seq BIGINT PRIMARY KEY AUTO_INCREMENT,drawId VARCHAR(191) NOT NULL,action VARCHAR(191) NOT NULL,at BIGINT NOT NULL,actor VARCHAR(191) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE INDEX draw_events_ref ON draw_events(drawId,at);
CREATE SQL SECURITY INVOKER VIEW ops_orders AS SELECT o.*,x.code,x.name,x.phoneMask,x.cpfMask,x.quantity,x.numbers,CASE WHEN x.code IS NULL THEN 'legacy' ELSE coalesce(f.provider,'local') END source,CASE WHEN f.state='review' THEN 'late' ELSE o.status END situation,f.state reconciliation,f.checked,f.attempts,f.reason,a.fee,coalesce((SELECT max(cumulative) FROM admin_refunds WHERE orderId=o.id),0) returned,JSON_VALUE(d.config,'$.title') title FROM numbered_orders o JOIN numbered_draws d ON d.id=o.drawId LEFT JOIN order_details x ON x.orderId=o.id LEFT JOIN pix_control f ON f.orderId=o.id LEFT JOIN admin_fees a ON a.orderId=o.id;
CREATE SQL SECURITY INVOKER VIEW draw_paid AS SELECT o.drawId,o.id orderId,o.participant buyer,o.paid,x.ruleVersion,x.numbers,x.quantity,x.cpfMask mask,substr(trim(x.name),1,instr(trim(x.name)||' ',' ')-1)||' '||substr(ltrim(substr(trim(x.name),instr(trim(x.name),' ')+1)),1,1)||'.' label FROM numbered_orders o JOIN order_details x ON x.orderId=o.id JOIN pix_control p ON p.orderId=o.id JOIN pix_charges c ON c.orderId=o.id WHERE o.status='paid' AND p.provider='mock' AND p.state='received' AND p.refunded=0 AND p.gross=o.amount AND p.reason IS NULL AND p.attempts=0 AND p.lease<=UNIX_TIMESTAMP()*1000 AND c.reconciled IS NOT NULL AND c.externalId NOT LIKE 'local_%' AND o.paid>=o.created AND o.paid<o.expires AND length(o.participant)=64 AND o.participant NOT REGEXP '[^a-f0-9]' AND x.cancelled IS NULL AND instr(trim(x.name),' ')>1 AND x.cpfMask IS NOT NULL AND x.cpfMask!='—' AND x.quantity*x.unit=o.amount AND x.accepted=o.created AND NOT EXISTS(SELECT 1 FROM admin_refunds WHERE orderId=o.id);
CREATE SQL SECURITY INVOKER VIEW draw_eligible AS SELECT p.drawId,t.number,p.orderId,p.buyer,p.paid,p.ruleVersion,p.mask,p.label FROM draw_paid p CROSS JOIN JSON_TABLE(p.numbers, '$[*]' COLUMNS (pos FOR ORDINALITY, value BIGINT PATH '$' ERROR ON ERROR)) AS j CROSS JOIN numbered_tickets t ON t.drawId=p.drawId AND t.number=j.value AND t.orderId=p.orderId AND t.participant=p.buyer AND t.paid=p.paid AND t.state='sold' WHERE JSON_TYPE(JSON_EXTRACT(p.numbers,CONCAT('$[',j.pos-1,']')))='INTEGER';
CREATE SQL SECURITY INVOKER VIEW draw_issues AS SELECT o.drawId,o.id,o.status FROM numbered_orders o LEFT JOIN pix_control p ON p.orderId=o.id LEFT JOIN order_details x ON x.orderId=o.id WHERE o.status IN ('pending','late') OR p.state IN ('review','creating','pending') OR p.lease>UNIX_TIMESTAMP()*1000 OR (p.refunded>0 AND p.refunded!=o.amount) OR (o.status='paid' AND NOT EXISTS(SELECT 1 FROM draw_paid v WHERE v.orderId=o.id)) OR (o.status='refunded' AND (coalesce(p.state,'')!='refunded' OR p.refunded!=o.amount)) OR (o.status IN ('cancelled','expired') AND (o.paid IS NOT NULL OR p.state='received')) OR EXISTS(SELECT 1 FROM pix_events e JOIN pix_charges c ON c.externalId=e.chargeId WHERE c.orderId=o.id AND e.handledAt IS NULL);
CREATE SQL SECURITY INVOKER VIEW draw_official AS SELECT r.id ref,r.drawId,r.total,r.closed,r.frozen,r.actor,r.engine,s.selected,s.ends,s.hash,s.nonce,s.commitment,s.idx,e.number,e.buyer,e.orderId,e.label,m.at revealed,p.at published FROM draw_runs r JOIN draw_results s ON s.run=r.id JOIN draw_entries e ON e.run=r.id AND e.idx=s.idx LEFT JOIN draw_marks m ON m.run=r.id AND m.kind='reveal' LEFT JOIN draw_marks p ON p.run=r.id AND p.kind='publish';
DELIMITER $$
CREATE TRIGGER admin_fee AFTER UPDATE ON pix_control FOR EACH ROW
BEGIN
IF NEW.state='received' AND NEW.net BETWEEN 0 AND NEW.gross THEN
 INSERT IGNORE INTO admin_fees VALUES(NEW.orderId,NEW.gross-NEW.net); 
END IF;
END$$
CREATE TRIGGER admin_refund AFTER UPDATE ON pix_control FOR EACH ROW
BEGIN
IF NEW.refunded>0 AND OLD.refunded<>NEW.refunded THEN
 INSERT IGNORE INTO admin_refunds SELECT NEW.orderId,NEW.refunded,NEW.refunded-coalesce(max(cumulative),0),NEW.checked FROM admin_refunds WHERE orderId=NEW.orderId HAVING NEW.refunded>coalesce(max(cumulative),0); 
END IF;
END$$
CREATE TRIGGER buyer_accept AFTER UPDATE ON buyer_otp FOR EACH ROW
BEGIN
IF OLD.used IS NULL AND NEW.used IS NOT NULL THEN

 UPDATE buyer_sessions SET revoked=UNIX_TIMESTAMP()*1000 WHERE device=NEW.device AND participant IS NOT NULL AND revoked IS NULL;
 INSERT INTO buyer_sessions(hash,device,participant,recipient,expires) SELECT NEW.used,NEW.device,NEW.participant,NEW.recipient,least(expires,UNIX_TIMESTAMP()*1000+43200000) FROM buyer_sessions WHERE hash=NEW.device AND revoked IS NULL AND expires>UNIX_TIMESTAMP()*1000;
 INSERT INTO buyer_access(device,action,at) VALUES(NEW.device,'verified',UNIX_TIMESTAMP()*1000);

END IF;
END$$
CREATE TRIGGER checkout_cancel_draw AFTER UPDATE ON numbered_draws FOR EACH ROW
BEGIN
IF NEW.status='cancelled' AND OLD.status<>NEW.status THEN

 UPDATE order_details SET actor='admin' WHERE orderId IN (SELECT id FROM numbered_orders WHERE drawId=NEW.id AND status='pending');
 UPDATE numbered_orders SET status='cancelled' WHERE drawId=NEW.id AND status='pending' AND paid IS NULL AND NOT EXISTS(SELECT 1 FROM pix_charges WHERE orderId=numbered_orders.id);

END IF;
END$$
CREATE TRIGGER checkout_claim AFTER INSERT ON order_details FOR EACH ROW
BEGIN

 DECLARE locked_id VARCHAR(191); SELECT d.id INTO locked_id FROM numbered_draws d JOIN numbered_orders o ON d.id=o.drawId WHERE o.id=NEW.orderId FOR UPDATE;
 IF NOT EXISTS(
 SELECT 1 FROM numbered_orders o JOIN numbered_draws d ON d.id=o.drawId WHERE o.id=NEW.orderId
 AND d.status='published' AND d.version=NEW.drawVersion AND o.status='pending'
 AND o.created=NEW.accepted AND o.expires=o.created+JSON_VALUE(d.config,'$.minutes')*60000
 AND NEW.unit=JSON_VALUE(d.config,'$.price') AND o.amount=NEW.quantity*NEW.unit
 AND NEW.quantity BETWEEN JSON_VALUE(d.config,'$.min') AND JSON_VALUE(d.config,'$.max')
 AND UNIX_TIMESTAMP(STR_TO_DATE(JSON_VALUE(d.config,'$.opens'),'%Y-%m-%dT%H:%i'))+10800<=UNIX_TIMESTAMP()
 AND UNIX_TIMESTAMP(STR_TO_DATE(JSON_VALUE(d.config,'$.closes'),'%Y-%m-%dT%H:%i'))+10800>UNIX_TIMESTAMP()
 ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='checkout_closed'; END IF;
 IF EXISTS(
 SELECT 1 FROM numbered_orders o JOIN numbered_draws d ON d.id=o.drawId WHERE o.id=NEW.orderId
 AND JSON_VALUE(d.config,'$.limit')>0 AND NEW.quantity+(
 SELECT count(*) FROM numbered_tickets t WHERE t.drawId=o.drawId AND t.participant=o.participant AND
 (t.state='sold' OR (t.state='reserved' AND t.expires>NEW.accepted))
 )>JSON_VALUE(d.config,'$.limit')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='checkout_limit'; END IF;
 IF EXISTS(SELECT 1 FROM order_details x JOIN numbered_orders o ON o.id=x.orderId
 WHERE x.sessionHash=NEW.sessionHash AND x.orderId<>NEW.orderId AND o.drawId=(SELECT drawId FROM numbered_orders WHERE id=NEW.orderId)
 AND o.status='pending' AND o.expires>NEW.accepted) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='checkout_active'; END IF;
 DELETE FROM numbered_tickets WHERE state='available' AND drawId=(SELECT drawId FROM numbered_orders WHERE id=NEW.orderId)
 AND number IN (SELECT value FROM JSON_TABLE(NEW.numbers, '$[*]' COLUMNS (pos FOR ORDINALITY, value BIGINT PATH '$' ERROR ON ERROR)) AS j);
 INSERT INTO numbered_tickets(drawId,number,state,participant,orderId,reserved,expires)
 SELECT o.drawId,j.value,'reserved',o.participant,o.id,o.created,o.expires FROM numbered_orders o,JSON_TABLE(NEW.numbers, '$[*]' COLUMNS (pos FOR ORDINALITY, value BIGINT PATH '$' ERROR ON ERROR)) AS j WHERE o.id=NEW.orderId;
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details)
 SELECT drawId,'reserve',NEW.drawVersion,created,'buyer',json_object('code',NEW.code,'quantity',NEW.quantity) FROM numbered_orders WHERE id=NEW.orderId;

END$$
CREATE TRIGGER checkout_hold AFTER INSERT ON pix_charges FOR EACH ROW
BEGIN
IF NEW.reconciled IS NULL THEN

 UPDATE numbered_tickets SET expires=8640000000000000 WHERE orderId=NEW.orderId AND state='reserved';

END IF;
END$$
CREATE TRIGGER checkout_release AFTER UPDATE ON numbered_orders FOR EACH ROW
BEGIN
IF OLD.status<>NEW.status THEN

 DELETE FROM numbered_tickets WHERE orderId=NEW.id AND drawId=NEW.drawId AND state='reserved' AND NEW.status IN ('cancelled','expired');
 UPDATE order_details SET cancelled=FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000) WHERE orderId=NEW.id AND NEW.status='cancelled';
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details)
 SELECT NEW.drawId,NEW.status,drawVersion,UNIX_TIMESTAMP()*1000,CASE WHEN NEW.status='cancelled' THEN actor ELSE 'system' END,json_object('code',code) FROM order_details WHERE orderId=NEW.id;

END IF;
END$$
CREATE TRIGGER checkout_transition BEFORE UPDATE ON numbered_orders FOR EACH ROW
BEGIN
IF OLD.status<>NEW.status THEN

 IF NOT ((OLD.status='pending' AND NEW.status IN ('cancelled','expired','late','paid'))
 OR (OLD.status='late' AND NEW.status IN ('paid','refunded','expired')) OR (OLD.status='paid' AND NEW.status='refunded'))
 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='illegal_transition'; END IF;
 IF NEW.status IN ('expired','cancelled') AND (OLD.paid IS NOT NULL OR NEW.paid IS NOT NULL OR EXISTS(
 SELECT 1 FROM pix_charges WHERE orderId=OLD.id AND reconciled IS NULL)) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='protected_payment'; END IF;
 IF NEW.status='paid' AND NEW.paid IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='missing_payment'; END IF;

END IF;
END$$
CREATE TRIGGER draw_close_event AFTER UPDATE ON numbered_draws FOR EACH ROW
BEGIN
IF NEW.status='closed' AND OLD.status!='closed' THEN
 INSERT INTO draw_events(drawId,action,at,actor) VALUES(NEW.id,'close',NEW.updated,'admin'); 
END IF;
END$$
CREATE TRIGGER draw_entries_DELETE BEFORE DELETE ON draw_entries FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_entries_UPDATE BEFORE UPDATE ON draw_entries FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_events_DELETE BEFORE DELETE ON draw_events FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_events_UPDATE BEFORE UPDATE ON draw_events FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_freeze AFTER INSERT ON draw_runs FOR EACH ROW
BEGIN

 IF NOT EXISTS(SELECT 1 FROM numbered_draws d WHERE d.id=NEW.drawId AND d.status='closed' AND d.ends IS NULL AND d.winner IS NULL) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='not_closed'; END IF;
 IF EXISTS(SELECT 1 FROM draws WHERE ends>NEW.frozen) OR EXISTS(SELECT 1 FROM numbered_draws WHERE ends>NEW.frozen) OR EXISTS(SELECT 1 FROM draw_runs r WHERE r.id!=NEW.id AND NOT EXISTS(SELECT 1 FROM draw_results s WHERE s.run=r.id)) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='busy'; END IF;
 IF EXISTS(SELECT 1 FROM draw_issues WHERE drawId=NEW.drawId) OR EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=NEW.drawId AND state='reserved') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='pending'; END IF;
 INSERT INTO draw_entries SELECT NEW.id,row_number() OVER(ORDER BY number)-1,number,orderId,buyer,label,mask,paid FROM draw_eligible WHERE drawId=NEW.drawId AND ruleVersion=NEW.rules ORDER BY number;
 IF NEW.total!=(SELECT count(*) FROM draw_entries WHERE run=NEW.id) OR NEW.total!=(SELECT sum(quantity) FROM draw_paid WHERE drawId=NEW.drawId) OR NEW.total!=(SELECT count(*) FROM numbered_tickets t LEFT JOIN numbered_orders o ON o.id=t.orderId WHERE t.drawId=NEW.drawId AND t.state='sold' AND coalesce(o.status,'')!='refunded') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='mismatch'; END IF;
 INSERT INTO draw_events(drawId,action,at,actor) VALUES(NEW.drawId,'freeze',NEW.frozen,NEW.actor);

END$$
CREATE TRIGGER draw_later AFTER UPDATE ON pix_control FOR EACH ROW
BEGIN
IF NEW.state!=OLD.state OR NEW.refunded!=OLD.refunded THEN
 INSERT INTO draw_events(drawId,action,at,actor) SELECT o.drawId,'financial_after_freeze',UNIX_TIMESTAMP()*1000,'system' FROM numbered_orders o JOIN draw_runs r ON r.drawId=o.drawId WHERE o.id=NEW.orderId; 
END IF;
END$$
CREATE TRIGGER draw_limit BEFORE INSERT ON draw_entries FOR EACH ROW
BEGIN
IF NEW.idx<0 OR NEW.idx>=(SELECT total FROM draw_runs WHERE id=NEW.run) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END IF;
END$$
CREATE TRIGGER draw_mark BEFORE INSERT ON draw_marks FOR EACH ROW
BEGIN

 IF NEW.at<(SELECT ends FROM draw_results WHERE run=NEW.run) OR (NEW.kind='publish' AND NOT EXISTS(SELECT 1 FROM draw_marks WHERE run=NEW.run AND kind='reveal')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='early'; END IF;

END$$
CREATE TRIGGER draw_mark_log AFTER INSERT ON draw_marks FOR EACH ROW
BEGIN
 INSERT INTO draw_events(drawId,action,at,actor) SELECT drawId,NEW.kind,NEW.at,actor FROM draw_runs WHERE id=NEW.run; 
END$$
CREATE TRIGGER draw_marks_DELETE BEFORE DELETE ON draw_marks FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_marks_UPDATE BEFORE UPDATE ON draw_marks FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_protect BEFORE UPDATE ON numbered_draws FOR EACH ROW
BEGIN
IF EXISTS(SELECT 1 FROM draw_runs WHERE drawId=OLD.id) AND NOT (OLD.status='closed' AND NEW.status='drawing' AND EXISTS(SELECT 1 FROM draw_results s JOIN draw_runs r ON r.id=s.run WHERE r.drawId=OLD.id AND s.ends=NEW.ends AND s.commitment=NEW.commitment)) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END IF;
END$$
CREATE TRIGGER draw_results_DELETE BEFORE DELETE ON draw_results FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_results_UPDATE BEFORE UPDATE ON draw_results FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_runs_DELETE BEFORE DELETE ON draw_runs FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_runs_UPDATE BEFORE UPDATE ON draw_runs FOR EACH ROW
BEGIN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='immutable'; 
END$$
CREATE TRIGGER draw_set AFTER INSERT ON draw_results FOR EACH ROW
BEGIN

 UPDATE numbered_draws SET status='drawing',ends=NEW.ends,winner=(SELECT number FROM draw_entries WHERE run=NEW.run AND idx=NEW.idx),participant=(SELECT buyer FROM draw_entries WHERE run=NEW.run AND idx=NEW.idx),commitment=NEW.commitment,updated=NEW.selected,version=version+1,action='start' WHERE id=(SELECT drawId FROM draw_runs WHERE id=NEW.run);
 INSERT INTO draw_events(drawId,action,at,actor) SELECT drawId,'selected',NEW.selected,actor FROM draw_runs WHERE id=NEW.run;

END$$
CREATE TRIGGER draws_sealed_delete BEFORE DELETE ON draws FOR EACH ROW
BEGIN
IF OLD.ends IS NOT NULL THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='sealed draw'; 
END IF;
END$$
CREATE TRIGGER draws_sealed_update BEFORE UPDATE ON draws FOR EACH ROW
BEGIN
IF OLD.ends IS NOT NULL THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='sealed draw'; 
END IF;
END$$
CREATE TRIGGER history_contact AFTER UPDATE ON order_details FOR EACH ROW
BEGIN

 UPDATE buyer_history SET recipient=CASE WHEN (OLD.contact <=> NEW.contact) THEN recipient ELSE NULL END,device=NEW.sessionHash,code=NEW.code WHERE orderId=NEW.orderId;

END$$
CREATE TRIGGER history_insert AFTER INSERT ON order_details FOR EACH ROW
BEGIN

 INSERT INTO buyer_history(orderId,participant,device,created,code)
 SELECT id,participant,NEW.sessionHash,created,NEW.code FROM numbered_orders WHERE id=NEW.orderId;

END$$
CREATE TRIGGER history_owner AFTER UPDATE ON numbered_orders FOR EACH ROW
BEGIN

 UPDATE buyer_history SET participant=NEW.participant,created=NEW.created WHERE orderId=NEW.id;

END$$
CREATE TRIGGER numbered_delete BEFORE DELETE ON numbered_draws FOR EACH ROW
BEGIN
IF OLD.status<>'draft' THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='protected draw'; 
END IF;
END$$
CREATE TRIGGER numbered_lock BEFORE UPDATE ON numbered_draws FOR EACH ROW
BEGIN
IF OLD.status IN ('drawing','cancelled')
OR (OLD.config<>NEW.config AND (EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=OLD.id) OR EXISTS(SELECT 1 FROM numbered_orders WHERE drawId=OLD.id))) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='protected draw'; 
END IF;
END$$
CREATE TRIGGER numbered_log_DELETE AFTER DELETE ON numbered_draws FOR EACH ROW
BEGIN

INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(OLD.id,'delete',OLD.version,UNIX_TIMESTAMP()*1000,'admin',json_object('status',OLD.status,'title',JSON_VALUE(OLD.config,'$.title'),'count',JSON_VALUE(OLD.config,'$.count'),'price',JSON_VALUE(OLD.config,'$.price'),'commitment',OLD.commitment)); 
END$$
CREATE TRIGGER numbered_log_INSERT AFTER INSERT ON numbered_draws FOR EACH ROW
BEGIN

INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(NEW.id,NEW.action,NEW.version,UNIX_TIMESTAMP()*1000,'admin',json_object('status',NEW.status,'title',JSON_VALUE(NEW.config,'$.title'),'count',JSON_VALUE(NEW.config,'$.count'),'price',JSON_VALUE(NEW.config,'$.price'),'commitment',NEW.commitment)); 
END$$
CREATE TRIGGER numbered_log_UPDATE AFTER UPDATE ON numbered_draws FOR EACH ROW
BEGIN

INSERT INTO numbered_audit(drawId,action,version,at,actor,details) VALUES(NEW.id,NEW.action,NEW.version,UNIX_TIMESTAMP()*1000,'admin',json_object('status',NEW.status,'title',JSON_VALUE(NEW.config,'$.title'),'count',JSON_VALUE(NEW.config,'$.count'),'price',JSON_VALUE(NEW.config,'$.price'),'commitment',NEW.commitment)); 
END$$
CREATE TRIGGER numbered_no_sold_delete BEFORE DELETE ON numbered_tickets FOR EACH ROW
BEGIN
IF OLD.state='sold' THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='protected ticket'; 
END IF;
END$$
CREATE TRIGGER numbered_no_sold_update BEFORE UPDATE ON numbered_tickets FOR EACH ROW
BEGIN
IF OLD.state='sold' OR NEW.drawId<>OLD.drawId OR NEW.number<>OLD.number
OR (OLD.state='reserved' AND OLD.expires>UNIX_TIMESTAMP()*1000 AND (NOT (NEW.orderId <=> OLD.orderId) OR NOT (NEW.participant <=> OLD.participant))) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='protected ticket'; 
END IF;
END$$
CREATE TRIGGER numbered_public_link AFTER INSERT ON numbered_draws FOR EACH ROW
BEGIN

 INSERT INTO numbered_links(drawId,slug) VALUES(NEW.id,coalesce(JSON_VALUE(NEW.config,'$.publicName'),'sorteio')||'-'||lower(hex(random_bytes(6))));

END$$
CREATE TRIGGER numbered_range BEFORE INSERT ON numbered_tickets FOR EACH ROW
BEGIN
IF NOT EXISTS (SELECT 1 FROM numbered_draws WHERE id=NEW.drawId AND status='published'
AND NEW.number>=JSON_VALUE(config,'$.first') AND NEW.number<JSON_VALUE(config,'$.first')+JSON_VALUE(config,'$.count'))
OR EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=NEW.drawId AND number=NEW.number AND state='sold') THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='invalid ticket'; 
END IF;
END$$
CREATE TRIGGER pix_change AFTER UPDATE ON pix_control FOR EACH ROW
BEGIN
IF OLD.state<>NEW.state THEN

 UPDATE numbered_orders SET status='late' WHERE id=NEW.orderId AND status='pending' AND NEW.state='review';
 UPDATE pix_charges SET reconciled=NEW.checked,qr=NULL,copyPaste=NULL WHERE orderId=NEW.orderId AND NEW.state IN ('cancelled','expired','refunded');
 UPDATE numbered_orders SET status=IF(status='late','expired',NEW.state) WHERE id=NEW.orderId AND status IN ('pending','late') AND NEW.state IN ('expired','cancelled');
 UPDATE numbered_orders SET status='refunded' WHERE id=NEW.orderId AND status='paid' AND NEW.state='refunded';
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details) SELECT o.drawId,'pix_'||NEW.state,x.drawVersion,UNIX_TIMESTAMP()*1000,'system',json_object('code',x.code,'reason',NEW.reason,'gross',NEW.gross) FROM numbered_orders o JOIN order_details x ON x.orderId=o.id WHERE o.id=NEW.orderId;

END IF;
END$$
CREATE TRIGGER pix_claim AFTER INSERT ON pix_control FOR EACH ROW
BEGIN

 IF NOT EXISTS(SELECT 1 FROM numbered_orders WHERE id=NEW.orderId AND status='pending' AND expires>UNIX_TIMESTAMP()*1000) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='inactive'; END IF;
 INSERT INTO pix_charges(orderId,externalId,expires) SELECT id,'local_'||id,expires FROM numbered_orders WHERE id=NEW.orderId;
 INSERT INTO numbered_audit(drawId,action,version,at,actor,details) SELECT o.drawId,'pix_create',x.drawVersion,UNIX_TIMESTAMP()*1000,'system',json_object('code',x.code,'provider',NEW.provider) FROM numbered_orders o JOIN order_details x ON x.orderId=o.id WHERE o.id=NEW.orderId;

END$$
CREATE TRIGGER pix_sale AFTER UPDATE ON pix_control FOR EACH ROW
BEGIN
IF NEW.state='received' AND OLD.state<>'received' THEN

 IF NOT EXISTS(SELECT 1 FROM numbered_orders o JOIN order_details x ON x.orderId=o.id JOIN numbered_draws d ON d.id=o.drawId WHERE o.id=NEW.orderId AND o.status IN ('pending','late') AND d.status!='cancelled' AND o.amount=NEW.gross AND NEW.checked>=o.created AND NEW.checked<o.expires AND x.quantity=(SELECT count(*) FROM numbered_tickets t WHERE t.orderId=o.id AND t.drawId=o.drawId AND t.participant=o.participant AND t.state='reserved' AND t.number IN (SELECT value FROM JSON_TABLE(x.numbers, '$[*]' COLUMNS (pos FOR ORDINALITY, value BIGINT PATH '$' ERROR ON ERROR)) AS j))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='unsafe_sale'; END IF;
 UPDATE numbered_tickets SET state='sold',paid=NEW.checked WHERE orderId=NEW.orderId AND state='reserved';
 UPDATE numbered_orders SET status='paid',paid=NEW.checked WHERE id=NEW.orderId;
 UPDATE pix_charges SET reconciled=NEW.checked,qr=NULL,copyPaste=NULL WHERE orderId=NEW.orderId;

END IF;
END$$
DELIMITER ;
SET SESSION sql_mode=@sortiva_mode;
