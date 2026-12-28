-- Android-only one-time login handoff. Cleared on redemption or by expiry cleanup.
ALTER TABLE device_approvals ADD COLUMN android_profile TEXT;
