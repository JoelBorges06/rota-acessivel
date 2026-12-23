CREATE TABLE IF NOT EXISTS mobility_profiles (
  owner_id uuid PRIMARY KEY,
  profile text NOT NULL,
  avoid text[] NOT NULL
);

ALTER TABLE mobility_profiles ADD COLUMN IF NOT EXISTS max_grade double precision
  CHECK (max_grade BETWEEN 0 AND 100);
