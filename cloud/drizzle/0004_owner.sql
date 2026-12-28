CREATE TABLE report_owner (
  slot INTEGER PRIMARY KEY CHECK (slot=1),
  uid_hash TEXT NOT NULL,
  bound_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE report_links (
  nonce_hash TEXT PRIMARY KEY NOT NULL,
  expires_ms INTEGER NOT NULL
);
