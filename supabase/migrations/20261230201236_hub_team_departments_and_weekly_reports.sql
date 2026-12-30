create table public.hub_departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.hub_organizations(id),
  name text not null check(length(btrim(name)) between 1 and 80),
  description text not null default '' check(length(description)<=240),
  unique(organization_id,id)
);
create unique index hub_departments_name_idx on public.hub_departments(organization_id,lower(btrim(name)));

alter table public.hub_memberships add column department_id uuid,
  add foreign key(organization_id,department_id) references public.hub_departments(organization_id,id);
alter table public.hub_tasks add column started_at timestamptz, add column closed_department_id uuid,
  add foreign key(organization_id,closed_department_id) references public.hub_departments(organization_id,id);
alter table public.hub_task_events add column department_id uuid,
  add foreign key(organization_id,department_id) references public.hub_departments(organization_id,id);
alter table public.hub_task_events drop constraint hub_task_events_action_check,
  add constraint hub_task_events_action_check check(action in ('start','create','edit','remind','complete','cancel'));
create index hub_task_events_starts_idx on public.hub_task_events(organization_id,created_at,actor_id) where action='start';

alter table public.hub_departments enable row level security;
revoke all on public.hub_departments from public,anon,authenticated;
grant select on public.hub_departments to authenticated;
grant insert(organization_id,name,description),update(name,description) on public.hub_departments to authenticated;
create policy "owners manage department settings" on public.hub_departments for all to authenticated
using (exists(select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_departments.organization_id and m.role='owner'))
with check (exists(select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_departments.organization_id and m.role='owner'));

create function hub_internal.assign_department(p_org uuid,p_member uuid,p_department uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.role='owner' and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_department is not null and not exists(select 1 from public.hub_departments d where d.organization_id=p_org and d.id=p_department)
    then raise exception 'hub_unavailable' using errcode='P0002'; end if;
  update public.hub_memberships m set department_id=p_department
    where m.organization_id=p_org and m.user_id=p_member and m.is_active;
  if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
end;
$$;

create function hub_internal.team_directory(p_org uuid)
returns table(user_id uuid,display_name text,role text,is_active boolean,department_id uuid,department_name text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.role='owner' and m.is_active)
    then raise exception 'hub_forbidden' using errcode='42501'; end if;
  return query select m.user_id,m.display_name,m.role,m.is_active,m.department_id,d.name
    from public.hub_memberships m left join public.hub_departments d on d.organization_id=m.organization_id and d.id=m.department_id
    where m.organization_id=p_org order by m.is_active desc,m.display_name,m.user_id;
end;
$$;

create function hub_internal.capture_task_department()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.state='open' and old.assignee_id is distinct from new.assignee_id then
    new.started_at := null;
  end if;
  if old.state is distinct from new.state then
    if new.state in ('done','canceled') then
      select m.department_id into new.closed_department_id from public.hub_memberships m
        where m.organization_id=new.organization_id and m.user_id=new.assignee_id;
    else
      new.closed_department_id := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function hub_internal.capture_task_department() from public,anon,authenticated;
create trigger hub_capture_task_department before update of assignee_id,state on public.hub_tasks
  for each row execute function hub_internal.capture_task_department();

create function hub_internal.start_task(p_org uuid,p_task uuid,p_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  sector uuid;
  task public.hub_tasks%rowtype;
begin
  select m.department_id into sector from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  select * into task from public.hub_tasks t
    where t.organization_id=p_org and t.id=p_task and t.assignee_id=actor for update;
  if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
  if task.state<>'open' or task.version is distinct from p_version then raise exception 'hub_stale' using errcode='40001'; end if;
  if task.started_at is not null then return; end if;
  update public.hub_tasks t set started_at=now(),version=t.version+1 where t.id=p_task;
  insert into public.hub_task_events(organization_id,actor_id,task_id,action,department_id)
    values(p_org,actor,p_task,'start',sector);
end;
$$;

create function hub_internal.report_counts(
  p_org uuid,p_week_start timestamptz,p_week_end timestamptz,p_user uuid,p_sector uuid,p_by_sector boolean
) returns jsonb language sql stable set search_path='' as $$
  with scoped as (
    select t.*,m.is_active,p.published_at
    from public.hub_tasks t
    join public.hub_memberships m on m.organization_id=t.organization_id and m.user_id=t.assignee_id
    left join public.hub_marketing_posts p on p.organization_id=t.organization_id and p.task_id=t.id
    where t.organization_id=p_org and (p_user is null or t.assignee_id=p_user)
      and (not p_by_sector or
        (case when t.state='open' then m.department_id else t.closed_department_id end) is not distinct from p_sector)
  ), started as (
    select count(distinct e.task_id) as n from public.hub_task_events e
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
revoke all on function hub_internal.report_counts(uuid,timestamptz,timestamptz,uuid,uuid,boolean) from public,anon,authenticated;

create function hub_internal.weekly_report(p_org uuid,p_week date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  member public.hub_memberships%rowtype;
  week_start timestamptz;
  week_end timestamptz;
  personal jsonb;
  own_sector jsonb;
  people jsonb;
  departments jsonb;
  company jsonb;
  count_people jsonb;
begin
  select m.* into member from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.is_active;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_week is null or p_week<date '2000-01-01' or p_week>date '2099-12-31' or extract(isodow from p_week)<>1
    then raise exception 'hub_invalid_week' using errcode='22023'; end if;
  week_start := p_week::timestamp at time zone 'America/Sao_Paulo';
  week_end := (p_week+7)::timestamp at time zone 'America/Sao_Paulo';
  personal := hub_internal.report_counts(p_org,week_start,week_end,actor,null,false);
  if member.department_id is not null then
    own_sector := (select jsonb_build_object('name',d.name,'counts',hub_internal.report_counts(p_org,week_start,week_end,null,d.id,true))
      from public.hub_departments d where d.organization_id=p_org and d.id=member.department_id);
  end if;
  if member.role<>'owner' then
    return jsonb_build_object('personal',personal,'ownSector',own_sector);
  end if;

  select jsonb_build_object(
    'active', count(*) filter(where m.is_active),
    'collaborators', count(*) filter(where m.is_active and m.role='collaborator'),
    'owners', count(*) filter(where m.is_active and m.role='owner'),
    'inactive', count(*) filter(where not m.is_active)
  ) into count_people from public.hub_memberships m where m.organization_id=p_org;
  company := hub_internal.report_counts(p_org,week_start,week_end,null,null,false);

  select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.display_name,'role',m.role,'active',m.is_active,
    'department',d.name,'counts',hub_internal.report_counts(p_org,week_start,week_end,m.user_id,null,false))
    order by m.is_active desc,m.display_name,m.user_id),'[]'::jsonb) into people
  from public.hub_memberships m left join public.hub_departments d on d.organization_id=m.organization_id and d.id=m.department_id
  where m.organization_id=p_org;

  select coalesce(jsonb_agg(jsonb_build_object('id',grouped.id,'name',grouped.name,'people',grouped.headcount,
    'counts',hub_internal.report_counts(p_org,week_start,week_end,null,grouped.id,true))
    order by grouped.id is null,grouped.name),'[]'::jsonb) into departments
  from (
    select d.id,d.name,count(m.user_id) filter(where m.is_active) as headcount
    from public.hub_departments d left join public.hub_memberships m on m.organization_id=d.organization_id and m.department_id=d.id
    where d.organization_id=p_org group by d.id,d.name
    union all
    select null,'Sem setor',count(*) filter(where m.is_active)
    from public.hub_memberships m where m.organization_id=p_org and m.department_id is null
  ) grouped;

  return jsonb_build_object('personal',personal,'ownSector',own_sector,'company',company,
    'team',count_people,'people',people,'departments',departments);
end;
$$;

create function public.hub_assign_department(p_org uuid,p_member uuid,p_department uuid)
returns void language sql security invoker set search_path='' as $$select hub_internal.assign_department(p_org,p_member,p_department)$$;
create function public.hub_team_directory(p_org uuid)
returns table(user_id uuid,display_name text,role text,is_active boolean,department_id uuid,department_name text)
language sql stable security invoker set search_path='' as $$select * from hub_internal.team_directory(p_org)$$;
create function public.hub_start_task(p_org uuid,p_task uuid,p_version integer)
returns void language sql security invoker set search_path='' as $$select hub_internal.start_task(p_org,p_task,p_version)$$;
create function public.hub_weekly_report(p_org uuid,p_week date)
returns jsonb language sql stable security invoker set search_path='' as $$select hub_internal.weekly_report(p_org,p_week)$$;
revoke all on function hub_internal.assign_department(uuid,uuid,uuid),public.hub_assign_department(uuid,uuid,uuid),
  hub_internal.team_directory(uuid),public.hub_team_directory(uuid),hub_internal.start_task(uuid,uuid,integer),public.hub_start_task(uuid,uuid,integer),
  hub_internal.weekly_report(uuid,date),public.hub_weekly_report(uuid,date) from public,anon,authenticated;
grant execute on function hub_internal.assign_department(uuid,uuid,uuid),public.hub_assign_department(uuid,uuid,uuid),
  hub_internal.team_directory(uuid),public.hub_team_directory(uuid),hub_internal.start_task(uuid,uuid,integer),public.hub_start_task(uuid,uuid,integer),
  hub_internal.weekly_report(uuid,date),public.hub_weekly_report(uuid,date) to authenticated;
