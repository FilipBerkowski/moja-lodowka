CREATE TABLE push_deliveries (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  reminder_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(subscription_id, reminder_date)
);
