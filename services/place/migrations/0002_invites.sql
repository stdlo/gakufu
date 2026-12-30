-- The 24 words alone bring a person's secret back.
DROP TABLE passkeys;

-- The codes that each let one new person in, once. Whoever is in `owners`
-- already needs none.
CREATE TABLE invites (
  hash TEXT PRIMARY KEY,              -- SHA-256 of the code, in hex
  made INTEGER NOT NULL,
  used_by TEXT);                      -- the key it let in, once it has

-- How many codes were tried in the last minute that any was, in one row,
-- so that trying many is slow.
CREATE TABLE tries (minute INTEGER NOT NULL, count INTEGER NOT NULL);
INSERT INTO tries (minute, count) VALUES (0, 0);
