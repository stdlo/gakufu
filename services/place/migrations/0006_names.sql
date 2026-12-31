-- What an admin calls an account, sealed by that admin. It is shown before
-- the name its invite code carried.
ALTER TABLE owners ADD COLUMN name BLOB;
