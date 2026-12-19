-- PrintPilot Mini 2.1 / Materiallager. ONLY for the separate 2.1 test D1.
-- Quantities are integer thousandths of the unit, avoiding floating-point stock drift.
CREATE TABLE materials (
 id TEXT PRIMARY KEY,
 sku TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(sku) BETWEEN 1 AND 60),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
 category TEXT NOT NULL CHECK(category IN ('Papier','Folien','Tinte','Laminat','Verbrauchsmaterial')),
 location TEXT NOT NULL CHECK(length(location) BETWEEN 1 AND 100),
 unit TEXT NOT NULL CHECK(unit IN ('Bogen','Stück','m','m²','kg','l','ml','Rollen','Packungen','Kartons')),
 stock_milli INTEGER NOT NULL DEFAULT 0 CHECK(typeof(stock_milli)='integer' AND stock_milli BETWEEN 0 AND 1000000000000),
 minimum_milli INTEGER NOT NULL CHECK(typeof(minimum_milli)='integer' AND minimum_milli BETWEEN 0 AND 1000000000000),
 revision INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_by TEXT NOT NULL,
 CHECK(unit NOT IN ('Bogen','Stück','Rollen','Packungen','Kartons') OR (stock_milli%1000=0 AND minimum_milli%1000=0))
);
CREATE INDEX idx_materials_category ON materials(category,name);
CREATE TABLE material_movements (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
 direction TEXT NOT NULL CHECK(direction IN ('in','out')),
 quantity_milli INTEGER NOT NULL CHECK(typeof(quantity_milli)='integer' AND quantity_milli BETWEEN 1 AND 1000000000000),
 stock_after_milli INTEGER NOT NULL CHECK(typeof(stock_after_milli)='integer' AND stock_after_milli BETWEEN 0 AND 1000000000000),
 unit TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=300),
 actor TEXT NOT NULL,
 actor_initials TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_material_movements_history ON material_movements(material_id,seq DESC);
-- The ledger insert and balance update happen in the same SQLite statement.
CREATE TRIGGER material_movement_apply AFTER INSERT ON material_movements
BEGIN
 UPDATE materials
 SET stock_milli=NEW.stock_after_milli, revision=revision+1,
     updated_at=NEW.created_at, updated_by=NEW.actor
 WHERE id=NEW.material_id AND unit=NEW.unit
   AND stock_milli+CASE NEW.direction WHEN 'in' THEN NEW.quantity_milli ELSE -NEW.quantity_milli END=NEW.stock_after_milli;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'Materialbestand nicht konsistent') END;
END;
CREATE TRIGGER material_movement_no_update BEFORE UPDATE ON material_movements
BEGIN SELECT RAISE(ABORT,'Lagerbewegungen sind unveränderlich'); END;
CREATE TRIGGER material_movement_no_delete BEFORE DELETE ON material_movements
BEGIN SELECT RAISE(ABORT,'Lagerbewegungen sind unveränderlich'); END;
