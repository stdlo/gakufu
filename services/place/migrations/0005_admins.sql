-- Who may see and change who is let in. Only a command run where the place
-- is set up writes it: no request does.
ALTER TABLE owners ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;

-- When a key last signed a request, to the hour.
ALTER TABLE owners ADD COLUMN seen INTEGER;

-- Whom a code is for, sealed by the admin who made it. It stands for the
-- account that the code let in.
ALTER TABLE invites ADD COLUMN name BLOB;

-- The signatures of the changes an admin asked for, for as long as each is
-- good, so that one that was overheard and sent again is not done again.
CREATE TABLE changes_asked (
  signature TEXT PRIMARY KEY,
  until INTEGER NOT NULL) WITHOUT ROWID;
