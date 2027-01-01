-- Combine the authenticated API's shared rate limits and current RBAC lookup
-- into one database round trip. This function is service-role-only; the API
-- calls it only after validating the Supabase JWT signature, issuer and audience.

create or replace function public.authorize_api_request(
    p_ip_key text,
    p_user_key text,
    p_user_id uuid,
    p_ip_limit integer,
    p_user_limit integer,
    p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_ip_allowed boolean;
    v_user_allowed boolean;
    v_status text;
    v_permissions text[];
begin
    if p_ip_key is null or p_ip_key !~ '^[a-f0-9]{64}$'
       or p_user_key is null or p_user_key !~ '^[a-f0-9]{64}$'
       or p_user_id is null then
        raise exception 'Invalid authorization parameters';
    end if;

    -- Keep the existing limits and fixed-window semantics unchanged.
    v_ip_allowed := public.consume_api_rate_limit(
        p_ip_key, p_ip_limit, p_window_seconds
    );
    v_user_allowed := public.consume_api_rate_limit(
        p_user_key, p_user_limit, p_window_seconds
    );

    -- Read live permissions on every request. Do not cache authorization.
    select
        p.status,
        coalesce(
            array_agg(distinct rp.permission_key)
                filter (where rp.permission_key is not null),
            array[]::text[]
        )
    into v_status, v_permissions
    from public.profiles p
    left join public.user_roles ur on ur.user_id = p.id
    left join public.role_permissions rp on rp.role_id = ur.role_id
    where p.id = p_user_id
    group by p.status;

    return jsonb_build_object(
        'ipAllowed', v_ip_allowed,
        'userAllowed', v_user_allowed,
        'status', v_status,
        'permissions', coalesce(to_jsonb(v_permissions), '[]'::jsonb)
    );
end;
$$;

revoke all on function public.authorize_api_request(
    text, text, uuid, integer, integer, integer
) from public, anon, authenticated;

grant execute on function public.authorize_api_request(
    text, text, uuid, integer, integer, integer
) to service_role;
