CREATE TABLE IF NOT EXISTS orbit_foundry_jobs (
 day TEXT PRIMARY KEY,
 run_id TEXT NOT NULL,
 phase TEXT NOT NULL,
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 2),
 updated_at TEXT NOT NULL,
 error TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_director_identity (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 user_id TEXT NOT NULL,
 activated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_operator_activation_attempts (
 day TEXT PRIMARY KEY,
 attempts INTEGER NOT NULL CHECK(attempts >= 0)
);
