CREATE TABLE IF NOT EXISTS orbit_qa_profiles (
  user_id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_squads (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_members (
  user_id TEXT PRIMARY KEY REFERENCES orbit_qa_profiles(user_id),
  squad_code TEXT NOT NULL REFERENCES orbit_qa_squads(code),
  joined_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orbit_qa_members_squad ON orbit_qa_members(squad_code);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_days (
  day TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  verified_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_attempts (
  user_id TEXT NOT NULL REFERENCES orbit_qa_profiles(user_id),
  day TEXT NOT NULL REFERENCES orbit_qa_days(day),
  score INTEGER NOT NULL CHECK(score >= 0 AND score <= 300),
  correct INTEGER NOT NULL CHECK(correct >= 0 AND correct <= 3),
  result_json TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  PRIMARY KEY(user_id, day)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_field_assists (
 user_id TEXT NOT NULL REFERENCES orbit_qa_profiles(user_id),
 day TEXT NOT NULL REFERENCES orbit_qa_days(day),
 question_id TEXT NOT NULL,
 unlocked_at TEXT NOT NULL,
 PRIMARY KEY(user_id, day)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_lab_runs (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL,
 phase TEXT NOT NULL, payload TEXT, result_json TEXT, error TEXT,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orbit_qa_lab_user_day ON orbit_qa_lab_runs(user_id, day);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_onboarding (
 user_id TEXT PRIMARY KEY,
 experience TEXT,
 trading TEXT,
 confidence INTEGER,
 open_board INTEGER NOT NULL DEFAULT 0 CHECK(open_board IN (0,1)),
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_partner_usage (
 user_id TEXT NOT NULL,
 day TEXT NOT NULL,
 requests INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,day)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_qa_campaign_verdicts (
 user_id TEXT NOT NULL,
 campaign_id TEXT NOT NULL,
 case_id TEXT NOT NULL,
 case_index INTEGER NOT NULL,
 day TEXT NOT NULL,
 record_json TEXT NOT NULL,
 filed_at TEXT NOT NULL,
 PRIMARY KEY(user_id,campaign_id,case_id),
 UNIQUE(user_id,campaign_id,case_index)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orbit_qa_campaign_tickets ON orbit_qa_campaign_verdicts(user_id,campaign_id,day);
