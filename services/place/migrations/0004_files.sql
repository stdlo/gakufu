-- What each person uses, which the store counts itself as rows come and go,
-- so that it is known without adding it up and nothing that writes a row can
-- leave it wrong. score_bytes has what each score held before its last
-- writes as well, and the lists of files that each names.
ALTER TABLE owners ADD COLUMN score_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE owners ADD COLUMN file_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE owners ADD COLUMN file_bytes INTEGER NOT NULL DEFAULT 0;
-- The bytes a person may use, where an admin has set another limit than the
-- place's own.
ALTER TABLE owners ADD COLUMN room INTEGER;

UPDATE owners SET
  score_bytes = (SELECT COALESCE(SUM(LENGTH(body)), 0) FROM library
                 WHERE owner = owners.key) +
                (SELECT COALESCE(SUM(LENGTH(body)), 0) FROM library_versions
                 WHERE owner = owners.key);

-- The files a score names, as a JSON list of their ids: what is sealed
-- can't be read here, so whoever writes the score says it beside it.
ALTER TABLE library ADD COLUMN files TEXT;
CREATE INDEX library_naming ON library (owner) WHERE files IS NOT NULL;

-- The same of what a score held before its last ten writes. It stands beside
-- library_versions and not in it, so that a Worker from before this goes on
-- until the new one is uploaded.
CREATE TABLE library_version_files (
  owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL,
  files TEXT NOT NULL,
  PRIMARY KEY (owner, id, rev)) WITHOUT ROWID;

CREATE TRIGGER library_added AFTER INSERT ON library
BEGIN
  UPDATE owners SET score_bytes = score_bytes
    + COALESCE(LENGTH(NEW.body), 0) + COALESCE(LENGTH(NEW.files), 0)
  WHERE key = NEW.owner;
END;
CREATE TRIGGER library_changed AFTER UPDATE OF body, files ON library
BEGIN
  UPDATE owners SET score_bytes = score_bytes
    + COALESCE(LENGTH(NEW.body), 0) + COALESCE(LENGTH(NEW.files), 0)
    - COALESCE(LENGTH(OLD.body), 0) - COALESCE(LENGTH(OLD.files), 0)
  WHERE key = NEW.owner;
END;
CREATE TRIGGER library_removed AFTER DELETE ON library
BEGIN
  UPDATE owners SET score_bytes = score_bytes
    - COALESCE(LENGTH(OLD.body), 0) - COALESCE(LENGTH(OLD.files), 0)
  WHERE key = OLD.owner;
END;
CREATE TRIGGER version_added AFTER INSERT ON library_versions
BEGIN
  UPDATE owners SET score_bytes = score_bytes + COALESCE(LENGTH(NEW.body), 0)
  WHERE key = NEW.owner;
END;
CREATE TRIGGER version_removed AFTER DELETE ON library_versions
BEGIN
  UPDATE owners SET score_bytes = score_bytes - COALESCE(LENGTH(OLD.body), 0)
  WHERE key = OLD.owner;
END;
CREATE TRIGGER version_files_added AFTER INSERT ON library_version_files
BEGIN
  UPDATE owners SET score_bytes = score_bytes + LENGTH(NEW.files)
  WHERE key = NEW.owner;
END;
CREATE TRIGGER version_files_removed AFTER DELETE ON library_version_files
BEGIN
  UPDATE owners SET score_bytes = score_bytes - LENGTH(OLD.files)
  WHERE key = OLD.owner;
END;

-- A person's files. Their bytes are not here but in the bucket or the
-- folder, each part under `<stem>-<part>`. A stem is made anew each time a
-- file is begun, so that taking an old one away never touches a new one.
CREATE TABLE files (
  stem TEXT PRIMARY KEY,
  owner TEXT NOT NULL, id TEXT NOT NULL,
  parts INTEGER NOT NULL,
  is_whole INTEGER NOT NULL DEFAULT 0,   -- every part is there
  is_dropped INTEGER NOT NULL DEFAULT 0, -- gone, but for its bytes
  due INTEGER);                          -- when to look whether it is named
CREATE UNIQUE INDEX files_there ON files (owner, id) WHERE is_dropped = 0;
CREATE INDEX files_due ON files (due) WHERE due IS NOT NULL;

-- The parts of the files. A part has its row before its bytes are stored and
-- until they are gone, so nothing is stored that is not counted.
CREATE TABLE file_parts (
  stem TEXT NOT NULL, part INTEGER NOT NULL,
  owner TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  is_held INTEGER NOT NULL DEFAULT 0,    -- its bytes are stored
  begun INTEGER NOT NULL,                -- when they last began to come
  PRIMARY KEY (stem, part)) WITHOUT ROWID;

CREATE TRIGGER file_added AFTER INSERT ON files
BEGIN
  UPDATE owners SET file_count = file_count + 1 WHERE key = NEW.owner;
END;
CREATE TRIGGER file_removed AFTER DELETE ON files
BEGIN
  UPDATE owners SET file_count = file_count - 1 WHERE key = OLD.owner;
END;
CREATE TRIGGER part_added AFTER INSERT ON file_parts
BEGIN
  UPDATE owners SET file_bytes = file_bytes + NEW.bytes WHERE key = NEW.owner;
END;
CREATE TRIGGER part_removed AFTER DELETE ON file_parts
BEGIN
  UPDATE owners SET file_bytes = file_bytes - OLD.bytes WHERE key = OLD.owner;
END;

-- How many parts each person sent in a day, since a bucket is billed for
-- each past a number a month. The rows of a day that is over go when the next
-- part is sent.
CREATE TABLE file_puts (
  day INTEGER NOT NULL, owner TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, owner)) WITHOUT ROWID;
