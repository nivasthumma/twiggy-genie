CREATE TABLE group_shares (
  host uuid NOT NULL, dish text NOT NULL,
  member uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  portions integer NOT NULL CHECK (portions > 0),
  joined_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(host,member,dish),
  FOREIGN KEY(host,dish) REFERENCES cart_items(user_id,dish_id) ON DELETE CASCADE
);
CREATE INDEX group_host_dish ON group_shares(host,dish);
CREATE FUNCTION clear_group_shares() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM group_shares WHERE host=NEW.user_id;
  RETURN NEW;
END $$;
CREATE TRIGGER rotate_group AFTER UPDATE OF invite_hash ON carts
FOR EACH ROW WHEN (OLD.invite_hash IS DISTINCT FROM NEW.invite_hash)
EXECUTE FUNCTION clear_group_shares();
