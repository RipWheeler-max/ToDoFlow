CREATE TABLE email_accounts (
  address_hash TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  created_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE login_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  ends_ms INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX limits_end ON login_limits(ends_ms);
