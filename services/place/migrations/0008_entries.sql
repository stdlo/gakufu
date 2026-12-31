-- How many of a person's entries are not deleted, which the store counts
-- itself as it counts bytes, so that no request goes through a library to know.
ALTER TABLE owners ADD COLUMN entries INTEGER NOT NULL DEFAULT 0;
UPDATE owners SET entries = (
  SELECT COUNT(*) FROM library WHERE owner = owners.key AND deleted = 0);

DROP TRIGGER library_added;
CREATE TRIGGER library_added AFTER INSERT ON library
BEGIN
  UPDATE owners SET entries = entries + 1 - NEW.deleted,
    score_bytes = score_bytes
      + COALESCE(LENGTH(NEW.body), 0) + COALESCE(LENGTH(NEW.files), 0)
  WHERE key = NEW.owner;
END;
DROP TRIGGER library_changed;
CREATE TRIGGER library_changed AFTER UPDATE OF body, files, deleted ON library
BEGIN
  UPDATE owners SET entries = entries + OLD.deleted - NEW.deleted,
    score_bytes = score_bytes
      + COALESCE(LENGTH(NEW.body), 0) + COALESCE(LENGTH(NEW.files), 0)
      - COALESCE(LENGTH(OLD.body), 0) - COALESCE(LENGTH(OLD.files), 0)
  WHERE key = NEW.owner;
END;
DROP TRIGGER library_removed;
CREATE TRIGGER library_removed AFTER DELETE ON library
BEGIN
  UPDATE owners SET entries = entries - 1 + OLD.deleted,
    score_bytes = score_bytes
      - COALESCE(LENGTH(OLD.body), 0) - COALESCE(LENGTH(OLD.files), 0)
  WHERE key = OLD.owner;
END;

-- A row of an earlier version is taken for the next one once there are ten.
CREATE TRIGGER version_changed AFTER UPDATE OF body ON library_versions
BEGIN
  UPDATE owners SET score_bytes = score_bytes
    + COALESCE(LENGTH(NEW.body), 0) - COALESCE(LENGTH(OLD.body), 0)
  WHERE key = NEW.owner;
END;

-- A deletion was kept as if it were a version of the score it was of, and two
-- devices could not join their changes from it. The sealed word that a score
-- was deleted is 30 bytes, and no sealed score is as short as twice that.
DELETE FROM library_versions WHERE LENGTH(body) < 60;
