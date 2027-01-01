-- Notify open LogTrail sessions that cached data may be stale.
-- Broadcast only a generic invalidation signal; never publish row contents.
-- The browser still reloads data through authenticated, permission-checked API routes.
create or replace function public.notify_logtrail_data_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
    perform realtime.send(
        jsonb_build_object('refresh', true),
        'refresh',
        'logtrail:refresh',
        false
    );
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

drop trigger if exists logtrail_refresh_vehicle_trips on public.vehicle_trips;
create trigger logtrail_refresh_vehicle_trips after insert or update or delete on public.vehicle_trips
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_vehicles on public.vehicles;
create trigger logtrail_refresh_vehicles after insert or update or delete on public.vehicles
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_employees on public.employees;
create trigger logtrail_refresh_employees after insert or update or delete on public.employees
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_seniors on public.seniors;
create trigger logtrail_refresh_seniors after insert or update or delete on public.seniors
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_destinations on public.destinations;
create trigger logtrail_refresh_destinations after insert or update or delete on public.destinations
for each statement execute function public.notify_logtrail_data_change();

revoke all on function public.notify_logtrail_data_change() from public, anon, authenticated;

-- Role, permission and account-status changes must also refresh open sessions.
drop trigger if exists logtrail_refresh_profiles on public.profiles;
create trigger logtrail_refresh_profiles after insert or update or delete on public.profiles
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_user_roles on public.user_roles;
create trigger logtrail_refresh_user_roles after insert or update or delete on public.user_roles
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_role_permissions on public.role_permissions;
create trigger logtrail_refresh_role_permissions after insert or update or delete on public.role_permissions
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_roles on public.roles;
create trigger logtrail_refresh_roles after insert or update or delete on public.roles
for each statement execute function public.notify_logtrail_data_change();

drop trigger if exists logtrail_refresh_permissions on public.permissions;
create trigger logtrail_refresh_permissions after insert or update or delete on public.permissions
for each statement execute function public.notify_logtrail_data_change();
