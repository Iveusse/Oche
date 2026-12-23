-- Score à la caméra (bêta) : images des erreurs, pour régler la lecture.
-- Tables privées (RLS sans policy) : on écrit seulement par ces fonctions, personne ne peut relire depuis l'appli.
-- Un téléphone caméra n'a pas le code d'équipe : il présente le secret de liaison (room), déclaré par le téléphone en main.

create table if not exists public.cam_rooms (
  room text primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.cam_frames (
  id text primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  img bytea not null,
  size int not null,
  created_at timestamptz not null default now()
);
create table if not exists public.cam_reports (
  id text primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  kind text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cam_rooms_team on public.cam_rooms(team_id);
create index if not exists cam_frames_team on public.cam_frames(team_id);
create index if not exists cam_reports_team on public.cam_reports(team_id);
alter table public.cam_rooms enable row level security;
alter table public.cam_frames enable row level security;
alter table public.cam_reports enable row level security;
revoke all on public.cam_rooms, public.cam_frames, public.cam_reports from anon, authenticated;

-- Le téléphone en main autorise sa liaison. Ménage au passage : rien n'est gardé plus de 30 jours.
create or replace function public.oche_cam_open(p_code text, p_room text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := oche_team_of(p_code);
begin
  if t is null then raise exception 'bad_code'; end if;
  if p_room !~ '^[a-z0-9]{20}$' then raise exception 'bad_room'; end if;
  delete from cam_frames where created_at < now() - interval '30 days';
  delete from cam_reports where created_at < now() - interval '30 days';
  delete from cam_rooms where created_at < now() - interval '30 days';
  insert into cam_rooms (room, team_id) values (p_room, t) on conflict (room) do update set created_at = now() where cam_rooms.team_id = t;
end;
$$;

-- Le joueur coupe l'envoi : la liaison n'a plus le droit d'écrire
create or replace function public.oche_cam_close(p_code text, p_room text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := oche_team_of(p_code);
begin
  if t is null then raise exception 'bad_code'; end if;
  delete from cam_rooms where room = p_room and team_id = t;
end;
$$;

-- Une image JPEG en base64. Plafond : 1 Mo par image, 150 Mo en tout.
create or replace function public.oche_cam_frame(p_room text, p_id text, p_jpg text)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid; b bytea;
begin
  select team_id into t from cam_rooms where room = p_room;
  if t is null then raise exception 'bad_room'; end if;
  if p_id !~ '^[a-z0-9_]{5,40}$' or length(p_jpg) > 1400000 then raise exception 'bad_frame'; end if;
  if (select coalesce(sum(size), 0) from cam_frames) > 150000000 then return 'full'; end if;
  b := decode(p_jpg, 'base64');
  if substring(b from 1 for 2) <> '\xffd8'::bytea then raise exception 'bad_frame'; end if;
  insert into cam_frames (id, team_id, img, size) values (p_id, t, b, octet_length(b)) on conflict (id) do nothing;
  return 'ok';
end;
$$;

-- Une volée ou un incident (renvoyé si le corrigé change)
create or replace function public.oche_cam_report(p_room text, p_id text, p_kind text, p_data jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select team_id into t from cam_rooms where room = p_room;
  if t is null then raise exception 'bad_room'; end if;
  if p_id !~ '^[a-z0-9_]{5,40}$' or p_kind not in ('turn', 'odd') or length(p_data::text) > 60000 then raise exception 'bad_report'; end if;
  if (select count(*) from cam_reports) > 3000 then return 'full'; end if;
  insert into cam_reports (id, team_id, kind, data) values (p_id, t, p_kind, p_data)
  on conflict (id) do update set data = excluded.data, updated_at = now() where cam_reports.team_id = t;
  return 'ok';
end;
$$;

revoke all on function public.oche_cam_open(text, text), public.oche_cam_close(text, text), public.oche_cam_frame(text, text, text), public.oche_cam_report(text, text, text, jsonb) from public;
grant execute on function public.oche_cam_open(text, text) to anon, authenticated;
grant execute on function public.oche_cam_close(text, text) to anon, authenticated;
grant execute on function public.oche_cam_frame(text, text, text) to anon, authenticated;
grant execute on function public.oche_cam_report(text, text, text, jsonb) to anon, authenticated;
