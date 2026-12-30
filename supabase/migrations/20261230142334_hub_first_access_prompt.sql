-- This timestamp controls the first-access prompt only. It grants no permissions.
alter table public.hub_contact_preferences
  add column first_access_seen_at timestamptz;

grant insert (first_access_seen_at), update (first_access_seen_at)
on public.hub_contact_preferences to authenticated;
