-- Existing items retain their creation order until a participant reorders them.
CREATE TABLE IF NOT EXISTS item_positions (
 item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position>=0)
);
