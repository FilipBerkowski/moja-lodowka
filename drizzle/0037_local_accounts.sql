CREATE TABLE local_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE local_sessions (
  digest TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES local_accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX local_sessions_expiry ON local_sessions(expires);
CREATE TABLE local_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  until_ms INTEGER NOT NULL
);
