CREATE TABLE printpilot_test_environment (
 id INTEGER PRIMARY KEY CHECK(id=1),
 marker TEXT NOT NULL CHECK(marker='printpilot-mini-v21-test-only-20261219')
);
INSERT INTO printpilot_test_environment(id,marker) VALUES(1,'printpilot-mini-v21-test-only-20261219');
-- Fictional demo fixtures only, no copies from another database. The test week begins on the current Monday (UTC).
INSERT INTO jobs(id,payload,planned_date,status,position,updated_by)
SELECT 'TEST-001',json_object('id','TEST-001','customer','Musterkunde GmbH','product','Flyer DIN lang · 4/4','date',date('now','weekday 0','-6 days'),'dueDate',date('now','weekday 0','-4 days'),'status','In Produktion','steps',json_array('Schneiden','Falzen','Verpacken'),'quantity','600','machine','Xerox Iridesse','notes','','hint','Von 600 Stück bitte 100 Stück auf A4 falzen.','fixed',json('false')),date('now','weekday 0','-6 days'),'In Produktion',1024,'test-seed@example.test';
INSERT INTO jobs(id,payload,planned_date,status,position,updated_by)
SELECT 'TEST-002',json_object('id','TEST-002','customer','Beispielverlag','product','Broschüre A4 · 24 Seiten','date',date('now','weekday 0','-5 days'),'dueDate',date('now','weekday 0','-3 days'),'status','Freigegeben','steps',json_array('Falzen','Heften'),'quantity','1.200','machine','Xerox Iridesse','notes','','hint','','fixed',json('true')),date('now','weekday 0','-5 days'),'Freigegeben',1024,'test-seed@example.test';
INSERT INTO jobs(id,payload,planned_date,status,position,updated_by)
SELECT 'TEST-003',json_object('id','TEST-003','customer','Musteragentur','product','Aufkleber konturgeschnitten','date',date('now','weekday 0','-3 days'),'dueDate',date('now','weekday 0','-2 days'),'status','Neu / ungeprüft','steps',json_array('Drucken','Konturschnitt'),'quantity','300','machine','Mimaki CJV150','notes','','hint','','fixed',json('false')),date('now','weekday 0','-3 days'),'Neu / ungeprüft',1024,'test-seed@example.test';
INSERT INTO machines(name) VALUES('Xerox Iridesse'),('Mimaki CJV150'),('Polar 92');
INSERT INTO job_comments(id,job_id,actor,actor_initials,message) VALUES('TEST-COMMENT-1','TEST-001','test-seed@example.test','TEST','Musterkommentar: Falzmuster vor dem Start prüfen.');
INSERT INTO materials(id,sku,name,category,location,unit,minimum_milli,updated_by,format,grammage) VALUES
 ('00000000-0000-4000-8000-000000000001','TEST-PAP-001','Musterkarton 300 g','Papier','Testregal A','Bogen',1500000,'test-seed@example.test','SRA3',300),
 ('00000000-0000-4000-8000-000000000002','TEST-LAM-001','Musterlaminat glänzend','Laminat','Testregal B','m',20000,'test-seed@example.test','137 cm',NULL),
 ('00000000-0000-4000-8000-000000000003','TEST-TIN-001','Mustertinte Magenta','Tinte','Testregal C','Stück',2000,'test-seed@example.test','440 ml',NULL);
INSERT INTO material_movements(id,material_id,direction,quantity_milli,stock_after_milli,unit,note,actor,actor_initials,reference) VALUES
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000001','in',800000,800000,'Bogen','Fiktiver Anfangsbestand','test-seed@example.test','TEST','TEST-LS-001'),
 ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000002','in',12000,12000,'m','Fiktiver Anfangsbestand','test-seed@example.test','TEST','TEST-LS-002');
INSERT INTO purchase_suppliers(id,name,customer_no,address) VALUES('00000000-0000-4000-8000-000000000201','Muster Folien & Tinte','TEST-101','Musterweg 1, 00000 Musterstadt'),('00000000-0000-4000-8000-000000000202','Muster Papierhandel','TEST-102','Musterweg 2, 00000 Musterstadt');
INSERT INTO purchase_offers(id,supplier_id,material_id,supplier_sku,price_cents,basis_milli) VALUES
 ('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000002','TEST-LAM',320,1000),
 ('00000000-0000-4000-8000-000000000302','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000003','TEST-TIN',6900,1000),
 ('00000000-0000-4000-8000-000000000303','00000000-0000-4000-8000-000000000202','00000000-0000-4000-8000-000000000001','TEST-PAP',8500,1000000);
-- No user rows: actual test identities require explicit assignment, never copy a roster.

-- Separate privilege and module configuration, scoped exclusively to the new test D1.
CREATE TABLE test_superadmins (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(email)
);
CREATE TABLE test_module_config (
 id INTEGER PRIMARY KEY CHECK(id=1),
 production INTEGER NOT NULL DEFAULT 1 CHECK(production IN (0,1)),
 comments INTEGER NOT NULL DEFAULT 1 CHECK(comments IN (0,1)),
 materials INTEGER NOT NULL DEFAULT 1 CHECK(materials IN (0,1)),
 purchases INTEGER NOT NULL DEFAULT 1 CHECK(purchases IN (0,1)),
 messenger INTEGER NOT NULL DEFAULT 0 CHECK(messenger IN (0,1)),
 periodicals INTEGER NOT NULL DEFAULT 0 CHECK(periodicals IN (0,1)),
 personnel INTEGER NOT NULL DEFAULT 0 CHECK(personnel IN (0,1)),
 adressmanager INTEGER NOT NULL DEFAULT 0 CHECK(adressmanager IN (0,1)),
 toolsammlung INTEGER NOT NULL DEFAULT 0 CHECK(toolsammlung IN (0,1)),
 pdfstudio INTEGER NOT NULL DEFAULT 1 CHECK(pdfstudio IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_by TEXT NOT NULL DEFAULT 'test-seed@example.test',
 CHECK(comments<=production),
 CHECK(purchases<=materials)
);
INSERT INTO test_module_config(id) VALUES(1);

