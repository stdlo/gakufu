-- Whoever has signed a write: a public key and nothing else.
CREATE TABLE owners (
  key TEXT PRIMARY KEY,               -- Ed25519 public key
  first_seen INTEGER NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0,
  may_publish INTEGER NOT NULL DEFAULT 0);

-- A person's own scores. body is ciphertext: the sealed score, or for a
-- deleted one the sealed word that it was deleted.
CREATE TABLE library (
  owner TEXT NOT NULL, id TEXT NOT NULL,
  rev INTEGER NOT NULL,               -- 1, 2, 3 for this score
  seq INTEGER NOT NULL,               -- change number across the owner's library
  deleted INTEGER NOT NULL DEFAULT 0,
  body BLOB, written INTEGER NOT NULL,
  PRIMARY KEY (owner, id));
CREATE INDEX library_changes ON library (owner, seq);

-- What each score held before its last ten writes.
CREATE TABLE library_versions (
  owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL,
  body BLOB, written INTEGER NOT NULL,
  PRIMARY KEY (owner, id, rev));

-- The secret, wrapped by one passkey. id is a hash of the passkey's id.
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL,
  wrapped BLOB NOT NULL, written INTEGER NOT NULL);
CREATE INDEX passkeys_owner ON passkeys (owner);
