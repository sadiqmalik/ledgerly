-- Paid / pending tracking is optional per project. Every project that exists when this runs keeps it on (DEFAULT 1),
-- so no old paid/pending data is hidden; new projects start with it off (the API and form send 0 unless asked).
ALTER TABLE projects ADD COLUMN track_paid INTEGER NOT NULL DEFAULT 1;
