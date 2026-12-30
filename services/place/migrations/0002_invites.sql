-- The 24 words alone bring a person's secret back.
DROP TABLE passkeys;

-- The codes that each let one new person in, once. Whoever is in `owners`
-- already needs none.
CREATE TABLE invites (
  hash TEXT PRIMARY KEY,              -- SHA-256 of the code, in hex
  made INTEGER NOT NULL,
  used_by TEXT);                      -- the key it let in, once it has

-- How many codes each sender tried in a minute, so that trying many is
-- slow. The rows of a minute that is over go when the next code is tried.
CREATE TABLE tries (
  minute INTEGER NOT NULL,
  sender TEXT NOT NULL,               -- SHA-256 of their network, in hex
  count INTEGER NOT NULL,
  PRIMARY KEY (minute, sender)) WITHOUT ROWID;
