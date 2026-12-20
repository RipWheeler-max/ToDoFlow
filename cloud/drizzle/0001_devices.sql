CREATE TABLE IF NOT EXISTS desktop_devices (
  digest TEXT PRIMARY KEY NOT NULL,
  device_id TEXT UNIQUE NOT NULL,
  owner TEXT NOT NULL,
  label TEXT NOT NULL,
  expires_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS desktop_by_owner ON desktop_devices(owner,expires_ms);
