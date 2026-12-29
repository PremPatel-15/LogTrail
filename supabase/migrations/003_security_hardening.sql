-- Shared rate-limit counters work across serverless instances.
create table if not exists public.api_rate_limits (
    bucket_key text primary key check (bucket_key ~ '^[a-f0-9]{64}$'),
    window_started_at timestamptz not null,
    request_count integer not null check (request_count > 0),
    expires_at timestamptz not null
);

alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.api_rate_limits to service_role;

create or replace function public.consume_api_rate_limit(
    p_key text,
    p_limit integer,
    p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_count integer;
    v_now timestamptz := clock_timestamp();
begin
    if p_key is null or p_key !~ '^[a-f0-9]{64}$'
       or p_limit < 1 or p_limit > 10000
       or p_window_seconds < 1 or p_window_seconds > 3600 then
        raise exception 'Invalid rate-limit parameters';
    end if;

    insert into public.api_rate_limits (
        bucket_key, window_started_at, request_count, expires_at
    )
    values (
        p_key, v_now, 1, v_now + make_interval(secs => p_window_seconds)
    )
    on conflict (bucket_key) do update
    set
        window_started_at = case
            when public.api_rate_limits.expires_at <= v_now then v_now
            else public.api_rate_limits.window_started_at
        end,
        request_count = case
            when public.api_rate_limits.expires_at <= v_now then 1
            else public.api_rate_limits.request_count + 1
        end,
        expires_at = case
            when public.api_rate_limits.expires_at <= v_now
                then v_now + make_interval(secs => p_window_seconds)
            else public.api_rate_limits.expires_at
        end
    returning request_count into v_count;

    return v_count <= p_limit;
end;
$$;

revoke all on function public.consume_api_rate_limit(text, integer, integer)
    from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text, integer, integer)
    to service_role;

-- The API distinguishes administrators who may delete any trip from entry
-- users who may delete only trips they created.
insert into public.permissions(key)
values ('trips.delete')
on conflict (key) do nothing;

insert into public.role_permissions(role_id, permission_key)
values ('admin', 'trips.delete')
on conflict do nothing;

-- Remove expired counters regularly; this table contains hashes, not raw IPs.
-- Make this migration safe to re-apply without creating duplicate schedules.
select cron.unschedule(jobid)
from cron.job
where jobname = 'purge-api-rate-limits';

select cron.schedule(
    'purge-api-rate-limits',
    '*/10 * * * *',
    'delete from public.api_rate_limits where expires_at < now()'
);
