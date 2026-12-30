# Office vehicle logbook
## Setup
1. Create a Supabase project. Use asymmetric JWT signing keys and turn off public sign-ups.
2. Run migrations `001_init.sql` through `005_rbac_administration.sql` in numeric order in the Supabase SQL Editor. Migration 005 adds the admin access-management workflows.
3. Add your user under Authentication, then run (with its UUID):
   `insert into profiles(id,display_name) values('UUID','Admin'); insert into user_roles values('UUID','admin');`
4. Copy each `.env.example` to `.env` and fill it in. The service role key goes in the API only.
5. `npm install`, then `npm run dev -w api` and `npm run dev -w web` in two terminals.

## Deploy
Two Vercel projects, root directories `apps/api` and `apps/web`. Check that the Hobby plan permits office use.

## Not done yet
- Edit-trip screen and trip search (API correction via PATCH exists)
- Deactivate buttons in the UI, user/role management screens, person-wise summaries
- Audit of master-data changes and denied actions, audit viewer
- Integration, RLS (pgTAP) and browser tests; only validation tests are included
- PDF is a plain line layout; match the client's format once known
- Open client questions in section 16 of the specification
