ALTER TABLE carts ADD COLUMN limits jsonb NOT NULL DEFAULT '{}';
ALTER TABLE confirmations ADD COLUMN first_approval_at timestamptz;
