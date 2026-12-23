-- Durable, opt-in, per-device outbox for shared list additions.
CREATE TABLE IF NOT EXISTS shared_push_batches (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 endpoint TEXT NOT NULL REFERENCES push_subscriptions(endpoint) ON DELETE CASCADE,
 list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
 purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
 actor TEXT NOT NULL,
 recipient TEXT NOT NULL CHECK(recipient<>actor),
 created_at INTEGER NOT NULL,
 due_at INTEGER NOT NULL,
 claimed_at INTEGER,
 FOREIGN KEY(list_id,actor) REFERENCES members(list_id,email) ON DELETE CASCADE,
 FOREIGN KEY(list_id,recipient) REFERENCES members(list_id,email) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS shared_push_open ON shared_push_batches(endpoint,recipient,actor,purchase_id) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS shared_push_due ON shared_push_batches(due_at,id) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS shared_push_endpoint ON shared_push_batches(endpoint);
CREATE INDEX IF NOT EXISTS shared_push_list_actor ON shared_push_batches(list_id,actor);
CREATE INDEX IF NOT EXISTS shared_push_list_recipient ON shared_push_batches(list_id,recipient);
CREATE INDEX IF NOT EXISTS shared_push_purchase ON shared_push_batches(purchase_id);
CREATE INDEX IF NOT EXISTS shared_push_created ON shared_push_batches(created_at);
CREATE TABLE IF NOT EXISTS shared_push_items (
 batch_id INTEGER NOT NULL REFERENCES shared_push_batches(id) ON DELETE CASCADE,
 item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
 PRIMARY KEY(batch_id,item_id)
);
CREATE INDEX IF NOT EXISTS shared_push_items_item ON shared_push_items(item_id);
