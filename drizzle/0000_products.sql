CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  expiry_date TEXT NOT NULL CHECK(expiry_date GLOB '????-??-??'),
  quantity TEXT CHECK(quantity IS NULL OR length(quantity) <= 60),
  expiry_type TEXT NOT NULL CHECK(expiry_type IN ('use_by', 'best_before')),
  consumed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
