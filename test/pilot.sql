BEGIN;
DO $$
DECLARE person uuid := '00000000-0000-0000-0000-000000000001';
BEGIN
 IF best_path(person,ARRAY['Escada']) IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'Rota inicial inesperada'; END IF;
 INSERT INTO obstacles(owner_id,kind,geom) VALUES(person,'Escada',ST_SetSRID(ST_MakePoint(-38.5306,-13.00999),4326));
 IF best_path(person,ARRAY['Escada']) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Desvio não selecionado'; END IF;
 IF best_path(person,ARRAY[]::text[]) IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'Perfil sem preferência'; END IF;
END $$;
ROLLBACK;
