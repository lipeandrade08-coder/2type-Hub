alter table public.hub_tasks
  add column brief text not null default '' check (length(brief) <= 4000),
  add column version integer not null default 1 check (version > 0);

create table public.hub_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  recipient_id uuid not null,
  task_id uuid not null references public.hub_tasks(id),
  kind text not null check (kind in ('assigned', 'updated', 'reminder', 'canceled')),
  task_title text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (organization_id, recipient_id) references public.hub_memberships(organization_id, user_id)
);
create index hub_notifications_recipient_idx on public.hub_notifications (recipient_id, organization_id, created_at desc);
create index hub_notifications_reminder_idx on public.hub_notifications (task_id, recipient_id, created_at desc)
  where kind = 'reminder';

create table public.hub_task_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  actor_id uuid not null,
  task_id uuid not null references public.hub_tasks(id),
  action text not null check (action in ('create', 'edit', 'remind', 'complete', 'cancel')),
  reason text check (length(reason) <= 500),
  created_at timestamptz not null default now(),
  foreign key (organization_id, actor_id) references public.hub_memberships(organization_id, user_id)
);
create index hub_task_events_task_idx on public.hub_task_events (task_id, created_at desc);

alter table public.hub_notifications enable row level security;
alter table public.hub_task_events enable row level security;
revoke all on public.hub_notifications, public.hub_task_events from public, anon, authenticated;
grant select on public.hub_notifications, public.hub_task_events to authenticated;
grant update (read_at) on public.hub_notifications to authenticated;

create policy "members access only their own inbox" on public.hub_notifications for select to authenticated
  using (recipient_id = (select auth.uid()) and exists (
    select 1 from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.organization_id = hub_notifications.organization_id and m.user_id = hub_notifications.recipient_id
  ));
create policy "members mark their own notices read" on public.hub_notifications for update to authenticated
  using (recipient_id = (select auth.uid()) and exists (
    select 1 from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.organization_id = hub_notifications.organization_id and m.user_id = hub_notifications.recipient_id
  ))
  with check (recipient_id = (select auth.uid()) and read_at is not null and exists (
    select 1 from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.organization_id = hub_notifications.organization_id and m.user_id = hub_notifications.recipient_id
  ));
create policy "owners read task history" on public.hub_task_events for select to authenticated
  using (exists (
    select 1 from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.organization_id = hub_task_events.organization_id and m.role = 'owner'
  ));

create schema hub_internal;
revoke all on schema hub_internal from public, anon, authenticated;
grant usage on schema hub_internal to authenticated;

create function hub_internal.active_assignees(p_org uuid)
returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = ''
as $$
  select m.user_id,m.display_name,m.role
  from public.hub_memberships m
  where m.organization_id=p_org and m.is_active and exists (
    select 1 from public.hub_memberships actor
    join public.hub_organizations o on o.id=actor.organization_id and o.active
    where actor.organization_id=p_org and actor.user_id=(select auth.uid()) and actor.is_active and actor.role='owner'
  )
  order by m.display_name,m.user_id;
$$;

create function public.hub_active_assignees(p_org uuid)
returns table (user_id uuid, display_name text, role text)
language sql stable security invoker set search_path = ''
as $$ select * from hub_internal.active_assignees(p_org); $$;

create function hub_internal.change_task(
  p_org uuid, p_action text, p_task uuid, p_version integer,
  p_title text, p_brief text, p_assignee uuid, p_due timestamptz, p_reason text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
<<mutation>>
declare
  actor uuid := auth.uid();
  actor_role text;
  task public.hub_tasks%rowtype;
  deliverable uuid;
  notice_kind text;
  notice_recipient uuid;
  notice_title text;
  title text := btrim(p_title);
  brief text := coalesce(btrim(p_brief),'');
  reason text := nullif(btrim(p_reason),'');
begin
  select m.role into actor_role
  from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
  where m.organization_id=p_org and m.user_id=actor and m.is_active
  for share of m,o;
  if actor_role is null or (p_action is distinct from 'complete' and actor_role <> 'owner') then
    raise exception 'hub_forbidden' using errcode='42501';
  end if;
  if p_task is null or p_action is null or p_action not in ('create','edit','remind','complete','cancel') then
    raise exception 'hub_invalid' using errcode='22023';
  end if;

  if p_action <> 'create' then
    select * into task from public.hub_tasks t
    where t.organization_id=p_org and t.id=p_task for update;
    if not found or (actor_role <> 'owner' and task.assignee_id <> actor) then
      raise exception 'hub_unavailable' using errcode='P0002';
    end if;
    if task.state <> 'open' or task.version is distinct from p_version then
      raise exception 'hub_stale' using errcode='40001';
    end if;
  end if;

  if p_action in ('create','edit') then
    if title is null or length(title) not between 1 and 160 or length(brief)>4000
        or p_due is null or not isfinite(p_due) then
      raise exception 'hub_invalid' using errcode='22023';
    end if;
    perform 1 from public.hub_memberships m
      where m.organization_id=p_org and m.user_id=p_assignee and m.is_active for share;
    if not found then raise exception 'hub_assignee' using errcode='22023'; end if;

    if p_action='create' then
      if exists (
        select 1 from public.hub_task_events e
        where e.organization_id=p_org and e.task_id=p_task and e.actor_id=actor and e.action='create'
      ) then return p_task; end if;
      insert into public.hub_deliverables(organization_id,title,final_due_at)
        values(p_org,title,p_due) returning id into deliverable;
      insert into public.hub_tasks(id,organization_id,deliverable_id,assignee_id,title,brief,stage,due_at)
        values(p_task,p_org,deliverable,p_assignee,title,brief,'production',p_due);
      notice_kind := 'assigned';
    else
      if task.title=title and task.brief=brief and task.assignee_id=p_assignee and task.due_at=p_due then
        return p_task;
      end if;
      if (task.assignee_id<>p_assignee or task.due_at<>p_due) and reason is null then
        raise exception 'hub_edit_reason' using errcode='22023';
      end if;
      if length(reason)>500 then raise exception 'hub_edit_reason' using errcode='22023'; end if;
      update public.hub_tasks t set title=mutation.title,brief=mutation.brief,
        assignee_id=p_assignee,due_at=p_due,version=t.version+1 where t.id=p_task;
      update public.hub_deliverables d set title=mutation.title,final_due_at=p_due
        where d.id=task.deliverable_id and not exists (
          select 1 from public.hub_tasks other where other.deliverable_id=d.id and other.id<>p_task
        );
      notice_kind := case when task.assignee_id<>p_assignee then 'assigned' else 'updated' end;
    end if;
    notice_recipient := p_assignee;
    notice_title := title;
  elsif p_action='remind' then
    perform 1 from public.hub_memberships m
      where m.organization_id=p_org and m.user_id=task.assignee_id and m.is_active for share;
    if not found then raise exception 'hub_assignee' using errcode='22023'; end if;
    if exists (
      select 1 from public.hub_notifications n
      where n.task_id=p_task and n.recipient_id=task.assignee_id and n.kind='reminder'
        and n.created_at>now()-interval '1 minute'
    ) then raise exception 'hub_recent_reminder' using errcode='P0001'; end if;
    notice_kind := 'reminder';
    notice_recipient := task.assignee_id;
    notice_title := task.title;
  elsif p_action='cancel' then
    if reason is null or length(reason)>500 then raise exception 'hub_reason' using errcode='22023'; end if;
    update public.hub_tasks t set state='canceled',version=t.version+1 where t.id=p_task;
    notice_kind := 'canceled';
    notice_recipient := task.assignee_id;
    notice_title := task.title;
  elsif p_action='complete' then
    if task.stage <> 'production' then raise exception 'hub_invalid_stage' using errcode='22023'; end if;
    update public.hub_tasks t set state='done',version=t.version+1 where t.id=p_task;
  end if;

  if notice_kind is not null then
    insert into public.hub_notifications(organization_id,recipient_id,task_id,kind,task_title)
      values(p_org,notice_recipient,p_task,notice_kind,notice_title);
  end if;
  insert into public.hub_task_events(organization_id,actor_id,task_id,action,reason)
    values(p_org,actor,p_task,p_action,case when p_action in ('cancel','edit') then reason else null end);
  return p_task;
end;
$$;

create function public.hub_change_task(
  p_org uuid, p_action text, p_task uuid, p_version integer default null,
  p_title text default null, p_brief text default null, p_assignee uuid default null,
  p_due timestamptz default null, p_reason text default null
) returns uuid
language sql security invoker set search_path = ''
as $$ select hub_internal.change_task(p_org,p_action,p_task,p_version,p_title,p_brief,p_assignee,p_due,p_reason); $$;

revoke all on function hub_internal.active_assignees(uuid), public.hub_active_assignees(uuid),
  hub_internal.change_task(uuid,text,uuid,integer,text,text,uuid,timestamptz,text),
  public.hub_change_task(uuid,text,uuid,integer,text,text,uuid,timestamptz,text) from public, anon, authenticated;
grant execute on function hub_internal.active_assignees(uuid), public.hub_active_assignees(uuid),
  hub_internal.change_task(uuid,text,uuid,integer,text,text,uuid,timestamptz,text),
  public.hub_change_task(uuid,text,uuid,integer,text,text,uuid,timestamptz,text) to authenticated;
