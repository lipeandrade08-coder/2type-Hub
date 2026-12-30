alter table public.hub_tasks drop constraint hub_tasks_state_check,
  add constraint hub_tasks_state_check check(state in ('open','done','canceled','deleted'));
alter table public.hub_task_events drop constraint hub_task_events_action_check,
  add constraint hub_task_events_action_check check(action in ('start','create','edit','remind','complete','cancel','delete'));

create policy "deleted tasks are hidden" on public.hub_tasks as restrictive for select to authenticated
using (state <> 'deleted');

create function hub_internal.notice_has_visible_task(p_notice uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.hub_notifications n
    join public.hub_tasks t on t.organization_id=n.organization_id and t.id=n.task_id
    where n.id=p_notice and n.recipient_id=(select auth.uid()) and t.state<>'deleted'
  )
$$;
revoke all on function hub_internal.notice_has_visible_task(uuid) from public,anon,authenticated;
grant execute on function hub_internal.notice_has_visible_task(uuid) to authenticated;
create policy "hide notices for deleted tasks" on public.hub_notifications as restrictive for select to authenticated
using (hub_internal.notice_has_visible_task(id));

create or replace function hub_internal.record_task_closed_at()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.state <> 'deleted' then
    new.closed_at := case when new.state in ('done','canceled') then now() else null end;
  end if;
  return new;
end;
$$;

create or replace function hub_internal.capture_task_department()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.state='open' and old.assignee_id is distinct from new.assignee_id then
    new.started_at := null;
  end if;
  if old.state is distinct from new.state and new.state <> 'deleted' then
    if new.state in ('done','canceled') then
      select coalesce(new.work_department_id,m.department_id) into new.closed_department_id from public.hub_memberships m
        where m.organization_id=new.organization_id and m.user_id=new.assignee_id;
    else
      new.closed_department_id := null;
    end if;
  end if;
  return new;
end;
$$;
create function hub_internal.delete_task(p_org uuid,p_task uuid,p_version integer,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  task public.hub_tasks%rowtype;
  reason text := nullif(btrim(p_reason),'');
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.role='owner' and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if reason is null or length(reason)>500 then raise exception 'hub_delete_reason' using errcode='22023'; end if;
  select t.* into task from public.hub_tasks t where t.organization_id=p_org and t.id=p_task for update;
  if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
  if task.state='deleted' then return; end if;
  if task.version is distinct from p_version then raise exception 'hub_stale' using errcode='40001'; end if;
  update public.hub_tasks t set state='deleted',version=t.version+1 where t.id=p_task;
  insert into public.hub_task_events(organization_id,actor_id,task_id,action,reason) values(p_org,actor,p_task,'delete',reason);
end;
$$;

create function public.hub_delete_task(p_org uuid,p_task uuid,p_version integer,p_reason text)
returns void language sql security invoker set search_path='' as $$
  select hub_internal.delete_task(p_org,p_task,p_version,p_reason)
$$;
revoke all on function hub_internal.delete_task(uuid,uuid,integer,text),public.hub_delete_task(uuid,uuid,integer,text)
  from public,anon,authenticated;
grant execute on function hub_internal.delete_task(uuid,uuid,integer,text),public.hub_delete_task(uuid,uuid,integer,text)
  to authenticated;

create or replace function hub_internal.report_counts(
  p_org uuid,p_week_start timestamptz,p_week_end timestamptz,p_user uuid,p_sector uuid,p_by_sector boolean
) returns jsonb language sql stable set search_path='' as $$
  with scoped as (
    select t.*,m.is_active,p.published_at
    from public.hub_tasks t
    join public.hub_memberships m on m.organization_id=t.organization_id and m.user_id=t.assignee_id
    left join public.hub_marketing_posts p on p.organization_id=t.organization_id and p.task_id=t.id
    where t.organization_id=p_org and t.state<>'deleted' and (p_user is null or t.assignee_id=p_user)
      and (not p_by_sector or
        (case when t.state='open' then coalesce(t.work_department_id,m.department_id) else t.closed_department_id end) is not distinct from p_sector)
  ), started as (
    select count(distinct e.task_id) as n from public.hub_task_events e
    join public.hub_tasks t on t.organization_id=e.organization_id and t.id=e.task_id and t.state<>'deleted'
    where e.organization_id=p_org and e.action='start' and e.created_at>=p_week_start and e.created_at<p_week_end
      and (p_user is null or e.actor_id=p_user) and (not p_by_sector or e.department_id is not distinct from p_sector)
  )
  select jsonb_build_object(
    'started', (select n from started),
    'planned', count(*) filter(where state<>'canceled' and due_at>=p_week_start and due_at<p_week_end),
    'completed', count(*) filter(where state='done' and closed_at>=p_week_start and closed_at<p_week_end),
    'onTime', count(*) filter(where state='done' and closed_at>=p_week_start and closed_at<p_week_end and closed_at<=due_at),
    'lateCompleted', count(*) filter(where state='done' and closed_at>=p_week_start and closed_at<p_week_end and closed_at>due_at),
    'canceled', count(*) filter(where state='canceled' and closed_at>=p_week_start and closed_at<p_week_end),
    'publications', count(*) filter(where published_at>=p_week_start and published_at<p_week_end),
    'completedTotal', count(*) filter(where state='done'),
    'open', count(*) filter(where state='open'),
    'inProgress', count(*) filter(where state='open' and started_at is not null),
    'overdue', count(*) filter(where state='open' and due_at<now()),
    'peopleWorking', count(distinct assignee_id) filter(where state='open' and started_at is not null and is_active)
  ) from scoped;
$$;
create or replace function hub_internal.change_task_details(
  p_org uuid, p_action text, p_task uuid, p_version integer,
  p_title text, p_brief text, p_assignee uuid, p_due timestamptz, p_reason text, p_sector uuid, p_links jsonb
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
  sector uuid;
  links jsonb;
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
    if task.version is distinct from p_version or (task.state <> 'open' and not (
      p_action='cancel' and task.state='done' and exists (
        select 1 from public.hub_marketing_posts p where p.organization_id=p_org and p.task_id=p_task and p.published_at is null
      )
    )) then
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

    if p_links is not null then
      if jsonb_typeof(p_links)<>'array' then raise exception 'hub_invalid_links' using errcode='22023'; end if;
      if jsonb_array_length(p_links)>6 or exists (
        select 1 from jsonb_array_elements(p_links) item
        where jsonb_typeof(item->'label') is distinct from 'string' or jsonb_typeof(item->'url') is distinct from 'string'
          or length(btrim(item->>'label')) not between 1 and 80 or length(item->>'url')>2048
          or (item->>'url') !~ '^https?://[^/@?#[:space:]]+([/?#]|$)'
          or (item->>'url') ~ '[[:space:][:cntrl:]]' or strpos(item->>'url',chr(92))>0
      ) then raise exception 'hub_invalid_links' using errcode='22023'; end if;
      if p_sector is not null and not exists (
        select 1 from hub_internal.member_departments md
        where md.organization_id=p_org and md.user_id=p_assignee and md.department_id=p_sector
      ) and not (p_action='edit' and task.assignee_id=p_assignee and task.work_department_id is not distinct from p_sector)
        then raise exception 'hub_invalid_sector' using errcode='22023'; end if;
      sector := p_sector;
      links := p_links;
    else
      sector := case when task.assignee_id=p_assignee then task.work_department_id end;
      links := coalesce(task.resource_links,'[]'::jsonb);
    end if;

    if p_action='create' then
      if exists (
        select 1 from public.hub_task_events e
        where e.organization_id=p_org and e.task_id=p_task and e.actor_id=actor and e.action='create'
      ) then return p_task; end if;
      insert into public.hub_deliverables(organization_id,title,final_due_at)
        values(p_org,title,p_due) returning id into deliverable;
      insert into public.hub_tasks(id,organization_id,deliverable_id,assignee_id,title,brief,stage,due_at,work_department_id,resource_links)
        values(p_task,p_org,deliverable,p_assignee,title,brief,'production',p_due,sector,links);
      notice_kind := 'assigned';
    else
      if task.title=title and task.brief=brief and task.assignee_id=p_assignee and task.due_at=p_due
        and task.work_department_id is not distinct from sector and task.resource_links=links then
        return p_task;
      end if;
      if (task.assignee_id<>p_assignee or task.due_at<>p_due) and reason is null then
        raise exception 'hub_edit_reason' using errcode='22023';
      end if;
      if length(reason)>500 then raise exception 'hub_edit_reason' using errcode='22023'; end if;
      update public.hub_tasks t set title=mutation.title,brief=mutation.brief,
        assignee_id=p_assignee,due_at=p_due,work_department_id=sector,resource_links=links,version=t.version+1 where t.id=p_task;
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

create or replace function hub_internal.change_marketing_post(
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
    if post.version is distinct from p_version or post.published_at is not null or task.state in ('canceled','deleted') then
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

create or replace function hub_internal.marketing_month(
  p_org uuid,p_client uuid,p_month date,p_confirm boolean
) returns table(rule_id uuid, local_day date, title text, format text, publish_at timestamptz,
  assignee_name text, outcome text, task_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  slot record;
  new_task uuid;
  previous_state text;
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.role='owner' and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_month is null or p_month<date '2000-01-01' or p_month>date '2099-12-01' or extract(day from p_month)<>1 then
    raise exception 'hub_invalid_month' using errcode='22023';
  end if;
  if not exists(select 1 from public.hub_marketing_clients c where c.organization_id=p_org and c.id=p_client)
    then raise exception 'hub_client' using errcode='22023'; end if;
  if p_confirm then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text||':'||p_client::text||':'||p_month::text,0));
  end if;

  for slot in
    select r.id,r.title,r.format,r.assignee_id,r.lead_days,r.local_time,d.day::date as day,
      m.display_name,m.is_active,
      ((d.day::date+r.local_time) at time zone 'America/Sao_Paulo') as scheduled
    from public.hub_marketing_rules r
    join public.hub_memberships m on m.organization_id=r.organization_id and m.user_id=r.assignee_id
    cross join generate_series(p_month::timestamp,p_month+interval '1 month'-interval '1 day',interval '1 day') d(day)
    where r.organization_id=p_org and r.client_id=p_client and r.active and extract(isodow from d.day)::smallint=any(r.weekdays)
    order by d.day,r.local_time,r.id
  loop
    rule_id := slot.id;
    local_day := slot.day;
    title := slot.title;
    format := slot.format;
    publish_at := slot.scheduled;
    assignee_name := slot.display_name;
    task_id := null;
    select p.task_id,t.state into task_id,previous_state
      from public.hub_marketing_posts p join public.hub_tasks t on t.id=p.task_id
      where p.organization_id=p_org and p.client_id=p_client and (
        (p.rule_id=slot.id and p.rule_day=slot.day) or
        (p.rule_id is null and p.publish_at=slot.scheduled and p.format=slot.format and lower(t.title)=lower(slot.title))
      ) order by (p.rule_id is not distinct from slot.id) desc,(t.state<>'deleted') desc,p.task_id limit 1;

    if task_id is not null then
      if previous_state='deleted' then
        outcome := 'deleted';
        task_id := null;
      else
        outcome := 'existing';
      end if;
    elsif not slot.is_active then
      outcome := 'inactive';
    elsif p_confirm then
      new_task := gen_random_uuid();
      perform hub_internal.change_marketing_post(p_org,'create',new_task,null,p_client,slot.format,slot.scheduled,
        slot.title,'',slot.assignee_id,((slot.day-slot.lead_days)+slot.local_time) at time zone 'America/Sao_Paulo');
      update public.hub_marketing_posts p set rule_id=slot.id,rule_day=slot.day where p.task_id=new_task;
      task_id := new_task;
      outcome := 'created';
    else
      outcome := 'planned';
    end if;
    return next;
  end loop;
end;
$$;
create index hub_task_events_deletions_idx on public.hub_task_events(organization_id,created_at desc,id)
  where action='delete';

create function hub_internal.task_deletions(p_org uuid,p_offset integer)
returns table(task_id uuid,title text,actor_name text,reason text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.role='owner' and m.is_active)
    then raise exception 'hub_forbidden' using errcode='42501'; end if;
  return query
    select t.id,t.title,m.display_name,e.reason,e.created_at
    from public.hub_task_events e
    join public.hub_tasks t on t.organization_id=e.organization_id and t.id=e.task_id
    join public.hub_memberships m on m.organization_id=e.organization_id and m.user_id=e.actor_id
    where e.organization_id=p_org and e.action='delete'
    order by e.created_at desc,e.id offset greatest(p_offset,0) limit 31;
end;
$$;

create function public.hub_task_deletions(p_org uuid,p_offset integer)
returns table(task_id uuid,title text,actor_name text,reason text,created_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from hub_internal.task_deletions(p_org,p_offset)
$$;
revoke all on function hub_internal.task_deletions(uuid,integer),public.hub_task_deletions(uuid,integer) from public,anon,authenticated;
grant execute on function hub_internal.task_deletions(uuid,integer),public.hub_task_deletions(uuid,integer) to authenticated;
