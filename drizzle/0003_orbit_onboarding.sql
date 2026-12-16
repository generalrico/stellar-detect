CREATE TABLE IF NOT EXISTS orbit_onboarding (
 user_id TEXT PRIMARY KEY,
 experience TEXT,
 trading TEXT,
 confidence INTEGER,
 open_board INTEGER NOT NULL DEFAULT 0 CHECK(open_board IN (0,1)),
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_partner_usage (
 user_id TEXT NOT NULL,
 day TEXT NOT NULL,
 requests INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,day)
);
