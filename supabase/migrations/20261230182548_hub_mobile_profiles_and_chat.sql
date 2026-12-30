alter table public.hub_contact_preferences
  add column bio text not null default '' check(length(bio)<=240),
  add column avatar text check(avatar is null or (length(avatar)<=90000 and avatar ~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$'));

grant insert (bio,avatar), update (bio,avatar) on public.hub_contact_preferences to authenticated;
grant update (display_name) on public.hub_memberships to authenticated;
create policy "members edit their own display name" on public.hub_memberships for update to authenticated
  using (user_id=(select auth.uid()) and is_active)
  with check (user_id=(select auth.uid()) and is_active);

create function public.hub_save_personal_profile(p_org uuid,p_name text,p_bio text,p_avatar text,p_avatar_action text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if p_name is null or length(btrim(p_name)) not between 1 and 120 or p_bio is null or length(p_bio)>240
    or p_avatar_action is null or p_avatar_action not in ('keep','replace','remove')
    or (p_avatar_action='replace' and p_avatar is null) then
    raise exception 'hub_invalid_profile' using errcode='22023';
  end if;
  update public.hub_memberships m set display_name=btrim(p_name)
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.is_active;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_avatar_action='keep' then
    insert into public.hub_contact_preferences(user_id,bio) values((select auth.uid()),btrim(p_bio))
      on conflict(user_id) do update set bio=excluded.bio;
  else
    insert into public.hub_contact_preferences(user_id,bio,avatar)
      values((select auth.uid()),btrim(p_bio),case when p_avatar_action='replace' then p_avatar else null end)
      on conflict(user_id) do update set bio=excluded.bio,avatar=excluded.avatar;
  end if;
end;
$$;
revoke all on function public.hub_save_personal_profile(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.hub_save_personal_profile(uuid,text,text,text,text) to authenticated;

create table public.hub_messages (
  id uuid primary key,
  organization_id uuid not null,
  collaborator_id uuid not null,
  sender_id uuid not null,
  sender_name text not null,
  body text not null check(length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key(organization_id,collaborator_id) references public.hub_memberships(organization_id,user_id),
  foreign key(organization_id,sender_id) references public.hub_memberships(organization_id,user_id)
);
create index hub_messages_thread_idx on public.hub_messages(organization_id,collaborator_id,created_at desc,id);
alter table public.hub_messages enable row level security;
revoke all on public.hub_messages from public,anon,authenticated;
grant select on public.hub_messages to authenticated;

create policy "members read conversations they participate in" on public.hub_messages for select to authenticated
using (exists (
  select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_messages.organization_id and
    (m.role='owner' or m.user_id=hub_messages.collaborator_id)
));

create function hub_internal.send_message(p_org uuid,p_thread uuid,p_message uuid,p_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  sender public.hub_memberships%rowtype;
begin
  select m.* into sender from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
  where m.organization_id=p_org and m.user_id=caller and m.is_active for share of m,o;
  if not found or (sender.role<>'owner' and p_thread is distinct from caller) then
    raise exception 'hub_forbidden' using errcode='42501';
  end if;
  if p_message is null or p_body is null or length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'hub_invalid_message' using errcode='22023';
  end if;
  perform 1 from public.hub_memberships m
    where m.organization_id=p_org and m.user_id=p_thread and m.is_active and m.role='collaborator' for share;
  if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
  insert into public.hub_messages(id,organization_id,collaborator_id,sender_id,sender_name,body)
    values(p_message,p_org,p_thread,caller,sender.display_name,btrim(p_body))
  on conflict(id) do nothing;
  if not exists (select 1 from public.hub_messages x where x.id=p_message and x.organization_id=p_org
    and x.collaborator_id=p_thread and x.sender_id=caller) then
    raise exception 'hub_invalid_message' using errcode='22023';
  end if;
  return p_message;
end;
$$;

create function public.hub_send_message(p_org uuid,p_thread uuid,p_message uuid,p_body text)
returns uuid language sql security invoker set search_path='' as $$
  select hub_internal.send_message(p_org,p_thread,p_message,p_body);
$$;
revoke all on function hub_internal.send_message(uuid,uuid,uuid,text),public.hub_send_message(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function hub_internal.send_message(uuid,uuid,uuid,text),public.hub_send_message(uuid,uuid,uuid,text) to authenticated;
