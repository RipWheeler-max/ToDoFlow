-- The address, code, device secret and Firebase credentials never enter this table.
CREATE TABLE IF NOT EXISTS login_mail_codes (
 address TEXT PRIMARY KEY,
 request_id TEXT NOT NULL,
 proof TEXT NOT NULL,
 expires_ms INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS login_mail_expires ON login_mail_codes(expires_ms);
