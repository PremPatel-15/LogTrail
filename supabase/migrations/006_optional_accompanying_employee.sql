-- Add an optional accompanying employee to each vehicle trip.
-- Keep employee_id unchanged: it continues to identify the employee who drove.
alter table public.vehicle_trips
    add column accompanying_employee_id uuid
    references public.employees(id) on delete set null;

create index vehicle_trips_accompanying_employee_id_idx
    on public.vehicle_trips(accompanying_employee_id);

-- Match existing active-master-data validation for the optional employee.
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
       or (new.accompanying_employee_id is not null
        and (tg_op = 'INSERT' or new.accompanying_employee_id is distinct from old.accompanying_employee_id)
        and not exists (
            select 1 from public.employees
            where id = new.accompanying_employee_id and is_active
        ))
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
