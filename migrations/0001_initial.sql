PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS lists (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, recurring INTEGER NOT NULL DEFAULT 0 CHECK(recurring IN (0,1)),
 owner_email TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS members (
 list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
 email TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','member')),
 PRIMARY KEY(list_id,email)
);
CREATE INDEX IF NOT EXISTS members_email ON members(email,list_id);
CREATE TABLE IF NOT EXISTS purchases (
 id TEXT PRIMARY KEY, list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
 started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 finished_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_purchase ON purchases(list_id) WHERE finished_at IS NULL;
CREATE INDEX IF NOT EXISTS purchases_list ON purchases(list_id,started_at DESC);
CREATE TABLE IF NOT EXISTS items (
 id TEXT PRIMARY KEY, purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
 name TEXT NOT NULL, quantity REAL NOT NULL CHECK(quantity>0), unit TEXT NOT NULL,
 checked INTEGER NOT NULL DEFAULT 0 CHECK(checked IN (0,1)),
 checked_by TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS items_purchase ON items(purchase_id,created_at);
