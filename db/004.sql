ALTER TABLE sessions ADD COLUMN conversation jsonb NOT NULL DEFAULT '{}';
