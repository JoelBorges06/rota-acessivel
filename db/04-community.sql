ALTER TABLE obstacles ADD COLUMN IF NOT EXISTS shared boolean NOT NULL DEFAULT false;
ALTER TABLE obstacles ADD COLUMN IF NOT EXISTS photo text;
CREATE TABLE IF NOT EXISTS obstacle_checks (
 obstacle_id bigint NOT NULL REFERENCES obstacles(id) ON DELETE CASCADE,
 voter uuid NOT NULL,
 present boolean NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(obstacle_id,voter)
);
CREATE INDEX IF NOT EXISTS obstacles_shared ON obstacles(id) WHERE shared;
