CREATE TABLE accounts (
  user_id uuid PRIMARY KEY REFERENCES profiles ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  salt text NOT NULL,
  password_hash text NOT NULL
);
CREATE TABLE sessions (
  digest text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES profiles ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_by_user ON sessions(user_id);
