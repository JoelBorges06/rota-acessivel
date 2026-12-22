CREATE TABLE IF NOT EXISTS mobility_profiles (
  owner_id uuid PRIMARY KEY,
  profile text NOT NULL,
  avoid text[] NOT NULL
);
