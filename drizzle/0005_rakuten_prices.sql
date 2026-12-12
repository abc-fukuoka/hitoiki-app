CREATE TABLE IF NOT EXISTS rakuten_prices (
 item_code TEXT PRIMARY KEY,
 price INTEGER,
 checked_at INTEGER NOT NULL DEFAULT 0,
 next_attempt INTEGER NOT NULL
);
