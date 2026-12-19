-- Module 4: isolated test D1 only. No changes to existing production tables or data.
-- Content is encrypted before insertion; membership, time, sender and key version remain metadata.
CREATE TABLE messenger_rooms (
 id TEXT PRIMARY KEY,
 kind TEXT NOT NULL CHECK(kind IN ('team','direct','group')),
 created_by TEXT REFERENCES users(email),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 direct_key TEXT UNIQUE,
 member_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(member_json) AND json_type(member_json)='array'),
 title_box TEXT, title_nonce TEXT, title_key TEXT,
 CHECK((kind='team' AND id='team' AND created_by IS NULL AND direct_key IS NULL AND json_array_length(member_json)=0)
 OR (kind='direct' AND direct_key IS NOT NULL AND created_by IS NOT NULL AND json_array_length(member_json)=2)
 OR (kind='group' AND direct_key IS NULL AND created_by IS NOT NULL AND json_array_length(member_json) BETWEEN 2 AND 20)),
 CHECK((kind='group' AND title_box IS NOT NULL AND title_nonce IS NOT NULL AND title_key IS NOT NULL) OR
       (kind<>'group' AND title_box IS NULL AND title_nonce IS NULL AND title_key IS NULL))
);
CREATE TABLE messenger_members (
 room_id TEXT NOT NULL REFERENCES messenger_rooms(id),
 email TEXT NOT NULL COLLATE NOCASE REFERENCES users(email),
 PRIMARY KEY(room_id,email)
);
CREATE INDEX messenger_members_email ON messenger_members(email,room_id);
CREATE TRIGGER messenger_members_create AFTER INSERT ON messenger_rooms WHEN NEW.kind<>'team'
BEGIN
 INSERT INTO messenger_members(room_id,email)
 SELECT NEW.id,u.email FROM json_each(NEW.member_json) j JOIN users u ON u.email=j.value
 WHERE u.active=1 AND u.role IN ('admin','user') AND length(u.initials) BETWEEN 2 AND 4;
 SELECT CASE WHEN changes()<>json_array_length(NEW.member_json) OR NOT EXISTS(
 SELECT 1 FROM messenger_members WHERE room_id=NEW.id AND email=NEW.created_by
 ) THEN RAISE(ABORT,'Messenger: Teilnehmer geändert') END;
END;
INSERT INTO messenger_rooms(id,kind) VALUES('team','team');
CREATE TABLE messenger_messages (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 room_id TEXT NOT NULL REFERENCES messenger_rooms(id),
 client_id TEXT NOT NULL,
 sender_email TEXT NOT NULL COLLATE NOCASE REFERENCES users(email),
 sender_initials TEXT NOT NULL CHECK(length(sender_initials) BETWEEN 2 AND 4),
 box TEXT NOT NULL CHECK(length(box) BETWEEN 24 AND 16500),
 nonce TEXT NOT NULL CHECK(length(nonce)=16),
 key_id TEXT NOT NULL CHECK(length(key_id) BETWEEN 1 AND 32),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(sender_email,client_id), UNIQUE(key_id,nonce)
);
CREATE INDEX messenger_messages_room_seq ON messenger_messages(room_id,seq DESC);
CREATE TABLE messenger_reads (
 room_id TEXT NOT NULL REFERENCES messenger_rooms(id),
 email TEXT NOT NULL COLLATE NOCASE REFERENCES users(email),
 last_seq INTEGER NOT NULL CHECK(last_seq>=0),
 PRIMARY KEY(room_id,email)
);
-- The current pilot uses fixed private memberships. No silent modification of recipients or content.
CREATE TRIGGER messenger_rooms_no_update BEFORE UPDATE ON messenger_rooms BEGIN SELECT RAISE(ABORT,'Messenger: Raum unveränderlich'); END;
CREATE TRIGGER messenger_members_no_update BEFORE UPDATE ON messenger_members BEGIN SELECT RAISE(ABORT,'Messenger: Teilnehmer unveränderlich'); END;
CREATE TRIGGER messenger_members_no_delete BEFORE DELETE ON messenger_members BEGIN SELECT RAISE(ABORT,'Messenger: Teilnehmer unveränderlich'); END;
CREATE TRIGGER messenger_messages_no_update BEFORE UPDATE ON messenger_messages BEGIN SELECT RAISE(ABORT,'Messenger: Nachricht unveränderlich'); END;
