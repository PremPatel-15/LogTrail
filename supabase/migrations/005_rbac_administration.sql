-- LogTrail RBAC administration.
-- Apply after 004_api_service_role_grants.sql. All mutations are invoked only
-- by the server-side API using the service_role key; the browser never receives it.

alter table public.profiles add column if not exists email text;

update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id
  and p.email is distinct from u.email;

create or replace function public.sync_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
    insert into public.profiles (id, email, display_name)
    values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data ->> 'display_name', nullif(split_part(coalesce(new.email, ''), '@', 1), ''))
    )
    on conflict (id) do update
       set email = excluded.email,
           display_name = coalesce(public.profiles.display_name, excluded.display_name);
    return new;
end;
$$;

drop trigger if exists auth_user_profile_sync on auth.users;
create trigger auth_user_profile_sync
after insert or update on auth.users
for each row execute function public.sync_auth_profile();

-- The built-in admin role receives the user-management permission. Its other
-- permissions were seeded by migration 001 and are intentionally immutable.
insert into public.permissions (key)
values ('users.manage')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
values ('admin', 'users.manage')
on conflict do nothing;

create or replace function public.admin_set_user_roles(
    p_actor uuid,
    p_target uuid,
    p_role_ids text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_admin_count integer;
    v_was_admin boolean;
    v_will_be_admin boolean;
    v_target_active boolean;
    v_old_roles jsonb;
begin
    perform pg_advisory_xact_lock(hashtext('logtrail_rbac_admin_lock'));

    if not exists (
        select 1
        from public.profiles p
        join public.user_roles ur on ur.user_id = p.id
        join public.role_permissions rp on rp.role_id = ur.role_id
        where p.id = p_actor
          and p.status = 'active'
          and rp.permission_key = 'users.manage'
    ) then
        raise exception 'not authorized' using errcode = '42501';
    end if;

    if not exists (select 1 from public.profiles where id = p_target) then
        raise exception 'target user not found' using errcode = 'P0002';
    end if;

    if p_role_ids is null
       or cardinality(p_role_ids) > 20
       or array_position(p_role_ids, null) is not null then
        raise exception 'invalid role list' using errcode = '22023';
    end if;

    if exists (
        select 1
        from unnest(p_role_ids) as requested(role_id)
        where not exists (
            select 1 from public.roles r where r.id = requested.role_id
        )
    ) then
        raise exception 'unknown role' using errcode = '23503';
    end if;

    select coalesce(jsonb_agg(ur.role_id order by ur.role_id), '[]'::jsonb)
      into v_old_roles
      from public.user_roles ur
     where ur.user_id = p_target;

    select exists (
        select 1 from public.user_roles
        where user_id = p_target and role_id = 'admin'
    ) into v_was_admin;

    select (status = 'active')
      into v_target_active
      from public.profiles
     where id = p_target;

    v_will_be_admin := 'admin' = any(p_role_ids);

    if v_was_admin and v_target_active and not v_will_be_admin then
        select count(*)
          into v_admin_count
          from public.user_roles ur
          join public.profiles p on p.id = ur.user_id
         where ur.role_id = 'admin'
           and p.status = 'active';

        if v_admin_count <= 1 then
            raise exception 'cannot remove the last active administrator'
                using errcode = '23514';
        end if;
    end if;

    delete from public.user_roles where user_id = p_target;

    insert into public.user_roles (user_id, role_id)
    select p_target, requested.role_id
      from (select distinct unnest(p_role_ids) as role_id) requested;

    insert into public.audit_logs (actor, action, target, before, after)
    values (
        p_actor,
        'user.roles.updated',
        p_target,
        jsonb_build_object('roles', v_old_roles),
        jsonb_build_object('roles', to_jsonb(p_role_ids))
    );
end;
$$;

create or replace function public.admin_set_role_permissions(
    p_actor uuid,
    p_role_id text,
    p_permission_keys text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_old_permissions jsonb;
begin
    perform pg_advisory_xact_lock(hashtext('logtrail_rbac_admin_lock'));

    if not exists (
        select 1
        from public.profiles p
        join public.user_roles ur on ur.user_id = p.id
        join public.role_permissions rp on rp.role_id = ur.role_id
        where p.id = p_actor
          and p.status = 'active'
          and rp.permission_key = 'users.manage'
    ) then
        raise exception 'not authorized' using errcode = '42501';
    end if;

    if p_role_id = 'admin' then
        raise exception 'built-in admin permissions cannot be changed'
            using errcode = '23514';
    end if;

    if not exists (select 1 from public.roles where id = p_role_id) then
        raise exception 'role not found' using errcode = 'P0002';
    end if;

    if p_permission_keys is null
       or cardinality(p_permission_keys) > 100
       or array_position(p_permission_keys, null) is not null then
        raise exception 'invalid permission list' using errcode = '22023';
    end if;

    if exists (
        select 1
        from unnest(p_permission_keys) as requested(permission_key)
        where not exists (
            select 1 from public.permissions p where p.key = requested.permission_key
        )
    ) then
        raise exception 'unknown permission' using errcode = '23503';
    end if;

    select coalesce(jsonb_agg(rp.permission_key order by rp.permission_key), '[]'::jsonb)
      into v_old_permissions
      from public.role_permissions rp
     where rp.role_id = p_role_id;

    delete from public.role_permissions where role_id = p_role_id;

    insert into public.role_permissions (role_id, permission_key)
    select p_role_id, requested.permission_key
      from (select distinct unnest(p_permission_keys) as permission_key) requested;

    insert into public.audit_logs (actor, action, before, after)
    values (
        p_actor,
        'role.permissions.updated',
        jsonb_build_object('role', p_role_id, 'permissions', v_old_permissions),
        jsonb_build_object('role', p_role_id, 'permissions', to_jsonb(p_permission_keys))
    );
end;
$$;

create or replace function public.admin_create_role(
    p_actor uuid,
    p_role_id text,
    p_permission_keys text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
    perform pg_advisory_xact_lock(hashtext('logtrail_rbac_admin_lock'));

    if not exists (
        select 1
        from public.profiles p
        join public.user_roles ur on ur.user_id = p.id
        join public.role_permissions rp on rp.role_id = ur.role_id
        where p.id = p_actor
          and p.status = 'active'
          and rp.permission_key = 'users.manage'
    ) then
        raise exception 'not authorized' using errcode = '42501';
    end if;

    if p_role_id is null
       or p_role_id !~ '^[a-z][a-z0-9_-]{1,39}$'
       or p_role_id in ('admin', 'entry', 'viewer') then
        raise exception 'invalid or reserved role name' using errcode = '22023';
    end if;

    if p_permission_keys is null
       or cardinality(p_permission_keys) > 100
       or array_position(p_permission_keys, null) is not null then
        raise exception 'invalid permission list' using errcode = '22023';
    end if;

    if exists (
        select 1
        from unnest(p_permission_keys) as requested(permission_key)
        where not exists (
            select 1 from public.permissions p where p.key = requested.permission_key
        )
    ) then
        raise exception 'unknown permission' using errcode = '23503';
    end if;

    insert into public.roles (id) values (p_role_id);

    insert into public.role_permissions (role_id, permission_key)
    select p_role_id, requested.permission_key
      from (select distinct unnest(p_permission_keys) as permission_key) requested;

    insert into public.audit_logs (actor, action, after)
    values (
        p_actor,
        'role.created',
        jsonb_build_object('role', p_role_id, 'permissions', to_jsonb(p_permission_keys))
    );
end;
$$;

create or replace function public.admin_set_user_status(
    p_actor uuid,
    p_target uuid,
    p_status text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_admin_count integer;
    v_old_status text;
begin
    perform pg_advisory_xact_lock(hashtext('logtrail_rbac_admin_lock'));

    if not exists (
        select 1
        from public.profiles p
        join public.user_roles ur on ur.user_id = p.id
        join public.role_permissions rp on rp.role_id = ur.role_id
        where p.id = p_actor
          and p.status = 'active'
          and rp.permission_key = 'users.manage'
    ) then
        raise exception 'not authorized' using errcode = '42501';
    end if;

    if p_status not in ('active', 'inactive') then
        raise exception 'invalid account status' using errcode = '22023';
    end if;

    select status into v_old_status
      from public.profiles
     where id = p_target
     for update;

    if not found then
        raise exception 'target user not found' using errcode = 'P0002';
    end if;

    if p_status = 'inactive'
       and v_old_status = 'active'
       and exists (
           select 1 from public.user_roles
           where user_id = p_target and role_id = 'admin'
       ) then
        select count(*)
          into v_admin_count
          from public.user_roles ur
          join public.profiles p on p.id = ur.user_id
         where ur.role_id = 'admin'
           and p.status = 'active';

        if v_admin_count <= 1 then
            raise exception 'cannot deactivate the last active administrator'
                using errcode = '23514';
        end if;
    end if;

    update public.profiles
       set status = p_status
     where id = p_target;

    insert into public.audit_logs (actor, action, target, before, after)
    values (
        p_actor,
        'user.status.updated',
        p_target,
        jsonb_build_object('status', v_old_status),
        jsonb_build_object('status', p_status)
    );
end;
$$;

revoke all on function public.admin_set_user_roles(uuid, uuid, text[]) from public, anon, authenticated;
revoke all on function public.admin_set_role_permissions(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.admin_create_role(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.admin_set_user_status(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.admin_set_user_roles(uuid, uuid, text[]) to service_role;
grant execute on function public.admin_set_role_permissions(uuid, text, text[]) to service_role;
grant execute on function public.admin_create_role(uuid, text, text[]) to service_role;
grant execute on function public.admin_set_user_status(uuid, uuid, text) to service_role;

grant select, insert, update, delete on public.user_roles, public.role_permissions to service_role;
grant insert on public.roles to service_role;
grant select on public.permissions to service_role;
grant select, update on public.profiles to service_role;
grant insert on public.audit_logs to service_role;
