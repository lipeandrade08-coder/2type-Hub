alter table public.hub_tasks add column blocked_reason text
  check(blocked_reason is null or length(btrim(blocked_reason)) between 1 and 500);
alter table public.hub_task_events drop constraint hub_task_events_action_check,
  add constraint hub_task_events_action_check check(action in ('start','create','edit','remind','complete','cancel','delete',
    'block','unblock','flow_setup','submit','request_changes','approve','publish'));
alter table public.hub_notifications drop constraint hub_notifications_kind_check,
  add constraint hub_notifications_kind_check check(kind in ('assigned','updated','reminder','canceled','due_soon','overdue',
    'review_requested','changes_requested','publication_ready'));

create table hub_internal.review_flows (
  task_id uuid primary key,
  organization_id uuid not null,
  reviewer_id uuid not null,
  publisher_id uuid not null,
  review_due_at timestamptz not null check(isfinite(review_due_at)),
  phase text not null default 'production' check(phase in ('production','review','changes','approved','published')),
  round integer not null default 0 check(round>=0),
  publication_url text,
  foreign key (organization_id,task_id) references public.hub_tasks(organization_id,id),
  foreign key (organization_id,reviewer_id) references public.hub_memberships(organization_id,user_id),
  foreign key (organization_id,publisher_id) references public.hub_memberships(organization_id,user_id)
);
create table hub_internal.review_versions (
  task_id uuid not null references hub_internal.review_flows(task_id),
  round integer not null,
  drive_url text not null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  review_decision text check(review_decision in ('approve','request_changes')),
  note text,
  primary key(task_id,round)
);
create index hub_review_flows_org_idx on hub_internal.review_flows(organization_id,phase);
create index hub_review_versions_decided_idx on hub_internal.review_versions(reviewed_at,task_id) where reviewed_at is not null;
alter table hub_internal.review_flows enable row level security;
alter table hub_internal.review_versions enable row level security;
revoke all on hub_internal.review_flows,hub_internal.review_versions from public,anon,authenticated;

create function hub_internal.hub_review_participant(p_org uuid,p_task uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from hub_internal.review_flows f
    join public.hub_memberships m on m.organization_id=f.organization_id and m.user_id=(select auth.uid()) and m.is_active
    join public.hub_organizations o on o.id=m.organization_id and o.active
    where f.organization_id=p_org and f.task_id=p_task and m.user_id in (f.reviewer_id,f.publisher_id)
  )
$$;
revoke all on function hub_internal.hub_review_participant(uuid,uuid) from public,anon,authenticated;
grant execute on function hub_internal.hub_review_participant(uuid,uuid) to authenticated;
create policy "review and publication participants read tasks" on public.hub_tasks for select to authenticated
  using (hub_internal.hub_review_participant(organization_id,id));

create function hub_internal.guard_review_task()
returns trigger language plpgsql security definer set search_path='' as $$
declare flow hub_internal.review_flows%rowtype;
begin
  select f.* into flow from hub_internal.review_flows f where f.task_id=new.id;
  if not found then return new; end if;
  if new.state='done' and old.state<>'done' and flow.phase<>'approved' then
    raise exception 'hub_review_required' using errcode='22023';
  end if;
  if new.due_at>flow.review_due_at or new.assignee_id=flow.reviewer_id then
    raise exception 'hub_review_setup' using errcode='22023';
  end if;
  if new.assignee_id is distinct from old.assignee_id and flow.phase not in ('production','changes') then
    raise exception 'hub_review_phase' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger hub_guard_review_task before update of state,due_at,assignee_id on public.hub_tasks
  for each row execute function hub_internal.guard_review_task();

create function hub_internal.guard_review_publication()
returns trigger language plpgsql security definer set search_path='' as $$
declare flow hub_internal.review_flows%rowtype;
begin
  select f.* into flow from hub_internal.review_flows f where f.task_id=new.task_id;
  if not found then return new; end if;
  if new.publish_at<flow.review_due_at then raise exception 'hub_review_setup' using errcode='22023'; end if;
  if new.published_at is distinct from old.published_at and flow.phase<>'published' then
    raise exception 'hub_review_required' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger hub_guard_review_publication before update of publish_at,published_at on public.hub_marketing_posts
  for each row execute function hub_internal.guard_review_publication();
revoke all on function hub_internal.guard_review_task(),hub_internal.guard_review_publication() from public,anon,authenticated;

create function hub_internal.read_review(p_org uuid,p_task uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; result jsonb;
begin
  select m.role into actor_role from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
  where m.organization_id=p_org and m.user_id=actor and m.is_active;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  select jsonb_build_object('phase',f.phase,'review_due_at',f.review_due_at,'reviewer_id',f.reviewer_id,
    'reviewer_name',r.display_name,'publisher_id',f.publisher_id,'publisher_name',p.display_name,
    'publication_url',f.publication_url,'round',f.round,'versions',coalesce((
      select jsonb_agg(to_jsonb(v)-'task_id' order by v.round desc) from
      (select * from hub_internal.review_versions where task_id=t.id order by round desc limit 12) v
    ),'[]'::jsonb))
  into result
  from public.hub_tasks t join hub_internal.review_flows f on f.task_id=t.id
  join public.hub_memberships r on r.organization_id=p_org and r.user_id=f.reviewer_id
  join public.hub_memberships p on p.organization_id=p_org and p.user_id=f.publisher_id
  where t.organization_id=p_org and t.id=p_task and t.state<>'deleted'
    and (actor_role='owner' or actor in (t.assignee_id,f.reviewer_id,f.publisher_id));
  return result;
end;
$$;

create function hub_internal.change_workflow(p_org uuid,p_task uuid,p_version integer,p_action text,p_data jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); actor_role text;
  task public.hub_tasks%rowtype; post public.hub_marketing_posts%rowtype; flow hub_internal.review_flows%rowtype;
  reviewer uuid; publisher uuid; review_due timestamptz; next_recipient uuid; notice_kind text;
  reason_text text:=nullif(btrim(p_data->>'note'),''); link text:=p_data->>'url'; phase text; actionable uuid;
begin
  select m.role into actor_role from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
    where m.organization_id=p_org and m.user_id=actor and m.is_active for share of m,o;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  select t.* into task from public.hub_tasks t where t.organization_id=p_org and t.id=p_task for update;
  if not found or task.state in ('canceled','deleted') then raise exception 'hub_unavailable' using errcode='P0002'; end if;
  select f.* into flow from hub_internal.review_flows f where f.task_id=p_task;
  if actor_role<>'owner' and not (actor=task.assignee_id or coalesce(actor in (flow.reviewer_id,flow.publisher_id),false)) then
    raise exception 'hub_forbidden' using errcode='42501';
  end if;
  if task.version is distinct from p_version then raise exception 'hub_stale' using errcode='40001'; end if;
  if length(reason_text)>500 then raise exception 'hub_workflow_note' using errcode='22023'; end if;
  phase:=coalesce(flow.phase,'production');
  actionable:=case phase when 'review' then flow.reviewer_id when 'approved' then flow.publisher_id else task.assignee_id end;

  if p_action='setup' then
    if actor_role<>'owner' then raise exception 'hub_forbidden' using errcode='42501'; end if;
    select p.* into post from public.hub_marketing_posts p where p.task_id=p_task;
    if not found or post.published_at is not null or (flow.task_id is null and task.state<>'open') then
      raise exception 'hub_review_phase' using errcode='22023';
    end if;
    reviewer:=(p_data->>'reviewer')::uuid; publisher:=(p_data->>'publisher')::uuid; review_due:=(p_data->>'due')::timestamptz;
    if reviewer is null or publisher is null or reviewer=task.assignee_id or review_due is null or not isfinite(review_due)
      or review_due<task.due_at or review_due>post.publish_at then raise exception 'hub_review_setup' using errcode='22023'; end if;
    perform 1 from public.hub_memberships m where m.organization_id=p_org and m.user_id=reviewer and m.is_active for share;
    if not found then raise exception 'hub_review_setup' using errcode='22023'; end if;
    perform 1 from public.hub_memberships m where m.organization_id=p_org and m.user_id=publisher and m.is_active for share;
    if not found then raise exception 'hub_review_setup' using errcode='22023'; end if;
    insert into hub_internal.review_flows(task_id,organization_id,reviewer_id,publisher_id,review_due_at)
    values(p_task,p_org,reviewer,publisher,review_due)
    on conflict(task_id) do update set reviewer_id=excluded.reviewer_id,publisher_id=excluded.publisher_id,review_due_at=excluded.review_due_at;
    if phase='review' and reviewer is distinct from flow.reviewer_id then next_recipient:=reviewer; notice_kind:='review_requested';
    elsif phase='approved' and publisher is distinct from flow.publisher_id then next_recipient:=publisher; notice_kind:='publication_ready'; end if;
  elsif p_action in ('block','unblock') then
    if actor_role<>'owner' and actor<>actionable then raise exception 'hub_forbidden' using errcode='42501'; end if;
    if phase='published' or (phase<>'approved' and task.state<>'open') then raise exception 'hub_review_phase' using errcode='22023'; end if;
    if p_action='block' and reason_text is null then raise exception 'hub_workflow_note' using errcode='22023'; end if;
    if p_action='unblock' and task.blocked_reason is null then return; end if;
  elsif flow.task_id is null then
    raise exception 'hub_review_phase' using errcode='22023';
  elsif p_action='submit' then
    if actor<>task.assignee_id then raise exception 'hub_forbidden' using errcode='42501'; end if;
    if phase not in ('production','changes') or task.state<>'open' then raise exception 'hub_review_phase' using errcode='22023'; end if;
    if link is null or length(link)>2048 or link !~ '^https://(drive[.]google[.]com|docs[.]google[.]com)/[^[:space:]]+'
      or link ~ '[[:space:][:cntrl:]]' or strpos(link,chr(92))>0 then raise exception 'hub_review_drive' using errcode='22023'; end if;
    insert into hub_internal.review_versions(task_id,round,drive_url) values(p_task,flow.round+1,link);
    update hub_internal.review_flows set phase='review',round=flow.round+1 where task_id=p_task;
    next_recipient:=flow.reviewer_id; notice_kind:='review_requested';
  elsif p_action in ('approve','request_changes') then
    if actor<>flow.reviewer_id or actor=task.assignee_id then raise exception 'hub_forbidden' using errcode='42501'; end if;
    if phase<>'review' then raise exception 'hub_review_phase' using errcode='22023'; end if;
    if p_action='request_changes' and reason_text is null then raise exception 'hub_workflow_note' using errcode='22023'; end if;
    update hub_internal.review_versions v set reviewed_at=now(),review_decision=p_action,note=reason_text
      where v.task_id=p_task and v.round=flow.round;
    if p_action='approve' then
      update hub_internal.review_flows set phase='approved' where task_id=p_task;
      next_recipient:=flow.publisher_id; notice_kind:='publication_ready';
      insert into public.hub_task_events(organization_id,actor_id,task_id,action,reason)
        values(p_org,actor,p_task,'complete','Produção aprovada');
    else
      update hub_internal.review_flows set phase='changes' where task_id=p_task;
      next_recipient:=task.assignee_id; notice_kind:='changes_requested';
    end if;
  elsif p_action='publish' then
    if actor<>flow.publisher_id then raise exception 'hub_forbidden' using errcode='42501'; end if;
    if phase<>'approved' or task.state<>'done' then raise exception 'hub_review_phase' using errcode='22023'; end if;
    if link is null or length(link)>2048 or link !~ '^https://[^/@?#[:space:]]+([/?#]|$)' or link ~ '[[:space:][:cntrl:]]'
      or strpos(link,chr(92))>0 then raise exception 'hub_review_url' using errcode='22023'; end if;
    update hub_internal.review_flows set phase='published',publication_url=link where task_id=p_task;
    update public.hub_marketing_posts set published_at=now(),version=version+1 where task_id=p_task;
  else
    raise exception 'hub_review_phase' using errcode='22023';
  end if;

  update public.hub_tasks t set version=t.version+1,state=case when p_action='approve' then 'done' else t.state end,
    blocked_reason=case when p_action='block' then reason_text when p_action in ('unblock','submit','approve','request_changes','publish') then null
      else t.blocked_reason end where t.id=p_task;
  insert into public.hub_task_events(organization_id,actor_id,task_id,action,reason)
    values(p_org,actor,p_task,case when p_action='setup' then 'flow_setup' else p_action end,reason_text);
  if next_recipient is not null then
    insert into public.hub_notifications(organization_id,recipient_id,task_id,kind,task_title)
      values(p_org,next_recipient,p_task,notice_kind,task.title);
  end if;
end;
$$;

create view hub_internal.actionable_work with (security_invoker=true) as
  select t.organization_id,t.id,t.title,t.version,t.started_at,t.blocked_reason,
    coalesce(f.phase,'production') as phase,coalesce(f.round,0) as round,(f.task_id is not null) as tracked,
    case f.phase when 'review' then f.reviewer_id when 'approved' then f.publisher_id else t.assignee_id end as responsible,
    case f.phase when 'review' then f.review_due_at when 'approved' then p.publish_at else t.due_at end as due_at,
    p.publish_at, v.submitted_at
  from public.hub_tasks t left join hub_internal.review_flows f on f.task_id=t.id
  left join public.hub_marketing_posts p on p.task_id=f.task_id
  left join hub_internal.review_versions v on v.task_id=f.task_id and v.round=f.round
  where (t.state='open' and coalesce(f.phase,'production') in ('production','changes','review')) or
    (t.state='done' and f.phase='approved' and p.published_at is null);
revoke all on hub_internal.actionable_work from public,anon,authenticated;

create function hub_internal.work_overview(p_org uuid,p_week date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; today date:=(now() at time zone 'America/Sao_Paulo')::date;
  day_start timestamptz; day_end timestamptz; week_start timestamptz; week_end timestamptz;
begin
  select m.role into actor_role from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id and o.active
  where m.organization_id=p_org and m.user_id=actor and m.is_active;
  if not found then raise exception 'hub_forbidden' using errcode='42501'; end if;
  day_start:=today::timestamp at time zone 'America/Sao_Paulo';
  day_end:=(today+1)::timestamp at time zone 'America/Sao_Paulo';
  if p_week is null then
    return jsonb_build_object(
      'day',today,
      'total',(select count(*) from hub_internal.actionable_work w where w.organization_id=p_org and w.responsible=actor),
      'items',coalesce((select jsonb_agg(to_jsonb(w) order by w.due_at,w.id) from (
        select w.id,w.title,w.version,w.phase,w.started_at,w.blocked_reason,w.due_at,w.tracked
        from hub_internal.actionable_work w where w.organization_id=p_org and w.responsible=actor
        order by (w.due_at<day_end or w.phase<>'production' or w.blocked_reason is not null) desc,w.due_at,w.id limit 35
      ) w),'[]'::jsonb),
      'captures',coalesce((select jsonb_agg(to_jsonb(c) order by c.starts_at,c.task_id) from (
        select c.task_id,t.title,c.starts_at,c.ends_at,c.location,b.name as client
        from public.hub_captures c join public.hub_tasks t on t.id=c.task_id
        join public.hub_marketing_clients b on b.id=c.client_id
        where c.organization_id=p_org and t.assignee_id=actor and t.state in ('open','done')
          and c.starts_at<day_end and c.ends_at>day_start order by c.starts_at,c.task_id limit 25
      ) c),'[]'::jsonb)
    );
  end if;
  if actor_role<>'owner' then raise exception 'hub_forbidden' using errcode='42501'; end if;
  if p_week<date '2000-01-01' or p_week>date '2099-12-31' or extract(isodow from p_week)<>1 then
    raise exception 'hub_invalid_week' using errcode='22023';
  end if;
  week_start:=p_week::timestamp at time zone 'America/Sao_Paulo';
  week_end:=(p_week+7)::timestamp at time zone 'America/Sao_Paulo';
  return jsonb_build_object(
    'stats',(select jsonb_build_object('reviewed',count(*),'changes',count(*) filter(where v.review_decision='request_changes'),
      'reviewMinutes',round(avg(extract(epoch from (v.reviewed_at-v.submitted_at))/60))::integer)
      from hub_internal.review_versions v join hub_internal.review_flows f on f.task_id=v.task_id
      join public.hub_tasks t on t.id=f.task_id and t.state<>'deleted'
      where f.organization_id=p_org and v.reviewed_at>=week_start and v.reviewed_at<week_end),
    'risks',coalesce((select jsonb_agg(to_jsonb(r) order by (r.due_at<now()) desc,r.due_at,r.id) from (
      select w.id,w.title,w.phase,w.due_at,w.publish_at,w.submitted_at,w.blocked_reason,
        m.display_name as person,m.is_active as active
      from hub_internal.actionable_work w join public.hub_memberships m on m.organization_id=p_org and m.user_id=w.responsible
      where w.organization_id=p_org and (w.due_at<=now() or w.blocked_reason is not null or not m.is_active or
        (w.phase='review' and w.submitted_at<=now()-interval '24 hours') or
        (w.phase<>'approved' and w.publish_at<=now()+interval '24 hours'))
      order by (w.due_at<now()) desc,w.due_at,w.id limit 35
    ) r),'[]'::jsonb),
    'load',coalesce((select jsonb_agg(to_jsonb(a) order by a.due_this_week desc,a.overdue desc,a.name) from (
      select m.display_name as name,count(*) filter(where w.due_at>=week_start and w.due_at<week_end) as due_this_week,
        count(*) filter(where w.due_at<now()) as overdue,count(*) as pending
      from hub_internal.actionable_work w join public.hub_memberships m on m.organization_id=p_org and m.user_id=w.responsible
      where w.organization_id=p_org group by m.user_id,m.display_name
    ) a),'[]'::jsonb)
  );
end;
$$;

create function public.hub_read_review(p_org uuid,p_task uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select hub_internal.read_review(p_org,p_task)$$;
create function public.hub_change_workflow(p_org uuid,p_task uuid,p_version integer,p_action text,p_data jsonb) returns void
language sql security invoker set search_path='' as $$select hub_internal.change_workflow(p_org,p_task,p_version,p_action,p_data)$$;
create function public.hub_work_overview(p_org uuid,p_week date default null) returns jsonb
language sql stable security invoker set search_path='' as $$select hub_internal.work_overview(p_org,p_week)$$;
revoke all on function hub_internal.read_review(uuid,uuid),public.hub_read_review(uuid,uuid),
  hub_internal.change_workflow(uuid,uuid,integer,text,jsonb),public.hub_change_workflow(uuid,uuid,integer,text,jsonb),
  hub_internal.work_overview(uuid,date),public.hub_work_overview(uuid,date) from public,anon,authenticated;
grant execute on function hub_internal.read_review(uuid,uuid),public.hub_read_review(uuid,uuid),
  hub_internal.change_workflow(uuid,uuid,integer,text,jsonb),public.hub_change_workflow(uuid,uuid,integer,text,jsonb),
  hub_internal.work_overview(uuid,date),public.hub_work_overview(uuid,date) to authenticated;

create or replace function hub_internal.make_deadline_notices() returns integer
language plpgsql security definer set search_path='' as $$
declare inserted integer;
begin
  insert into public.hub_notifications(organization_id,recipient_id,task_id,kind,task_title,dedupe_key)
  select possible.organization_id,possible.responsible,possible.id,possible.kind,possible.title,possible.unique_key
  from (
    select w.organization_id,w.responsible,w.id,w.title,w.due_at,due.kind,
      w.id::text||':'||w.responsible::text||':'||extract(epoch from w.due_at)::text||':'||due.kind||
        (case when w.phase='production' then '' else ':'||w.phase||':'||w.round end) as unique_key
    from hub_internal.actionable_work w
    join public.hub_organizations o on o.id=w.organization_id and o.active
    join public.hub_memberships m on m.organization_id=w.organization_id and m.user_id=w.responsible and m.is_active
    cross join lateral (select case when w.due_at<=now() then 'overdue' else 'due_soon' end as kind) due
    where w.due_at<=now()+interval '2 hours'
  ) possible
  where not exists(select 1 from public.hub_notifications n where n.dedupe_key=possible.unique_key)
  order by possible.due_at,possible.id limit 200
  on conflict(dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

create or replace function hub_internal.push_take()
returns table(delivery_id uuid,endpoint text,p256dh text,auth_key text,notice_kind text)
language sql security definer set search_path='' as $$
  with picked as (
    select q.id,d.endpoint,d.p256dh,d.auth_key,n.kind
    from hub_internal.push_queue q
    join hub_internal.push_devices d on d.id=q.device_id and d.enabled
    join public.hub_notifications n on n.id=q.notice_id
    join public.hub_tasks t on t.id=n.task_id and t.organization_id=n.organization_id
    left join hub_internal.actionable_work w on w.id=t.id and w.responsible=n.recipient_id
    join public.hub_organizations o on o.id=n.organization_id and o.active
    join public.hub_memberships m on m.organization_id=n.organization_id and m.user_id=n.recipient_id and m.is_active
    where q.finished_at is null and q.attempts<5 and q.available_at<=now() and (q.claimed_until is null or q.claimed_until<now())
      and n.created_at>=now()-interval '1 day'
      and ((n.kind='canceled' and t.state='canceled' and n.recipient_id=t.assignee_id) or
        (w.id is not null and case n.kind
          when 'review_requested' then w.phase='review'
          when 'changes_requested' then w.phase='changes'
          when 'publication_ready' then w.phase='approved'
          when 'due_soon' then n.dedupe_key=w.id::text||':'||w.responsible::text||':'||extract(epoch from w.due_at)::text||':'||n.kind||
            (case when w.phase='production' then '' else ':'||w.phase||':'||w.round end) and w.due_at>now()
          when 'overdue' then n.dedupe_key=w.id::text||':'||w.responsible::text||':'||extract(epoch from w.due_at)::text||':'||n.kind||
            (case when w.phase='production' then '' else ':'||w.phase||':'||w.round end)
          else w.phase in ('production','changes')
        end))
    order by q.available_at,q.id limit 20 for update of q skip locked
  )
  update hub_internal.push_queue q set attempts=q.attempts+1,claimed_until=now()+interval '3 minutes'
    from picked p where p.id=q.id returning q.id,p.endpoint,p.p256dh,p.auth_key,p.kind;
$$;
