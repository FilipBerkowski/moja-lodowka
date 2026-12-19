CREATE TABLE email_checks(
  destination TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('register','reset')),
  proof TEXT NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY(destination,purpose)
);
CREATE INDEX email_checks_expiry ON email_checks(expires);
