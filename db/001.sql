CREATE TABLE restaurants (
  id text PRIMARY KEY CHECK (id ~ '^R[0-9]{3}$'),
  name text NOT NULL, city text NOT NULL, cuisine text NOT NULL,
  description text NOT NULL,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  rating numeric NOT NULL CHECK (rating BETWEEN 0 AND 5),
  open_hours text NOT NULL, is_open boolean NOT NULL,
  price_band smallint NOT NULL CHECK (price_band BETWEEN 1 AND 4)
);
CREATE INDEX open_by_city ON restaurants(city,cuisine) WHERE is_open;

CREATE TABLE dishes (
  id text PRIMARY KEY CHECK (id ~ '^D[0-9]{4}$'),
  restaurant_id text NOT NULL REFERENCES restaurants,
  name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')),
  jain_friendly boolean NOT NULL,
  spice_level smallint NOT NULL CHECK (spice_level BETWEEN 1 AND 5),
  allergens text[] NOT NULL,
  price integer NOT NULL CHECK (price > 0),
  prep_minutes integer NOT NULL CHECK (prep_minutes > 0),
  rating numeric NOT NULL CHECK (rating BETWEEN 0 AND 5)
);
CREATE INDEX menu ON dishes(restaurant_id,price);

CREATE TABLE eval_intents (
  id integer PRIMARY KEY, profile jsonb NOT NULL,
  text text NOT NULL, expect jsonb NOT NULL
);

CREATE TABLE profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject text UNIQUE,
  city text NOT NULL, address text, lat double precision, lng double precision,
  diet text NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
  allergens text[] NOT NULL DEFAULT '{}',
  budget integer NOT NULL CHECK (budget >= 0)
);
-- One active cart per profile. Increment version on each edit.
CREATE TABLE carts (
  user_id uuid PRIMARY KEY REFERENCES profiles,
  version bigint NOT NULL DEFAULT 0
);
CREATE TABLE cart_items (
  user_id uuid REFERENCES carts, dish_id text REFERENCES dishes,
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY(user_id,dish_id)
);
CREATE TABLE confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles,
  cart_version bigint NOT NULL, snapshot jsonb NOT NULL,
  expires_at timestamptz NOT NULL, consumed_at timestamptz,
  UNIQUE(id,user_id)
);
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles,
  confirmation_id uuid NOT NULL UNIQUE,
  FOREIGN KEY(confirmation_id,user_id) REFERENCES confirmations(id,user_id),
  total integer NOT NULL CHECK (total >= 0),
  status text NOT NULL CHECK (status IN
    ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_history ON orders(user_id,created_at DESC);
CREATE TABLE order_items (
  order_id uuid REFERENCES orders, dish_id text REFERENCES dishes,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price integer NOT NULL CHECK (unit_price > 0),
  PRIMARY KEY(order_id,dish_id)
);
