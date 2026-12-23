-- Optional metadata, separate from the original rows for safe, idempotent upgrades.
CREATE TABLE IF NOT EXISTS list_recurrences (
 list_id TEXT PRIMARY KEY REFERENCES lists(id) ON DELETE CASCADE,
 interval TEXT NOT NULL CHECK(interval IN ('week','two_weeks','three_weeks','month'))
);
CREATE TABLE IF NOT EXISTS purchase_totals (
 purchase_id TEXT PRIMARY KEY REFERENCES purchases(id) ON DELETE CASCADE,
 total_cents INTEGER NOT NULL CHECK(typeof(total_cents)='integer' AND total_cents>=0 AND total_cents<=999999999)
);
