-- Separate accompanying seniors from driving employees.
-- Preserve existing trip associations by copying referenced employee records
-- into seniors with the same UUID before moving the foreign key.
create table public.seniors (
    id uuid primary key default gen_random_uuid(),
    full_name text not null check (trim(full_name) <> ''),
    is_active boolean not null default true,
    created_at timestamptz not null default now()
);

insert into public.seniors (id, full_name, is_active, created_at)
select distinct e.id, e.full_name, e.is_active, e.created_at
from public.employees e
join public.vehicle_trips t
  on t.accompanying_employee_id = e.id
where t.accompanying_employee_id is not null
on conflict (id) do nothing;

alter table public.vehicle_trips
    add column senior_id uuid references public.seniors(id) on delete set null;

update public.vehicle_trips
set senior_id = accompanying_employee_id
where accompanying_employee_id is not null;

alter table public.vehicle_trips
    drop column accompanying_employee_id;

create index vehicle_trips_senior_id_idx
    on public.vehicle_trips(senior_id);

alter table public.seniors enable row level security;
grant select, insert, update on public.seniors to service_role;

insert into public.permissions (key)
values ('seniors.manage')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
values ('admin', 'seniors.manage')
on conflict do nothing;

create or replace function public.check_trip()
returns trigger
language plpgsql
as $$
begin
    if ((tg_op = 'INSERT' or new.vehicle_id is distinct from old.vehicle_id)
        and not exists (select 1 from public.vehicles where id = new.vehicle_id and is_active))
       or ((tg_op = 'INSERT' or new.employee_id is distinct from old.employee_id)
        and not exists (select 1 from public.employees where id = new.employee_id and is_active))
       or ((tg_op = 'INSERT' or new.destination_id is distinct from old.destination_id)
        and not exists (select 1 from public.destinations where id = new.destination_id and is_active))
       or (new.senior_id is not null
        and (tg_op = 'INSERT' or new.senior_id is distinct from old.senior_id)
        and not exists (select 1 from public.seniors where id = new.senior_id and is_active))
    then
        raise check_violation using message = 'inactive reference';
    end if;

    if exists (
        select 1 from public.destinations
        where id = new.destination_id and requires_details
    ) and coalesce(trim(new.destination_details), '') = ''
    then
        raise check_violation using message = 'details required';
    end if;

    return new;
end;
$$;
