CREATE TABLE IF NOT EXISTS orbit_campaign_verdicts (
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
CREATE INDEX IF NOT EXISTS orbit_campaign_tickets ON orbit_campaign_verdicts(user_id,campaign_id,day);
