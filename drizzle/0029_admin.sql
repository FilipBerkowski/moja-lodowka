CREATE TABLE account_activity(uid TEXT PRIMARY KEY, label TEXT NOT NULL DEFAULT '', allow_tests INTEGER NOT NULL DEFAULT 0, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, last_test TEXT);
