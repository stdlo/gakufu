-- A person's secret, left for a new device of theirs to take, once, within a
-- few minutes. sealed is ciphertext, under a key the store never has.
CREATE TABLE handovers (
  owner TEXT PRIMARY KEY,             -- the key that left it
  name TEXT NOT NULL UNIQUE,          -- what the new device asks for
  sealed BLOB,                        -- NULL once a device has taken it
  until INTEGER NOT NULL);            -- when its time is up
