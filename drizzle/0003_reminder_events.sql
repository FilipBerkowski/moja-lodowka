CREATE TABLE reminder_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  reminder_date TEXT NOT NULL,
  days_before INTEGER NOT NULL CHECK(days_before IN (0, 1, 3)),
  created_at TEXT NOT NULL,
  UNIQUE(product_id, reminder_date, days_before)
);
