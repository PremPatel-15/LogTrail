-- LogTrail follow-up migration: soft deletion and explicit own-trip deletion permission.
alter table public.vehicle_trips
  add column if not exists deleted_at timestamptz;

create index if not exists vehicle_trips_active_travel_date_idx
  on public.vehicle_trips (travel_date)
  where deleted_at is null;

insert into public.permissions(key)
values ('trips.delete_own')
on conflict (key) do nothing;

insert into public.role_permissions(role_id, permission_key)
values ('admin', 'trips.delete_own')
on conflict do nothing;

-- Admins can delete any trip; entry users may delete only trips they entered.
insert into public.role_permissions(role_id, permission_key)
values ('entry', 'trips.delete_own')
on conflict do nothing;

-- Entry users need read access to the dashboard's monthly summary.
insert into public.role_permissions(role_id, permission_key)
values ('entry', 'reports.read')
on conflict do nothing;
