CREATE TABLE IF NOT EXISTS orbit_lab_runs (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL,
 phase TEXT NOT NULL, payload TEXT, result_json TEXT, error TEXT,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orbit_lab_user_day ON orbit_lab_runs(user_id, day);
