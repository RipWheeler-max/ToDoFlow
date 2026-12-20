CREATE TABLE IF NOT EXISTS personal_workspaces (
  owner TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  last_op TEXT NOT NULL,
  payload TEXT NOT NULL,
  changed_ms INTEGER NOT NULL
);
