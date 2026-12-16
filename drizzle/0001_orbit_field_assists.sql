CREATE TABLE IF NOT EXISTS orbit_field_assists (
 user_id TEXT NOT NULL REFERENCES orbit_profiles(user_id),
 day TEXT NOT NULL REFERENCES orbit_days(day),
 question_id TEXT NOT NULL,
 unlocked_at TEXT NOT NULL,
 PRIMARY KEY(user_id, day)
);
