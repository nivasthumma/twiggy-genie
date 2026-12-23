ALTER TABLE carts ADD COLUMN invite_hash text UNIQUE,
 ADD COLUMN invite_until timestamptz;
