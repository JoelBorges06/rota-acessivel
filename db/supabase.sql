-- Dedicated production schema. Run as the project owner, never from the browser.
begin;
create schema if not exists rota_private;
revoke all on schema rota_private from public, anon, authenticated;
create table if not exists rota_private.admins (
 email text primary key check (email=lower(trim(email)))
);
create table if not exists rota_private.profiles (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 profile text not null, avoid text[] not null, max_grade numeric check(max_grade between 0 and 100)
);
create table if not exists rota_private.reports (
 id bigint generated always as identity primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(length(trim(kind)) between 1 and 80),
 lat double precision not null check(lat between -90 and 90),
 lon double precision not null check(lon between -180 and 180),
 shared boolean not null default false,
 photo text check(length(photo)<=80000 and photo ~ '^data:image/jpeg;base64,/9j/[a-zA-Z0-9+/]+=*$'),
 created_at timestamptz not null default now()
);
create index if not exists reports_owner on rota_private.reports(owner_id);
create table if not exists rota_private.votes (
 report_id bigint references rota_private.reports(id) on delete cascade,
 voter uuid references auth.users(id) on delete cascade,
 present boolean not null, checked_at timestamptz not null default now(),
 primary key(report_id,voter)
);
alter table rota_private.admins enable row level security;
alter table rota_private.profiles enable row level security;
alter table rota_private.reports enable row level security;
alter table rota_private.votes enable row level security;
revoke all on all tables in schema rota_private from public,anon,authenticated;

create or replace function public.rota_community(resource text, verb text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid();
 email_address text;
 rid bigint;
 result jsonb;
 prefs text[];
begin
 select lower(u.email) into email_address from auth.users u
 where u.id=uid and u.email_confirmed_at is not null and u.deleted_at is null;
 if email_address is null then raise insufficient_privilege; end if;
 if resource='dashboard' and verb='GET' then
   if not exists(select 1 from rota_private.admins a where a.email=email_address) then return null; end if;
   return jsonb_build_object(
     'users',(select count(*) from auth.users where deleted_at is null and email_confirmed_at is not null),
     'reports',(select count(*) from rota_private.reports),
     'shared',(select count(*) from rota_private.reports where shared),
     'areas',coalesce((select jsonb_agg(t) from (
       select round(lat::numeric,1) lat,round(lon::numeric,1) lon,count(*) reports
       from rota_private.reports where shared group by 1,2 order by 3 desc limit 10
     ) t),'[]'::jsonb));
 elsif resource='mobility' then
   if verb='PUT' then
     if (payload->>'profile') is null or (payload->>'profile') not in ('Sem preferência','Cadeira de rodas','Bengala ou andador','Mobilidade reduzida','Deficiência visual','Carrinho de bebê')
       or jsonb_typeof(payload->'avoid') is distinct from 'array'
       or jsonb_array_length(payload->'avoid')>10
       or coalesce(jsonb_typeof(payload->'maxGrade'),'null') not in ('null','number') then raise invalid_parameter_value; end if;
     prefs:=array(select distinct jsonb_array_elements_text(payload->'avoid'));
     if not prefs <@ array['Escada','Rampa danificada','Travessia sem rampa','Subida íngreme','Calçada estreita','Buraco','Piso irregular','Falta de piso tátil','Travessia sem sinal sonoro','Ladeira'] then raise invalid_parameter_value; end if;
     if 'Ladeira'=any(prefs) and not 'Subida íngreme'=any(prefs) then prefs:=array_append(prefs,'Subida íngreme'); end if;
     insert into rota_private.profiles values(uid,payload->>'profile',prefs,(payload->>'maxGrade')::numeric)
     on conflict(owner_id) do update set profile=excluded.profile,avoid=excluded.avoid,max_grade=excluded.max_grade;
   elsif verb is distinct from 'GET' then raise invalid_parameter_value; end if;
   select jsonb_build_object('profile',profile,'avoid',avoid,'maxGrade',max_grade) into result from rota_private.profiles where owner_id=uid;
   return coalesce(result,'{"profile":null,"avoid":[]}'::jsonb);
 elsif resource='obstacles' and verb='GET' then
   select jsonb_agg(t order by t.id::bigint desc) into result from (
     select r.id::text id,r.kind as type,array[r.lat,r.lon] p,r.shared,r.owner_id=uid mine,r.photo is not null "hasPhoto",
       count(*) filter(where v.present) confirmations,count(*) filter(where not v.present) disputes,
       bool_or(v.present) filter(where v.voter=uid) vote
     from rota_private.reports r left join rota_private.votes v on v.report_id=r.id and v.checked_at>now()-interval '30 days'
     where r.owner_id=uid or r.shared group by r.id
   ) t;
   return coalesce(result,'[]'::jsonb);
 elsif resource='obstacles' and verb='POST' then
   if jsonb_typeof(payload->'p') is distinct from 'array' or jsonb_array_length(payload->'p')<>2
     or jsonb_typeof(payload#>'{p,0}') is distinct from 'number' or jsonb_typeof(payload#>'{p,1}') is distinct from 'number'
     or (payload->>'type') not in ('Escada','Rampa danificada','Travessia sem rampa','Subida íngreme','Calçada estreita','Buraco','Piso irregular','Falta de piso tátil','Travessia sem sinal sonoro','Ladeira','Obra na via','Calçada bloqueada')
     then raise invalid_parameter_value; end if;
   insert into rota_private.reports(owner_id,kind,lat,lon,shared,photo)
   values(uid,payload->>'type',(payload#>>'{p,0}')::float8,(payload#>>'{p,1}')::float8,
     coalesce(payload->'shared'='true'::jsonb,false),payload->>'photo') returning id into rid;
   return jsonb_build_object('id',rid::text);
 elsif resource ~ '^obstacles/[0-9]{1,18}(/(check|photo))?$' then
   rid:=split_part(resource,'/',2)::bigint;
   if resource='obstacles/'||rid||'/photo' and verb='GET' then
     return jsonb_build_object('photo',(select photo from rota_private.reports where id=rid and (owner_id=uid or shared)));
   elsif resource='obstacles/'||rid||'/check' and verb='PUT' and jsonb_typeof(payload->'present')='boolean' then
     insert into rota_private.votes(report_id,voter,present)
     select id,uid,(payload->>'present')::boolean from rota_private.reports where id=rid and shared and owner_id<>uid
     on conflict(report_id,voter) do update set present=excluded.present,checked_at=now();
     if not found then raise insufficient_privilege; end if;
     return '{"ok":true}'::jsonb;
   elsif resource='obstacles/'||rid and verb='DELETE' then
     delete from rota_private.reports where id=rid and owner_id=uid;
     return jsonb_build_object('removed',found);
   end if;
 end if;
 raise invalid_parameter_value;
end;
$$;
revoke all on function public.rota_community(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.rota_community(text,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
