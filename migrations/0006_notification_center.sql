-- Account-scoped notification history (not tied to push subscriptions).
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner TEXT NOT NULL,
 source_key TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('shared_items','review','test')),
 list_id TEXT REFERENCES lists(id) ON DELETE SET NULL,
 body TEXT NOT NULL,
 created_at TEXT NOT NULL,
 read_at TEXT,
 UNIQUE(owner,source_key)
);
CREATE INDEX IF NOT EXISTS notifications_owner_id ON notifications(owner,id DESC);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(owner,id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS notifications_list ON notifications(list_id);
-- The existing per-device push outbox remains independent of the inbox.
CREATE TABLE IF NOT EXISTS inbox_shared_batches (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
 purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
 actor TEXT NOT NULL,
 actor_name TEXT NOT NULL,
 recipient TEXT NOT NULL CHECK(recipient<>actor),
 created_at INTEGER NOT NULL,
 due_at INTEGER NOT NULL,
 UNIQUE(purchase_id,actor,recipient),
 FOREIGN KEY(list_id,actor) REFERENCES members(list_id,email) ON DELETE CASCADE,
 FOREIGN KEY(list_id,recipient) REFERENCES members(list_id,email) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS inbox_shared_due ON inbox_shared_batches(due_at,id);
CREATE INDEX IF NOT EXISTS inbox_shared_actor ON inbox_shared_batches(list_id,actor);
CREATE INDEX IF NOT EXISTS inbox_shared_recipient ON inbox_shared_batches(list_id,recipient);
CREATE TABLE IF NOT EXISTS inbox_shared_items (
 batch_id INTEGER NOT NULL REFERENCES inbox_shared_batches(id) ON DELETE CASCADE,
 item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
 PRIMARY KEY(batch_id,item_id)
);
CREATE INDEX IF NOT EXISTS inbox_shared_item ON inbox_shared_items(item_id);
