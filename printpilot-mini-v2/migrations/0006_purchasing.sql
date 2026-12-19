-- Module 3, isolated 2.1 test database only. No changes to existing orders or inventory.
CREATE TABLE purchase_suppliers (
 id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(name) BETWEEN 1 AND 120),
 contact TEXT NOT NULL DEFAULT '' CHECK(length(contact)<=100), email TEXT NOT NULL DEFAULT '' CHECK(length(email)<=160),
 phone TEXT NOT NULL DEFAULT '' CHECK(length(phone)<=80), customer_no TEXT NOT NULL DEFAULT '' CHECK(length(customer_no)<=80),
 notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=400), revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE purchase_offers (
 id TEXT PRIMARY KEY, supplier_id TEXT NOT NULL REFERENCES purchase_suppliers(id), material_id TEXT NOT NULL REFERENCES materials(id),
 supplier_sku TEXT NOT NULL CHECK(length(supplier_sku) BETWEEN 1 AND 100),
 price_cents INTEGER NOT NULL CHECK(typeof(price_cents)='integer' AND price_cents BETWEEN 0 AND 1000000000),
 basis_milli INTEGER NOT NULL CHECK(typeof(basis_milli)='integer' AND basis_milli BETWEEN 1 AND 1000000000000),
 revision INTEGER NOT NULL DEFAULT 1, UNIQUE(supplier_id,material_id)
);
CREATE TABLE purchase_orders (
 id TEXT PRIMARY KEY, order_no TEXT NOT NULL UNIQUE,
 material_id TEXT NOT NULL REFERENCES materials(id), unit TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(typeof(quantity_milli)='integer' AND quantity_milli BETWEEN 1 AND 1000000000000),
 received_milli INTEGER NOT NULL DEFAULT 0 CHECK(typeof(received_milli)='integer' AND received_milli BETWEEN 0 AND quantity_milli),
 status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','ordered','partial','received','rejected','cancelled')),
 source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','proposal')),
 request_note TEXT NOT NULL DEFAULT '' CHECK(length(request_note)<=300),
 requested_by TEXT NOT NULL, requested_initials TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 supplier_id TEXT REFERENCES purchase_suppliers(id), offer_id TEXT REFERENCES purchase_offers(id),
 supplier_name TEXT, supplier_sku TEXT, price_cents INTEGER, basis_milli INTEGER,
 revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(status NOT IN ('approved','ordered','partial','received') OR (supplier_id IS NOT NULL AND offer_id IS NOT NULL AND price_cents IS NOT NULL AND basis_milli>0)),
 CHECK(unit NOT IN ('Bogen','Stück','Rollen','Packungen','Kartons') OR (quantity_milli%1000=0 AND received_milli%1000=0)),
 CHECK((status='partial' AND received_milli>0 AND received_milli<quantity_milli) OR (status='received' AND received_milli=quantity_milli) OR (status NOT IN ('partial','received') AND received_milli=0))
);
CREATE INDEX purchase_orders_material_status ON purchase_orders(material_id,status);
CREATE TABLE purchase_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL REFERENCES purchase_orders(id),
 action TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
 actor TEXT NOT NULL, actor_initials TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX purchase_events_order ON purchase_events(order_id,seq DESC);
CREATE TABLE purchase_receipts (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES purchase_orders(id),
 quantity_milli INTEGER NOT NULL CHECK(typeof(quantity_milli)='integer' AND quantity_milli>0),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 60),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=200), actor TEXT NOT NULL, actor_initials TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX purchase_receipts_order ON purchase_receipts(order_id);
CREATE UNIQUE INDEX purchase_receipts_unique_reference ON purchase_receipts(order_id,reference COLLATE NOCASE);
-- Freeze the quantity unit as soon as procurement depends on it.
CREATE TRIGGER purchase_material_unit_guard BEFORE UPDATE OF unit ON materials
WHEN OLD.unit<>NEW.unit AND (EXISTS(SELECT 1 FROM purchase_offers WHERE material_id=OLD.id)
 OR EXISTS(SELECT 1 FROM purchase_orders WHERE material_id=OLD.id AND status IN ('requested','approved','ordered','partial')))
BEGIN SELECT RAISE(ABORT,'Mengeneinheit ist mit Bestellwesen verknüpft'); END;
-- Receipt, stock movement, balance, order status and audit form one atomic SQL statement.
CREATE TRIGGER purchase_receipt_apply AFTER INSERT ON purchase_receipts
BEGIN
 INSERT INTO material_movements(id,material_id,direction,quantity_milli,stock_after_milli,unit,note,actor,actor_initials,reference)
 SELECT NEW.id,o.material_id,'in',NEW.quantity_milli,m.stock_milli+NEW.quantity_milli,m.unit,
   'Bestellwareneingang' || CASE WHEN NEW.note<>'' THEN ': '||NEW.note ELSE '' END,NEW.actor,NEW.actor_initials,o.order_no||' / '||NEW.reference
 FROM purchase_orders o JOIN materials m ON m.id=o.material_id
 WHERE o.id=NEW.order_id AND o.status IN ('ordered','partial') AND m.unit=o.unit
 AND NEW.quantity_milli<=o.quantity_milli-o.received_milli AND m.stock_milli+NEW.quantity_milli<=1000000000000;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'Wareneingang nicht konsistent') END;
 UPDATE purchase_orders SET received_milli=received_milli+NEW.quantity_milli,
   status=CASE WHEN received_milli+NEW.quantity_milli=quantity_milli THEN 'received' ELSE 'partial' END,
   revision=revision+1,updated_at=NEW.created_at WHERE id=NEW.order_id;
 INSERT INTO purchase_events(order_id,action,status,note,actor,actor_initials)
 SELECT id,'receipt',status,NEW.reference||' · '||NEW.note,NEW.actor,NEW.actor_initials FROM purchase_orders WHERE id=NEW.order_id;
END;
CREATE TRIGGER purchase_receipts_no_change BEFORE UPDATE ON purchase_receipts BEGIN SELECT RAISE(ABORT,'Wareneingänge unveränderlich'); END;
CREATE TRIGGER purchase_receipts_no_delete BEFORE DELETE ON purchase_receipts BEGIN SELECT RAISE(ABORT,'Wareneingänge unveränderlich'); END;
CREATE TRIGGER purchase_events_no_change BEFORE UPDATE ON purchase_events BEGIN SELECT RAISE(ABORT,'Historie unveränderlich'); END;
CREATE TRIGGER purchase_events_no_delete BEFORE DELETE ON purchase_events BEGIN SELECT RAISE(ABORT,'Historie unveränderlich'); END;
