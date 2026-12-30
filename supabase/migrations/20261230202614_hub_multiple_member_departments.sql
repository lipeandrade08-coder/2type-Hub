create table hub_internal.member_departments (
  organization_id uuid not null,
  user_id uuid not null,
  department_id uuid not null,
  primary key (organization_id,user_id,department_id),
  foreign key (organization_id,user_id) references public.hub_memberships(organization_id,user_id) on delete cascade,
  foreign key (organization_id,department_id) references public.hub_departments(organization_id,id)
);
create index hub_member_departments_sector_idx on hub_internal.member_departments(organization_id,department_id,user_id);
alter table hub_internal.member_departments enable row level security;
revoke all on hub_internal.member_departments from public,anon,authenticated;
insert into hub_internal.member_departments(organization_id,user_id,department_id)
select organization_id,user_id,department_id from public.hub_memberships where department_id is not null;

alter table public.hub_tasks add column work_department_id uuid,
  add constraint hub_tasks_work_department_fkey foreign key (organization_id,work_department_id) references public.hub_departments(organization_id,id),
  add column resource_links jsonb not null default '[]'::jsonb;
create index hub_tasks_work_department_idx on public.hub_tasks(organization_id,work_department_id,assignee_id)
  where work_department_id is not null;

create policy "assignees read the sector of their task" on public.hub_departments for select to authenticated
using (exists (
  select 1 from public.hub_tasks t
  where t.organization_id=hub_departments.organization_id and t.work_department_id=hub_departments.id
    and t.assignee_id=(select auth.uid())
));

create function hub_internal.assign_departments(p_org uuid,p_member uuid,p_departments uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare
  sectors uuid[];
begin
  if not exists(select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.role='owner' and m.is_active)
    then raise exception 'hub_forbidden' using errcode='42501'; end if;
  perform 1 from public.hub_memberships m where m.organization_id=p_org and m.user_id=p_member and m.is_active for update;
  if not found then raise exception 'hub_unavailable' using errcode='P0002'; end if;
  if p_departments is null or exists (
    select 1 from unnest(p_departments) s(id) where not exists (
      select 1 from public.hub_departments d where d.organization_id=p_org and d.id=s.id
    )
  ) then raise exception 'hub_invalid_sector' using errcode='22023'; end if;
  select array(select distinct s.id from unnest(p_departments) s(id) order by s.id) into sectors;
  delete from hub_internal.member_departments m
    where m.organization_id=p_org and m.user_id=p_member and not (m.department_id=any(sectors));
  insert into hub_internal.member_departments(organization_id,user_id,department_id)
    select p_org,p_member,s.id from unnest(sectors) s(id) on conflict do nothing;
  -- Preserve the implicit reporting sector for members with only one sector.
  update public.hub_memberships m set department_id=case when cardinality(sectors)=1 then sectors[1] end
    where m.organization_id=p_org and m.user_id=p_member;
end;
$$;

create or replace function hub_internal.assign_department(p_org uuid,p_member uuid,p_department uuid)
returns void language sql security definer set search_path='' as $$
  select hub_internal.assign_departments(p_org,p_member,array_remove(array[p_department],null));
$$;

create function hub_internal.team_sectors(p_org uuid,p_avatars boolean default false)
returns table(user_id uuid,display_name text,role text,is_active boolean,sectors jsonb,avatar text)
language sql stable security definer set search_path='' as $$
  select m.user_id,m.display_name,m.role,m.is_active,coalesce((
    select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name,d.id)
    from hub_internal.member_departments md
    join public.hub_departments d on d.organization_id=md.organization_id and d.id=md.department_id
    where md.organization_id=p_org and md.user_id=m.user_id
  ),'[]'::jsonb),profile.avatar
  from hub_internal.team_directory(p_org) m
  left join public.hub_contact_preferences profile on p_avatars and profile.user_id=m.user_id;
$$;

create function public.hub_assign_departments(p_org uuid,p_member uuid,p_departments uuid[])
returns void language sql security invoker set search_path='' as $$select hub_internal.assign_departments(p_org,p_member,p_departments)$$;
create function public.hub_team_sectors(p_org uuid,p_avatars boolean default false)
returns table(user_id uuid,display_name text,role text,is_active boolean,sectors jsonb,avatar text)
language sql stable security invoker set search_path='' as $$select * from hub_internal.team_sectors(p_org,p_avatars)$$;
revoke all on function hub_internal.assign_departments(uuid,uuid,uuid[]),public.hub_assign_departments(uuid,uuid,uuid[]),
  hub_internal.team_sectors(uuid,boolean),public.hub_team_sectors(uuid,boolean) from public,anon,authenticated;
grant execute on function hub_internal.assign_departments(uuid,uuid,uuid[]),public.hub_assign_departments(uuid,uuid,uuid[]),
  hub_internal.team_sectors(uuid,boolean),public.hub_team_sectors(uuid,boolean) to authenticated;

create or replace function hub_internal.capture_task_department()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.state='open' and old.assignee_id is distinct from new.assignee_id then
    new.started_at := null;
  end if;
  if old.state is distinct from new.state then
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
create or replace function hub_internal.start_task(p_org uuid,p_task uuid,p_version integer)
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
    values(p_org,actor,p_task,'start',coalesce(task.work_department_id,sector));
end;
$$;

create or replace function hub_internal.report_counts(
  p_org uuid,p_week_start timestamptz,p_week_end timestamptz,p_user uuid,p_sector uuid,p_by_sector boolean
) returns jsonb language sql stable set search_path='' as $$
  with scoped as (
    select t.*,m.is_active,p.published_at
    from public.hub_tasks t
    join public.hub_memberships m on m.organization_id=t.organization_id and m.user_id=t.assignee_id
    left join public.hub_marketing_posts p on p.organization_id=t.organization_id and p.task_id=t.id
    where t.organization_id=p_org and (p_user is null or t.assignee_id=p_user)
      and (not p_by_sector or
        (case when t.state='open' then coalesce(t.work_department_id,m.department_id) else t.closed_department_id end) is not distinct from p_sector)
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
create or replace function hub_internal.weekly_report(p_org uuid,p_week date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  member public.hub_memberships%rowtype;
  week_start timestamptz;
  week_end timestamptz;
  personal jsonb;
  own_sectors jsonb;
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
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,
    'counts',hub_internal.report_counts(p_org,week_start,week_end,null,d.id,true)) order by d.name,d.id),'[]'::jsonb)
  into own_sectors
  from hub_internal.member_departments md join public.hub_departments d
    on d.organization_id=md.organization_id and d.id=md.department_id
  where md.organization_id=p_org and md.user_id=actor;
  if member.role<>'owner' then
    return jsonb_build_object('personal',personal,'ownSector',own_sectors->0,'ownSectors',own_sectors);
  end if;

  select jsonb_build_object(
    'active', count(*) filter(where m.is_active),
    'collaborators', count(*) filter(where m.is_active and m.role='collaborator'),
    'owners', count(*) filter(where m.is_active and m.role='owner'),
    'inactive', count(*) filter(where not m.is_active)
  ) into count_people from public.hub_memberships m where m.organization_id=p_org;
  company := hub_internal.report_counts(p_org,week_start,week_end,null,null,false);

  select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.display_name,'role',m.role,'active',m.is_active,
    'department',nullif(sector_names.names,''),'counts',hub_internal.report_counts(p_org,week_start,week_end,m.user_id,null,false))
    order by m.is_active desc,m.display_name,m.user_id),'[]'::jsonb) into people
  from public.hub_memberships m cross join lateral (
    select string_agg(d.name,', ' order by d.name,d.id) as names
    from hub_internal.member_departments md join public.hub_departments d
      on d.organization_id=md.organization_id and d.id=md.department_id
    where md.organization_id=m.organization_id and md.user_id=m.user_id
  ) sector_names
  where m.organization_id=p_org;

  select coalesce(jsonb_agg(jsonb_build_object('id',grouped.id,'name',grouped.name,'people',grouped.headcount,
    'counts',hub_internal.report_counts(p_org,week_start,week_end,null,grouped.id,true))
    order by grouped.id is null,grouped.name),'[]'::jsonb) into departments
  from (
    select d.id,d.name,count(m.user_id) filter(where m.is_active) as headcount
    from public.hub_departments d
    left join hub_internal.member_departments md on md.organization_id=d.organization_id and md.department_id=d.id
    left join public.hub_memberships m on m.organization_id=md.organization_id and m.user_id=md.user_id
    where d.organization_id=p_org group by d.id,d.name
    union all
    select null,'Sem setor',count(*) filter(where m.is_active)
    from public.hub_memberships m where m.organization_id=p_org and not exists (select 1 from hub_internal.member_departments md
      where md.organization_id=m.organization_id and md.user_id=m.user_id)
  ) grouped;

  return jsonb_build_object('personal',personal,'ownSector',own_sectors->0,'ownSectors',own_sectors,'company',company,
    'team',count_people,'people',people,'departments',departments);
end;
$$;


create function hub_internal.change_task_details(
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

create or replace function hub_internal.change_task(
  p_org uuid,p_action text,p_task uuid,p_version integer,p_title text,p_brief text,p_assignee uuid,p_due timestamptz,p_reason text
) returns uuid language sql security definer set search_path='' as $$
  select hub_internal.change_task_details(p_org,p_action,p_task,p_version,p_title,p_brief,p_assignee,p_due,p_reason,null,null);
$$;

create function public.hub_save_task_details(
  p_org uuid,p_action text,p_task uuid,p_version integer,p_title text,p_brief text,p_assignee uuid,p_due timestamptz,
  p_reason text,p_sector uuid,p_links jsonb
) returns uuid language sql security invoker set search_path='' as $$
  select hub_internal.change_task_details(p_org,p_action,p_task,p_version,p_title,p_brief,p_assignee,p_due,p_reason,p_sector,p_links);
$$;
revoke all on function hub_internal.change_task_details(uuid,text,uuid,integer,text,text,uuid,timestamptz,text,uuid,jsonb),
  public.hub_save_task_details(uuid,text,uuid,integer,text,text,uuid,timestamptz,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function hub_internal.change_task_details(uuid,text,uuid,integer,text,text,uuid,timestamptz,text,uuid,jsonb),
  public.hub_save_task_details(uuid,text,uuid,integer,text,text,uuid,timestamptz,text,uuid,jsonb) to authenticated;
