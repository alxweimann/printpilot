-- 2.1 Materiallager: additive extension. Apply ONLY to an isolated 2.1 test database.
-- Existing articles and movement history retain all values; older entries are regular movements.
ALTER TABLE materials ADD COLUMN manufacturer TEXT NOT NULL DEFAULT '' CHECK(length(manufacturer)<=100);
ALTER TABLE materials ADD COLUMN format TEXT NOT NULL DEFAULT '' CHECK(length(format)<=100);
ALTER TABLE materials ADD COLUMN grammage INTEGER CHECK(grammage IS NULL OR (typeof(grammage)='integer' AND grammage BETWEEN 1 AND 2000));
ALTER TABLE materials ADD COLUMN notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=400);
ALTER TABLE material_movements ADD COLUMN reference TEXT NOT NULL DEFAULT '' CHECK(length(reference)<=100);
ALTER TABLE material_movements ADD COLUMN kind TEXT NOT NULL DEFAULT 'regular' CHECK(kind IN ('regular','inventory'));
ALTER TABLE material_movements ADD COLUMN counted_milli INTEGER CHECK(
 (kind='regular' AND counted_milli IS NULL) OR
 (kind='inventory' AND typeof(counted_milli)='integer' AND counted_milli=stock_after_milli AND length(trim(note))>0)
);
