-- ONLY apply after verifying the dedicated 2.1 test database marker and ID.
-- Missing row means NO module grants; never infer grants from ADMIN/USER/DISPLAY.
CREATE TABLE IF NOT EXISTS test_user_module_grants (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(email) ON DELETE CASCADE,
 production INTEGER NOT NULL DEFAULT 0 CHECK(production IN (0,1)),
 comments INTEGER NOT NULL DEFAULT 0 CHECK(comments IN (0,1)),
 materials INTEGER NOT NULL DEFAULT 0 CHECK(materials IN (0,1)),
 purchases INTEGER NOT NULL DEFAULT 0 CHECK(purchases IN (0,1)),
 messenger INTEGER NOT NULL DEFAULT 0 CHECK(messenger IN (0,1)),
 periodicals INTEGER NOT NULL DEFAULT 0 CHECK(periodicals IN (0,1)),
 personnel INTEGER NOT NULL DEFAULT 0 CHECK(personnel IN (0,1)),
 adressmanager INTEGER NOT NULL DEFAULT 0 CHECK(adressmanager IN (0,1)),
 toolsammlung INTEGER NOT NULL DEFAULT 0 CHECK(toolsammlung IN (0,1)),
 pdfstudio INTEGER NOT NULL DEFAULT 0 CHECK(pdfstudio IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_by TEXT NOT NULL,
 CHECK(comments<=production),
 CHECK(purchases<=materials)
);

