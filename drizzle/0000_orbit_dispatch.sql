CREATE TABLE IF NOT EXISTS orbit_profiles (
  user_id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_squads (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_members (
  user_id TEXT PRIMARY KEY REFERENCES orbit_profiles(user_id),
  squad_code TEXT NOT NULL REFERENCES orbit_squads(code),
  joined_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orbit_members_squad ON orbit_members(squad_code);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_days (
  day TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  verified_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_attempts (
  user_id TEXT NOT NULL REFERENCES orbit_profiles(user_id),
  day TEXT NOT NULL REFERENCES orbit_days(day),
  score INTEGER NOT NULL CHECK(score >= 0 AND score <= 300),
  correct INTEGER NOT NULL CHECK(correct >= 0 AND correct <= 3),
  result_json TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  PRIMARY KEY(user_id, day)
);
