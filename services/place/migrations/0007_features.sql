-- Whom each feature the app is trying is on for, where an admin has said:
-- nobody, the admin who set it, or everyone who syncs with the store. The
-- store knows a feature by the app's name for it and nothing more.
CREATE TABLE features (
  name TEXT PRIMARY KEY,
  tried_by TEXT NOT NULL CHECK (tried_by IN ('nobody', 'me', 'everyone')),
  set_by TEXT NOT NULL                -- the key of that admin
) WITHOUT ROWID;
