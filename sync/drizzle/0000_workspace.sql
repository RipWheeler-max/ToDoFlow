CREATE TABLE IF NOT EXISTS workspace (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL CHECK(revision > 0),
  last_op TEXT NOT NULL, payload TEXT NOT NULL, changed_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recovery (id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
DROP TRIGGER IF EXISTS keep_last;
    CREATE TRIGGER keep_last AFTER UPDATE OF payload ON workspace
WHEN OLD.payload != NEW.payload BEGIN
  INSERT INTO recovery(id,payload) VALUES (1,OLD.payload) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload;
END;
