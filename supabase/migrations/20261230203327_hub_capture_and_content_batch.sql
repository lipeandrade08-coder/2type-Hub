create table public.hub_captures (
  task_id uuid primary key,
  organization_id uuid not null,
  client_id uuid not null,
  starts_at timestamptz not null check(isfinite(starts_at)),
  ends_at timestamptz not null check(isfinite(ends_at) and ends_at>starts_at and ends_at-starts_at<=interval '24 hours'),
  location text not null default '' check(length(location)<=240),
  meeting_url text check(length(meeting_url)<=2048 and meeting_url ~ '^https?://[^/@?#[:space:]]+([/?#]|$)'
    and meeting_url !~ '[[:space:][:cntrl:]]' and strpos(meeting_url,chr(92))=0),
  version integer not null default 1,
  foreign key (organization_id,task_id) references public.hub_tasks(organization_id,id),
  foreign key (organization_id,client_id) references public.hub_marketing_clients(organization_id,id)
);
create index hub_captures_agenda_idx on public.hub_captures(organization_id,starts_at,task_id);
create index hub_captures_client_idx on public.hub_captures(organization_id,client_id,starts_at);
alter table public.hub_captures enable row level security;
revoke all on public.hub_captures from public,anon,authenticated;
grant select on public.hub_captures to authenticated;
create policy "members see captures for visible tasks" on public.hub_captures for select to authenticated
using (exists (select 1 from public.hub_tasks t where t.organization_id=hub_captures.organization_id and t.id=hub_captures.task_id));
create policy "assignees see their capture client name" on public.hub_marketing_clients for select to authenticated
using (exists (select 1 from public.hub_captures c
  where c.organization_id=hub_marketing_clients.organization_id and c.client_id=hub_marketing_clients.id));

create function hub_internal.save_capture(
  p_org uuid,p_task uuid,p_version integer,p_task_version integer,p_client uuid,p_assignee uuid,p_sector uuid,
  p_title text,p_brief text,p_start timestamptz,p_end timestamptz,p_location text,p_url text,p_reason text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  task public.hub_tasks%rowtype;
  capture public.hub_captures%rowtype;
  location_text text := coalesce(btrim(p_location),'');
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.role='owner' and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
    or p_end<=p_start or p_end-p_start>interval '24 hours' or length(location_text)>240
    then raise exception 'hub_invalid_capture' using errcode='22023'; end if;
  if not exists (select 1 from public.hub_marketing_clients c where c.organization_id=p_org and c.id=p_client)
    then raise exception 'hub_client' using errcode='22023'; end if;

  if p_version is null then
    if exists(select 1 from public.hub_captures c join public.hub_task_events e on e.task_id=c.task_id
      where c.organization_id=p_org and c.task_id=p_task and e.actor_id=actor and e.action='create')
      then return p_task; end if;
    if exists (select 1 from public.hub_tasks t where t.id=p_task)
      then raise exception 'hub_stale' using errcode='40001'; end if;
    perform hub_internal.change_task_details(p_org,'create',p_task,null,p_title,p_brief,p_assignee,p_end,null,p_sector,'[]'::jsonb);
    insert into public.hub_captures(organization_id,task_id,client_id,starts_at,ends_at,location,meeting_url)
      values(p_org,p_task,p_client,p_start,p_end,location_text,p_url);
  else
    select t.* into task from public.hub_tasks t where t.organization_id=p_org and t.id=p_task for update;
    if not found or task.state<>'open' or task.version is distinct from p_task_version
      then raise exception 'hub_stale' using errcode='40001'; end if;
    select c.* into capture from public.hub_captures c where c.organization_id=p_org and c.task_id=p_task for update;
    if not found or capture.version is distinct from p_version then raise exception 'hub_stale' using errcode='40001'; end if;
    if (capture.starts_at is distinct from p_start or capture.ends_at is distinct from p_end or task.assignee_id is distinct from p_assignee)
        and nullif(btrim(p_reason),'') is null then raise exception 'hub_edit_reason' using errcode='22023'; end if;
    perform hub_internal.change_task_details(p_org,'edit',p_task,p_task_version,p_title,p_brief,p_assignee,
      p_end,p_reason,p_sector,task.resource_links);
    if (capture.client_id,capture.starts_at,capture.ends_at,capture.location,capture.meeting_url)
        is distinct from (p_client,p_start,p_end,location_text,p_url) then
      update public.hub_captures c set client_id=p_client,starts_at=p_start,ends_at=p_end,
        location=location_text,meeting_url=p_url,version=c.version+1 where c.task_id=p_task;
      -- Changes confined to the appointment still reach the responsible person.
      if exists (select 1 from public.hub_tasks t where t.id=p_task and t.version=p_task_version) then
        update public.hub_tasks t set version=t.version+1 where t.id=p_task;
        insert into public.hub_task_events(organization_id,actor_id,task_id,action,reason)
          values(p_org,actor,p_task,'edit',nullif(btrim(p_reason),''));
        insert into public.hub_notifications(organization_id,recipient_id,task_id,kind,task_title)
          values(p_org,p_assignee,p_task,'updated',task.title);
      end if;
    end if;
  end if;
  return p_task;
end;
$$;

create function public.hub_save_capture(
  p_org uuid,p_task uuid,p_version integer,p_task_version integer,p_client uuid,p_assignee uuid,p_sector uuid,
  p_title text,p_brief text,p_start timestamptz,p_end timestamptz,p_location text,p_url text,p_reason text
) returns uuid language sql security invoker set search_path='' as $$
  select hub_internal.save_capture(p_org,p_task,p_version,p_task_version,p_client,p_assignee,p_sector,
    p_title,p_brief,p_start,p_end,p_location,p_url,p_reason)
$$;
revoke all on function hub_internal.save_capture(uuid,uuid,integer,integer,uuid,uuid,uuid,text,text,timestamptz,timestamptz,text,text,text),
  public.hub_save_capture(uuid,uuid,integer,integer,uuid,uuid,uuid,text,text,timestamptz,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function hub_internal.save_capture(uuid,uuid,integer,integer,uuid,uuid,uuid,text,text,timestamptz,timestamptz,text,text,text),
  public.hub_save_capture(uuid,uuid,integer,integer,uuid,uuid,uuid,text,text,timestamptz,timestamptz,text,text,text) to authenticated;

alter table public.hub_marketing_posts add column batch_id uuid;
create unique index hub_marketing_posts_batch_date_idx on public.hub_marketing_posts(organization_id,batch_id,publish_at)
  where batch_id is not null;

create function hub_internal.schedule_content_weekdays(
  p_org uuid,p_batch uuid,p_client uuid,p_format text,p_month date,p_slots jsonb,p_title text,p_brief text,p_assignee uuid,p_lead integer
) returns integer language plpgsql security definer set search_path='' as $$
declare
  occurrence record;
  new_task uuid;
  result integer := 0;
begin
  perform 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.role='owner' and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_batch is null or p_month is null or p_month<date '2000-01-01' or p_month>date '2099-12-01'
    or extract(day from p_month)<>1 or p_lead is null or p_lead not between 0 and 30
    or jsonb_typeof(p_slots) is distinct from 'object' then raise exception 'hub_invalid_batch' using errcode='22023'; end if;
  if p_slots='{}'::jsonb or exists (select 1 from jsonb_each_text(p_slots) s(day,time)
    where s.day !~ '^[1-7]$' or s.time is null or s.time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    then raise exception 'hub_invalid_batch' using errcode='22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text||p_batch::text,0));
  select count(*)::integer into result from public.hub_marketing_posts p where p.organization_id=p_org and p.batch_id=p_batch;
  if result>0 then return result; end if;
  for occurrence in
    select local_at at time zone 'America/Sao_Paulo' as publish_at,
      (local_at-make_interval(days=>p_lead)) at time zone 'America/Sao_Paulo' as production_due
    from (
      select d.calendar_day::date + s.time::time as local_at
      from generate_series(p_month::timestamp,(p_month+interval '1 month')::timestamp-interval '1 day',interval '1 day') d(calendar_day)
      join jsonb_each_text(p_slots) s(day,time) on s.day::integer=extract(isodow from d.calendar_day)
      order by d.calendar_day
    ) slots
  loop
    new_task := gen_random_uuid();
    perform hub_internal.change_marketing_post(p_org,'create',new_task,null,p_client,p_format,
      occurrence.publish_at,p_title,p_brief,p_assignee,occurrence.production_due);
    update public.hub_marketing_posts p set batch_id=p_batch where p.task_id=new_task;
    result := result+1;
  end loop;
  return result;
end;
$$;

create function public.hub_schedule_content_weekdays(
  p_org uuid,p_batch uuid,p_client uuid,p_format text,p_month date,p_slots jsonb,p_title text,p_brief text,p_assignee uuid,p_lead integer
) returns integer language sql security invoker set search_path='' as $$
  select hub_internal.schedule_content_weekdays(p_org,p_batch,p_client,p_format,p_month,p_slots,p_title,p_brief,p_assignee,p_lead)
$$;
revoke all on function hub_internal.schedule_content_weekdays(uuid,uuid,uuid,text,date,jsonb,text,text,uuid,integer),
  public.hub_schedule_content_weekdays(uuid,uuid,uuid,text,date,jsonb,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function hub_internal.schedule_content_weekdays(uuid,uuid,uuid,text,date,jsonb,text,text,uuid,integer),
  public.hub_schedule_content_weekdays(uuid,uuid,uuid,text,date,jsonb,text,text,uuid,integer) to authenticated;
