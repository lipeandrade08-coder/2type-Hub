alter table public.hub_tasks add column closed_at timestamptz;
update public.hub_tasks t set closed_at=e.closed_at
from (
  select task_id,organization_id,action,max(created_at) as closed_at
  from public.hub_task_events where action in ('complete','cancel')
  group by task_id,organization_id,action
) e
where e.task_id=t.id and e.organization_id=t.organization_id
  and (t.state='done' and e.action='complete' or t.state='canceled' and e.action='cancel');
create index hub_tasks_closed_idx on public.hub_tasks (organization_id,state,closed_at desc nulls last,id)
  where state in ('done','canceled');
alter table public.hub_tasks add unique (organization_id,id);

create function hub_internal.record_task_closed_at()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.closed_at := case when new.state in ('done','canceled') then now() else null end;
  return new;
end;
$$;
revoke all on function hub_internal.record_task_closed_at() from public, anon, authenticated;
create trigger hub_task_closed_at before update of state on public.hub_tasks
for each row when (old.state is distinct from new.state)
execute function hub_internal.record_task_closed_at();

create table public.hub_marketing_clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.hub_organizations(id),
  name text not null check(length(btrim(name)) between 1 and 120),
  plan text not null default '' check(length(plan)<=1000),
  unique (organization_id,id)
);
create unique index hub_marketing_client_name_idx on public.hub_marketing_clients(organization_id,lower(btrim(name)));

create table public.hub_marketing_posts (
  task_id uuid primary key,
  organization_id uuid not null,
  client_id uuid not null,
  format text not null check(format in ('video','photo','post')),
  publish_at timestamptz not null check(isfinite(publish_at)),
  published_at timestamptz,
  version integer not null default 1,
  foreign key (organization_id,task_id) references public.hub_tasks(organization_id,id),
  foreign key (organization_id,client_id) references public.hub_marketing_clients(organization_id,id)
);
create index hub_marketing_posts_agenda_idx on public.hub_marketing_posts(organization_id,publish_at,task_id);
create index hub_marketing_posts_client_idx on public.hub_marketing_posts(organization_id,client_id,publish_at);

alter table public.hub_marketing_clients enable row level security;
alter table public.hub_marketing_posts enable row level security;
revoke all on public.hub_marketing_clients,public.hub_marketing_posts from public,anon,authenticated;
grant select on public.hub_marketing_posts to authenticated;
grant select on public.hub_marketing_clients to authenticated;
grant insert (organization_id,name,plan),update(name,plan) on public.hub_marketing_clients to authenticated;

create policy "members read marketing schedules for visible tasks" on public.hub_marketing_posts for select to authenticated
using (exists (select 1 from public.hub_tasks t where t.id=hub_marketing_posts.task_id and t.organization_id=hub_marketing_posts.organization_id));

create policy "members read clients for their visible marketing work" on public.hub_marketing_clients for select to authenticated
using (exists (
  select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_marketing_clients.organization_id and m.role='owner'
) or exists (
  select 1 from public.hub_marketing_posts p where p.organization_id=hub_marketing_clients.organization_id and p.client_id=hub_marketing_clients.id
));
create policy "owners create marketing clients" on public.hub_marketing_clients for insert to authenticated
with check (exists (
  select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_marketing_clients.organization_id and m.role='owner'
));
create policy "owners edit marketing clients" on public.hub_marketing_clients for update to authenticated
using (exists (
  select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_marketing_clients.organization_id and m.role='owner'
))
with check (exists (
  select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_marketing_clients.organization_id and m.role='owner'
));

create function hub_internal.change_marketing_post(
  p_org uuid,p_action text,p_task uuid,p_version integer,p_client uuid,p_format text,
  p_publish_at timestamptz,p_title text,p_brief text,p_assignee uuid,p_due timestamptz
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  post public.hub_marketing_posts%rowtype;
  task public.hub_tasks%rowtype;
  actor uuid := auth.uid();
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.role='owner' and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_action is null or p_action not in ('create','schedule','publish') or p_task is null then
    raise exception 'hub_invalid' using errcode='22023';
  end if;

  if p_action='create' then
    if p_due is null or p_publish_at is null or p_due>p_publish_at then
      raise exception 'hub_production_after_publish' using errcode='22023';
    end if;
    if exists (select 1 from public.hub_marketing_posts p join public.hub_task_events e on e.task_id=p.task_id
      where p.task_id=p_task and p.organization_id=p_org and e.actor_id=actor and e.action='create')
      then return p_task; end if;
    if exists (select 1 from public.hub_tasks t where t.id=p_task)
      then raise exception 'hub_stale' using errcode='40001'; end if;
  else
    select * into task from public.hub_tasks t where t.id=p_task and t.organization_id=p_org for update;
    if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
    select * into post from public.hub_marketing_posts p where p.task_id=p_task and p.organization_id=p_org for update;
    if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
    if post.version is distinct from p_version or post.published_at is not null or task.state='canceled' then
      raise exception 'hub_stale' using errcode='40001';
    end if;
    if p_action='publish' then
      if task.state<>'done' then raise exception 'hub_production_open' using errcode='22023'; end if;
      update public.hub_marketing_posts set published_at=now(),version=version+1 where task_id=p_task;
      return p_task;
    end if;
    if p_publish_at is null or (task.state='open' and task.due_at>p_publish_at) then
      raise exception 'hub_production_after_publish' using errcode='22023';
    end if;
  end if;

  if p_format is null or p_format not in ('video','photo','post') or p_publish_at is null or not isfinite(p_publish_at) then
    raise exception 'hub_invalid' using errcode='22023';
  end if;
  perform 1 from public.hub_marketing_clients c where c.organization_id=p_org and c.id=p_client;
  if not found then raise exception 'hub_client' using errcode='22023'; end if;

  if p_action='create' then
    perform hub_internal.change_task(p_org,'create',p_task,null,p_title,p_brief,p_assignee,p_due,null);
    insert into public.hub_marketing_posts(task_id,organization_id,client_id,format,publish_at)
      values(p_task,p_org,p_client,p_format,p_publish_at);
  else
    update public.hub_marketing_posts set client_id=p_client,format=p_format,publish_at=p_publish_at,version=version+1
      where task_id=p_task;
  end if;
  return p_task;
end;
$$;

create function public.hub_change_marketing_post(
  p_org uuid,p_action text,p_task uuid,p_version integer default null,p_client uuid default null,
  p_format text default null,p_publish_at timestamptz default null,p_title text default null,p_brief text default null,
  p_assignee uuid default null,p_due timestamptz default null
) returns uuid language sql security invoker set search_path='' as $$
  select hub_internal.change_marketing_post(p_org,p_action,p_task,p_version,p_client,p_format,p_publish_at,p_title,p_brief,p_assignee,p_due);
$$;
revoke all on function hub_internal.change_marketing_post(uuid,text,uuid,integer,uuid,text,timestamptz,text,text,uuid,timestamptz),
  public.hub_change_marketing_post(uuid,text,uuid,integer,uuid,text,timestamptz,text,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function hub_internal.change_marketing_post(uuid,text,uuid,integer,uuid,text,timestamptz,text,text,uuid,timestamptz),
  public.hub_change_marketing_post(uuid,text,uuid,integer,uuid,text,timestamptz,text,text,uuid,timestamptz) to authenticated;

create function hub_internal.guard_marketing_production_deadline()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if exists (select 1 from public.hub_marketing_posts p where p.task_id=new.id and p.publish_at<new.due_at)
    then raise exception 'hub_production_after_publish' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function hub_internal.guard_marketing_production_deadline() from public,anon,authenticated;
create trigger guard_hub_marketing_production_deadline before update of due_at on public.hub_tasks
for each row when (old.due_at is distinct from new.due_at)
execute function hub_internal.guard_marketing_production_deadline();
