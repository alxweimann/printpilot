-- Module 3 extension, apply only to isolated 2.1 D1 after 0006.
-- Group membership and original document metadata are immutable. Existing orders remain untouched.
ALTER TABLE purchase_suppliers ADD COLUMN address TEXT NOT NULL DEFAULT '' CHECK(length(address)<=400);
CREATE TABLE purchase_groups (
 id TEXT PRIMARY KEY, group_no TEXT NOT NULL UNIQUE,
 supplier_id TEXT NOT NULL REFERENCES purchase_suppliers(id), supplier_name TEXT NOT NULL,
 customer_no TEXT NOT NULL, contact TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL,
 delivery_address TEXT NOT NULL DEFAULT '' CHECK(length(delivery_address)<=400),
 supplier_revision INTEGER NOT NULL,
 selection_json TEXT NOT NULL CHECK(json_valid(selection_json) AND json_type(selection_json)='array' AND json_array_length(selection_json) BETWEEN 2 AND 30),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=300),
 status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','ordered','cancelled')),
 revision INTEGER NOT NULL DEFAULT 1,
 created_by TEXT NOT NULL, created_initials TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 changed_by TEXT NOT NULL, changed_initials TEXT NOT NULL, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 change_note TEXT NOT NULL DEFAULT '' CHECK(length(change_note)<=300)
);
CREATE TABLE purchase_group_lines (
 group_id TEXT NOT NULL REFERENCES purchase_groups(id),
 position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 30),
 order_id TEXT NOT NULL UNIQUE REFERENCES purchase_orders(id),
 material_name TEXT NOT NULL, material_sku TEXT NOT NULL, material_detail TEXT NOT NULL,
 PRIMARY KEY(group_id,position)
);
-- One SQL statement binds ALL selected approved revisions to the new group, or none.
CREATE TRIGGER purchase_group_create AFTER INSERT ON purchase_groups
BEGIN
 SELECT CASE WHEN NEW.status<>'approved' OR NEW.revision<>1 OR NOT EXISTS(
  SELECT 1 FROM purchase_suppliers s WHERE s.id=NEW.supplier_id AND s.revision=NEW.supplier_revision
 ) THEN RAISE(ABORT,'Sammelbestellung: Lieferant geändert') END;
 INSERT INTO purchase_group_lines(group_id,position,order_id,material_name,material_sku,material_detail)
 SELECT NEW.id,CAST(j.key AS INTEGER)+1,o.id,m.name,m.sku,
  trim(coalesce(m.manufacturer,'') || CASE WHEN coalesce(m.format,'')<>'' THEN ' · '||m.format ELSE '' END ||
    CASE WHEN m.grammage IS NOT NULL THEN ' · '||m.grammage||' g/m²' ELSE '' END,' ·')
 FROM json_each(NEW.selection_json) j
 JOIN purchase_orders o ON o.id=json_extract(j.value,'$.id') AND o.revision=json_extract(j.value,'$.revision')
 JOIN materials m ON m.id=o.material_id
 WHERE o.status='approved' AND o.supplier_id=NEW.supplier_id
 AND NOT EXISTS(SELECT 1 FROM purchase_group_lines l WHERE l.order_id=o.id);
 SELECT CASE WHEN changes()<>json_array_length(NEW.selection_json) THEN RAISE(ABORT,'Sammelbestellung: Positionen geändert oder bereits gebündelt') END;
 UPDATE purchase_orders SET revision=revision+1,updated_at=NEW.created_at
 WHERE id IN (SELECT order_id FROM purchase_group_lines WHERE group_id=NEW.id);
 INSERT INTO purchase_events(order_id,action,status,note,actor,actor_initials)
 SELECT order_id,'group_create','approved',NEW.group_no,NEW.created_by,NEW.created_initials
 FROM purchase_group_lines WHERE group_id=NEW.id;
END;
CREATE TRIGGER purchase_group_lines_no_change BEFORE UPDATE ON purchase_group_lines BEGIN SELECT RAISE(ABORT,'Sammelbestellung: Positionen unveränderlich'); END;
CREATE TRIGGER purchase_group_lines_no_delete BEFORE DELETE ON purchase_group_lines BEGIN SELECT RAISE(ABORT,'Sammelbestellung: Positionen unveränderlich'); END;
CREATE TRIGGER purchase_groups_no_delete BEFORE DELETE ON purchase_groups BEGIN SELECT RAISE(ABORT,'Sammelbestellung: Historie unveränderlich'); END;
CREATE TRIGGER purchase_group_update_guard BEFORE UPDATE ON purchase_groups
BEGIN
 SELECT CASE WHEN NEW.id<>OLD.id OR NEW.group_no<>OLD.group_no OR NEW.supplier_id<>OLD.supplier_id OR
 NEW.supplier_name<>OLD.supplier_name OR NEW.supplier_revision<>OLD.supplier_revision OR NEW.customer_no<>OLD.customer_no OR
 NEW.contact<>OLD.contact OR NEW.email<>OLD.email OR NEW.phone<>OLD.phone OR NEW.address<>OLD.address OR NEW.delivery_address<>OLD.delivery_address OR NEW.note<>OLD.note OR
 NEW.selection_json<>OLD.selection_json OR NEW.created_by<>OLD.created_by OR NEW.created_initials<>OLD.created_initials OR NEW.created_at<>OLD.created_at
 THEN RAISE(ABORT,'Sammelbestellung: Dokument unveränderlich') END;
 SELECT CASE WHEN NEW.revision<>OLD.revision+1 OR NOT (
  (OLD.status='approved' AND NEW.status IN ('ordered','cancelled')) OR (OLD.status='ordered' AND NEW.status='cancelled')
 ) OR (NEW.status='cancelled' AND length(trim(NEW.change_note))=0)
 OR EXISTS(SELECT 1 FROM purchase_group_lines l JOIN purchase_orders o ON o.id=l.order_id
  WHERE l.group_id=OLD.id AND (o.status<>OLD.status OR o.received_milli<>0))
 THEN RAISE(ABORT,'Sammelbestellung: Statuswechsel nicht möglich') END;
END;
CREATE TRIGGER purchase_group_update AFTER UPDATE ON purchase_groups
BEGIN
 UPDATE purchase_orders SET status=NEW.status,revision=revision+1,updated_at=NEW.changed_at
 WHERE id IN (SELECT order_id FROM purchase_group_lines WHERE group_id=NEW.id);
 INSERT INTO purchase_events(order_id,action,status,note,actor,actor_initials)
 SELECT order_id,CASE WHEN NEW.status='ordered' THEN 'group_order' ELSE 'group_cancel' END,NEW.status,
 NEW.group_no || CASE WHEN NEW.change_note<>'' THEN ': '||NEW.change_note ELSE '' END,NEW.changed_by,NEW.changed_initials
 FROM purchase_group_lines WHERE group_id=NEW.id;
END;
-- A grouped order can be received individually, but cannot independently be ordered/cancelled.
CREATE TRIGGER purchase_group_member_guard BEFORE UPDATE ON purchase_orders
WHEN EXISTS(SELECT 1 FROM purchase_group_lines l WHERE l.order_id=OLD.id)
BEGIN
 SELECT CASE WHEN NEW.status<>OLD.status AND NEW.status NOT IN ('partial','received') AND NOT EXISTS(
  SELECT 1 FROM purchase_group_lines l JOIN purchase_groups g ON g.id=l.group_id WHERE l.order_id=OLD.id AND g.status=NEW.status
 ) THEN RAISE(ABORT,'Sammelbestellung: bitte Status gemeinsam ändern') END;
 SELECT CASE WHEN NEW.order_no<>OLD.order_no OR NEW.material_id<>OLD.material_id OR NEW.unit<>OLD.unit OR
 NEW.quantity_milli<>OLD.quantity_milli OR NEW.supplier_id IS NOT OLD.supplier_id OR NEW.offer_id IS NOT OLD.offer_id OR
 NEW.supplier_name IS NOT OLD.supplier_name OR NEW.supplier_sku IS NOT OLD.supplier_sku OR
 NEW.price_cents IS NOT OLD.price_cents OR NEW.basis_milli IS NOT OLD.basis_milli
 THEN RAISE(ABORT,'Sammelbestellung: Konditionen unveränderlich') END;
END;
