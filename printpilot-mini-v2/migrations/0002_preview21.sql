-- PrintPilot Mini 2.1: role extension, short user codes and audited finishing steps.
-- Applied ONLY to a separate 2.1 test database, never to the live 2.0 database without approval.
CREATE TABLE users_v21 (
 email TEXT PRIMARY KEY COLLATE NOCASE,
 role TEXT NOT NULL CHECK(role IN ('admin','user','production','display')),
 initials TEXT NOT NULL DEFAULT '' CHECK(length(initials)<=4),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO users_v21(email,role,active,created_at)
 SELECT email,role,active,created_at FROM users;
DROP TABLE users;
ALTER TABLE users_v21 RENAME TO users;
CREATE UNIQUE INDEX idx_user_initials ON users(initials) WHERE initials<>'';
CREATE TABLE finishing_steps (
 job_id TEXT NOT NULL,
 step_index INTEGER NOT NULL CHECK(step_index>=0 AND step_index<30),
 completed INTEGER NOT NULL CHECK(completed IN (0,1)),
 actor TEXT NOT NULL,
 actor_initials TEXT NOT NULL,
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(job_id,step_index),
 FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
);
CREATE INDEX idx_finishing_steps_job ON finishing_steps(job_id);
