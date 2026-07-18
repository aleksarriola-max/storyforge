CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  title       TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS provenance_events (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT UNIQUE NOT NULL,
  project_id  TEXT NOT NULL,
  timestamp   TEXT NOT NULL,
  actor_type  TEXT NOT NULL CHECK(actor_type IN ('human', 'ai', 'system')),
  actor_id    TEXT,
  action      TEXT NOT NULL,
  component   TEXT,
  metadata    TEXT,
  prev_hash   TEXT,
  entry_hash  TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
