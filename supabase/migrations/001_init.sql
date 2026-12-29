create table profiles(id uuid primary key references auth.users, display_name text, status text not null default 'active', created_at timestamptz default now());
create table employees(id uuid primary key default gen_random_uuid(), full_name text not null, is_active bool not null default true, created_at timestamptz default now());
create table vehicles(id uuid primary key default gen_random_uuid(), registration_number text not null, is_active bool not null default true, created_at timestamptz default now());
create unique index on vehicles(upper(regexp_replace(registration_number,'[\s-]','','g')));
create table destinations(id uuid primary key default gen_random_uuid(), name text not null unique, requires_details bool not null default false, is_active bool not null default true, created_at timestamptz default now());
insert into destinations(name,requires_details) values ('66 KV Attarsumba',false),('66 KV Nirmali',false),('Bhailakui',false),('Vyasvasna',false),('Other Kapadwanj city locations',true),('Other / Custom Destination',true);
create table vehicle_trips(id uuid primary key default gen_random_uuid(), travel_date date not null,
 vehicle_id uuid not null references vehicles, employee_id uuid not null references employees,
 starting_location text not null check(trim(starting_location)<>''), destination_id uuid not null references destinations, destination_details text,
 reason text not null check(trim(reason)<>''), starting_km numeric(10,1) not null check(starting_km>=0), ending_km numeric(10,1) not null,
 total_km numeric(10,1) generated always as (ending_km-starting_km) stored, entered_by uuid not null references profiles, updated_by uuid references profiles,
 created_at timestamptz default now(), updated_at timestamptz default now(), check(ending_km>=starting_km));
create index on vehicle_trips(travel_date);
create table roles(id text primary key);
create table permissions(key text primary key);
create table user_roles(user_id uuid references profiles, role_id text references roles, primary key(user_id,role_id));
create table role_permissions(role_id text references roles, permission_key text references permissions, primary key(role_id,permission_key));
insert into roles values('admin'),('entry'),('viewer');
insert into permissions select unnest(array['trips.read','trips.create','trips.update_own','trips.update_any','vehicles.manage','employees.manage','destinations.manage','reports.read','reports.export']);
insert into role_permissions select 'admin',key from permissions;
insert into role_permissions values('entry','trips.read'),('entry','trips.create'),('viewer','trips.read'),('viewer','reports.read'),('viewer','reports.export');
create table audit_logs(id bigserial primary key, actor uuid, action text, target uuid, before jsonb, after jsonb, created_at timestamptz default now());
create table application_logs(id bigserial primary key, request_id uuid, user_id uuid, action text, status_code int, duration_ms int, created_at timestamptz default now());
create function check_trip() returns trigger language plpgsql as $$
begin
 if (tg_op='INSERT' or new.vehicle_id<>old.vehicle_id) and not exists(select 1 from vehicles where id=new.vehicle_id and is_active)
 or (tg_op='INSERT' or new.employee_id<>old.employee_id) and not exists(select 1 from employees where id=new.employee_id and is_active)
 or (tg_op='INSERT' or new.destination_id<>old.destination_id) and not exists(select 1 from destinations where id=new.destination_id and is_active)
 then raise check_violation using message='inactive reference'; end if;
 if exists(select 1 from destinations where id=new.destination_id and requires_details) and coalesce(trim(new.destination_details),'')=''
 then raise check_violation using message='details required'; end if;
 return new;
end $$;
create trigger trip_check before insert or update on vehicle_trips for each row execute function check_trip();
create function audit_trip() returns trigger language plpgsql as $$
begin
 insert into audit_logs(actor,action,target,before,after) values(coalesce(new.updated_by,new.entered_by),'trip.'||lower(tg_op),new.id,case when tg_op='UPDATE' then to_jsonb(old) end,to_jsonb(new));
 return new;
end $$;
create trigger trip_audit after insert or update on vehicle_trips for each row execute function audit_trip();
-- RLS on with no policies: browser keys are denied; only the API (service role) has access
do $$ declare t text; begin
 for t in select tablename from pg_tables where schemaname='public' loop execute format('alter table %I enable row level security',t); end loop;
end $$;
create extension if not exists pg_cron;
select cron.schedule('purge-logs','0 * * * *',$$delete from public.application_logs where created_at<now()-interval '72 hours'$$);
