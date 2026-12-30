create table public.hub_contact_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  recovery_email text check (
    recovery_email is null or (
      length(recovery_email) <= 254
      and recovery_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    )
  ),
  notification_email text check (
    notification_email is null or (
      length(notification_email) <= 254
      and notification_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    )
  )
);

alter table public.hub_contact_preferences enable row level security;
revoke all on public.hub_contact_preferences from public, anon, authenticated;
grant select on public.hub_contact_preferences to authenticated;
grant insert (user_id, recovery_email, notification_email),
      update (user_id, recovery_email, notification_email)
on public.hub_contact_preferences to authenticated;

create policy "members manage their own contact preferences"
on public.hub_contact_preferences for all to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.user_id = hub_contact_preferences.user_id and m.is_active and o.active
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.user_id = hub_contact_preferences.user_id and m.is_active and o.active
  )
);
