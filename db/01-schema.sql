CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgrouting;
CREATE TABLE IF NOT EXISTS edges(id bigint primary key,source bigint NOT NULL,target bigint NOT NULL,geom geometry(LineString,4326) NOT NULL);
CREATE TABLE IF NOT EXISTS obstacles(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,owner_id uuid NOT NULL,kind text NOT NULL,geom geometry(Point,4326) NOT NULL,created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS obstacles_geom ON obstacles USING gist ((geom::geography));
CREATE INDEX IF NOT EXISTS obstacles_owner ON obstacles(owner_id);
-- Cada aresta representa um dos dois percursos completos da demonstração.
CREATE OR REPLACE FUNCTION best_path(person uuid, avoid text[]) RETURNS bigint LANGUAGE sql STABLE AS $$
 SELECT edge FROM pgr_dijkstra(
 format('SELECT e.id,e.source,e.target,ST_Length(e.geom::geography) + 1000000.0 * (SELECT count(*) FROM obstacles o WHERE o.owner_id=%L::uuid AND o.kind=ANY(%L::text[]) AND ST_DWithin(o.geom::geography,e.geom::geography,25)) AS cost FROM edges e',person,avoid),
 1::bigint,2::bigint,false) WHERE edge<>-1 LIMIT 1
$$;
