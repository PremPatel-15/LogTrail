# Office vehicle logbook
## Setup
1. Create a Supabase project. Use asymmetric JWT signing keys and turn off public sign-ups.
2. Run migrations `001_init.sql` through `005_rbac_administration.sql` in numeric order in the Supabase SQL Editor. Migration 005 adds the admin access-management workflows.
3. Add your first user under Supabase Authentication, then run the following with that user's UUID to bootstrap the first administrator (the profile insert is safe if the auth-profile trigger already created it):
   `insert into profiles(id,display_name) values('UUID','Admin') on conflict(id) do update set display_name=excluded.display_name; insert into user_roles(user_id,role_id) values('UUID','admin') on conflict do nothing;`
4. Copy each `.env.example` to `.env` and fill it in. The service role key goes in the API only.
5. `npm install`, then `npm run dev -w api` and `npm run dev -w web` in two terminals.

## Deploy
Two Vercel projects, root directories `apps/api` and `apps/web`. Check that the Hobby plan permits office use.

## Not done yet
- Edit-trip screen and trip search (API correction via PATCH exists)
- Person-wise summaries
- Audit of master-data changes and denied actions, audit viewer
- Database integration/RLS (pgTAP) and browser end-to-end tests for RBAC and cross-user access
- PDF is a plain line layout; match the client's format once known
- Open client questions in section 16 of the specification
