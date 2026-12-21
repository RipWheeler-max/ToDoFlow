CREATE TABLE identity_links (
  subject TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE, created_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE device_approvals (
  challenge TEXT PRIMARY KEY, owner TEXT NOT NULL, expires_ms INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK(used IN (0,1))
);
--> statement-breakpoint
CREATE INDEX approval_expiry ON device_approvals(expires_ms);
--> statement-breakpoint
CREATE TABLE activity_days (
  day TEXT NOT NULL, installation TEXT NOT NULL, platform TEXT NOT NULL,
  version TEXT NOT NULL, previous TEXT, seen_ms INTEGER NOT NULL,
  PRIMARY KEY(day,installation)
);
--> statement-breakpoint
CREATE INDEX history_installation ON activity_days(installation,day);
--> statement-breakpoint
CREATE TABLE account_days (
  day TEXT NOT NULL, subject TEXT NOT NULL, PRIMARY KEY(day,subject)
);
--> statement-breakpoint
CREATE TABLE daily_counts (
  day TEXT NOT NULL, metric TEXT NOT NULL, platform TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(day,metric,platform,version)
);
