CREATE TABLE favorites (
 user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 dish_id text NOT NULL REFERENCES dishes(id),
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,dish_id)
);
CREATE INDEX orders_recent_active ON orders(created_at) WHERE status <> 'CANCELLED';
