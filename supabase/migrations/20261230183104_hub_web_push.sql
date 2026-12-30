alter table public.hub_notifications drop constraint hub_notifications_kind_check;
alter table public.hub_notifications add constraint hub_notifications_kind_check
  check(kind in ('assigned','updated','reminder','canceled','due_soon','overdue')),
  add column dedupe_key text;
create unique index hub_notifications_deadline_dedupe_idx on public.hub_notifications(dedupe_key)
  where dedupe_key is not null;

create table hub_internal.push_settings (
  singleton boolean primary key default true check(singleton),
  worker_secret text not null,
  public_key text,
  private_key text
);
insert into hub_internal.push_settings(worker_secret)
values(gen_random_uuid()::text||gen_random_uuid()::text);

create table hub_internal.push_devices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  endpoint text not null unique check(length(endpoint)<=2048 and endpoint ~
    '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com)/[^[:space:]]+$'),
  p256dh text not null check(p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_key text not null check(auth_key ~ '^[A-Za-z0-9_-]{22}$'),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  foreign key(organization_id,user_id) references public.hub_memberships(organization_id,user_id)
);
create index hub_push_devices_user_idx on hub_internal.push_devices(organization_id,user_id) where enabled;

create table hub_internal.push_queue (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references public.hub_notifications(id),
  device_id uuid not null references hub_internal.push_devices(id),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  claimed_until timestamptz,
  finished_at timestamptz,
  result text,
  unique(notice_id,device_id)
);
create index hub_push_queue_pending_idx on hub_internal.push_queue(available_at,id) where finished_at is null;

revoke all on hub_internal.push_settings,hub_internal.push_devices,hub_internal.push_queue from public,anon,authenticated,service_role;

create function hub_internal.public_push_key() returns text
language sql stable security definer set search_path='' as $$
  select s.public_key from hub_internal.push_settings s
  where exists(select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.user_id=(select auth.uid()) and m.is_active);
$$;

create function hub_internal.set_push_device(p_org uuid,p_endpoint text,p_p256dh text,p_auth text,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.is_active for update of m;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_enabled then
    if not exists(select 1 from hub_internal.push_devices d where d.endpoint=p_endpoint)
      and (select count(*) from hub_internal.push_devices d where d.organization_id=p_org and d.user_id=actor and d.enabled)>=10 then
      raise exception 'hub_device_limit' using errcode='22023';
    end if;
    insert into hub_internal.push_devices(organization_id,user_id,endpoint,p256dh,auth_key)
      values(p_org,actor,p_endpoint,p_p256dh,p_auth)
    on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,enabled=true,updated_at=now()
      where push_devices.organization_id=p_org and push_devices.user_id=actor;
    return found;
  end if;
  update hub_internal.push_devices d set enabled=false,updated_at=now()
    where d.organization_id=p_org and d.user_id=actor and d.endpoint=p_endpoint;
  return true;
end;
$$;

create function hub_internal.queue_push_notice()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into hub_internal.push_queue(notice_id,device_id)
  select new.id,d.id from hub_internal.push_devices d
  where d.organization_id=new.organization_id and d.user_id=new.recipient_id and d.enabled
  on conflict(notice_id,device_id) do nothing;
  return new;
end;
$$;
revoke all on function hub_internal.queue_push_notice() from public,anon,authenticated,service_role;
create trigger hub_enqueue_push_notice after insert on public.hub_notifications
  for each row execute function hub_internal.queue_push_notice();

create function hub_internal.make_deadline_notices() returns integer
language plpgsql security definer set search_path='' as $$
declare inserted integer;
begin
  insert into public.hub_notifications(organization_id,recipient_id,task_id,kind,task_title,dedupe_key)
  select possible.organization_id,possible.assignee_id,possible.id,possible.kind,possible.title,possible.unique_key
  from (
    select t.organization_id,t.assignee_id,t.id, t.title, t.due_at, due.kind,
      t.id::text||':'||t.assignee_id::text||':'||extract(epoch from t.due_at)::text||':'||due.kind as unique_key
    from public.hub_tasks t
    join public.hub_organizations o on o.id=t.organization_id and o.active
    join public.hub_memberships m on m.organization_id=t.organization_id and m.user_id=t.assignee_id and m.is_active
    cross join lateral (select case when t.due_at<=now() then 'overdue' else 'due_soon' end as kind) due
    where t.state='open' and t.due_at<=now()+interval '2 hours'
  ) possible
  where not exists(select 1 from public.hub_notifications n where n.dedupe_key=possible.unique_key)
  order by possible.due_at,possible.id limit 200
  on conflict(dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function hub_internal.make_deadline_notices() from public,anon,authenticated,service_role;

create function hub_internal.push_worker_keys(p_secret text,p_public text,p_private text)
returns table(public_key text,private_key text)
language plpgsql security definer set search_path='' as $$
begin
  if p_secret is null or not exists(select 1 from hub_internal.push_settings s where s.worker_secret=p_secret)
    then return; end if;
  if p_public is not null and p_private is not null then
    update hub_internal.push_settings s set public_key=p_public,private_key=p_private where s.public_key is null;
  end if;
  return query select s.public_key,s.private_key from hub_internal.push_settings s;
end;
$$;

create function hub_internal.push_take()
returns table(delivery_id uuid,endpoint text,p256dh text,auth_key text,notice_kind text)
language sql security definer set search_path='' as $$
  with picked as (
    select q.id,d.endpoint,d.p256dh,d.auth_key,n.kind
    from hub_internal.push_queue q
    join hub_internal.push_devices d on d.id=q.device_id and d.enabled
    join public.hub_notifications n on n.id=q.notice_id
    join public.hub_tasks t on t.id=n.task_id and t.organization_id=n.organization_id and t.assignee_id=n.recipient_id
    join public.hub_organizations o on o.id=n.organization_id and o.active
    join public.hub_memberships m on m.organization_id=n.organization_id and m.user_id=n.recipient_id and m.is_active
    where q.finished_at is null and q.attempts<5 and q.available_at<=now() and (q.claimed_until is null or q.claimed_until<now())
      and n.created_at>=now()-interval '1 day'
      and (t.state='open' or (n.kind='canceled' and t.state='canceled'))
    order by q.available_at,q.id limit 20 for update of q skip locked
  )
  update hub_internal.push_queue q set attempts=q.attempts+1,claimed_until=now()+interval '3 minutes'
    from picked p where p.id=q.id returning q.id,p.endpoint,p.p256dh,p.auth_key,p.kind;
$$;

create function hub_internal.push_finish(p_id uuid,p_result text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_result not in ('sent','expired','retry','failed') then return; end if;
  update hub_internal.push_queue q
  set claimed_until=null,result=p_result,
    available_at=now()+make_interval(mins=>5*q.attempts),
    finished_at=case when p_result='retry' and q.attempts<5 then null else now() end
  where q.id=p_id and q.finished_at is null;
  if p_result='expired' then
    update hub_internal.push_devices d set enabled=false
    where d.id=(select q.device_id from hub_internal.push_queue q where q.id=p_id);
  end if;
end;
$$;

create function public.hub_public_push_key() returns text
language sql security invoker stable set search_path='' as $$select hub_internal.public_push_key()$$;
create function public.hub_set_push_device(p_org uuid,p_endpoint text,p_p256dh text,p_auth text,p_enabled boolean)
returns boolean language sql security invoker set search_path='' as $$
  select hub_internal.set_push_device(p_org,p_endpoint,p_p256dh,p_auth,p_enabled);
$$;
create function public.hub_push_worker_keys(p_secret text,p_public text default null,p_private text default null)
returns table(public_key text,private_key text)
language sql security invoker set search_path='' as $$select * from hub_internal.push_worker_keys(p_secret,p_public,p_private)$$;
create function public.hub_push_take()
returns table(delivery_id uuid,endpoint text,p256dh text,auth_key text,notice_kind text)
language sql security invoker set search_path='' as $$select * from hub_internal.push_take()$$;
create function public.hub_push_finish(p_id uuid,p_result text) returns void
language sql security invoker set search_path='' as $$select hub_internal.push_finish(p_id,p_result)$$;

revoke all on function hub_internal.public_push_key(),public.hub_public_push_key(),
  hub_internal.set_push_device(uuid,text,text,text,boolean),public.hub_set_push_device(uuid,text,text,text,boolean),
  hub_internal.push_worker_keys(text,text,text),public.hub_push_worker_keys(text,text,text),
  hub_internal.push_take(),public.hub_push_take(),hub_internal.push_finish(uuid,text),public.hub_push_finish(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function hub_internal.public_push_key(),public.hub_public_push_key(),
  hub_internal.set_push_device(uuid,text,text,text,boolean),public.hub_set_push_device(uuid,text,text,text,boolean) to authenticated;
grant usage on schema hub_internal to service_role;
grant execute on function hub_internal.push_worker_keys(text,text,text),public.hub_push_worker_keys(text,text,text),
  hub_internal.push_take(),public.hub_push_take(),hub_internal.push_finish(uuid,text),public.hub_push_finish(uuid,text) to service_role;
