create table public.hub_marketing_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  title text not null check(length(btrim(title)) between 1 and 160),
  format text not null check(format in ('video','photo','post')),
  weekdays smallint[] not null check(cardinality(weekdays) between 1 and 7
    and weekdays <@ array[1,2,3,4,5,6,7]::smallint[] and array_position(weekdays,null) is null),
  local_time time not null check(local_time<time '24:00'),
  lead_days smallint not null default 0 check(lead_days between 0 and 30),
  assignee_id uuid not null,
  active boolean not null default true,
  unique(organization_id,id),
  foreign key(organization_id,client_id) references public.hub_marketing_clients(organization_id,id),
  foreign key(organization_id,assignee_id) references public.hub_memberships(organization_id,user_id)
);
create index hub_marketing_rules_client_idx on public.hub_marketing_rules(organization_id,client_id);
alter table public.hub_marketing_rules enable row level security;
revoke all on public.hub_marketing_rules from public,anon,authenticated;
grant select on public.hub_marketing_rules to authenticated;
grant insert(organization_id,client_id,title,format,weekdays,local_time,lead_days,assignee_id,active),
  update(title,format,weekdays,local_time,lead_days,assignee_id,active) on public.hub_marketing_rules to authenticated;

create policy "owners manage marketing rules" on public.hub_marketing_rules for all to authenticated
using (exists (select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_marketing_rules.organization_id and m.role='owner'))
with check (exists (select 1 from public.hub_memberships m join public.hub_organizations o on o.id=m.organization_id
  where m.organization_id=hub_marketing_rules.organization_id and m.role='owner'));

alter table public.hub_marketing_posts add column rule_id uuid, add column rule_day date,
  add foreign key(organization_id,rule_id) references public.hub_marketing_rules(organization_id,id),
  add constraint hub_marketing_rule_occurrence_unique unique(rule_id,rule_day),
  add constraint hub_marketing_rule_pair check((rule_id is null)=(rule_day is null));

create function hub_internal.marketing_month(
  p_org uuid,p_client uuid,p_month date,p_confirm boolean
) returns table(rule_id uuid, local_day date, title text, format text, publish_at timestamptz,
  assignee_name text, outcome text, task_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  slot record;
  new_task uuid;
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
    select p.task_id into task_id
      from public.hub_marketing_posts p join public.hub_tasks t on t.id=p.task_id
      where p.organization_id=p_org and p.client_id=p_client and (
        (p.rule_id=slot.id and p.rule_day=slot.day) or
        (p.rule_id is null and p.publish_at=slot.scheduled and p.format=slot.format and lower(t.title)=lower(slot.title))
      ) limit 1;

    if task_id is not null then
      outcome := 'existing';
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
create function public.hub_marketing_month(p_org uuid,p_client uuid,p_month date,p_confirm boolean default false)
returns table(rule_id uuid,local_day date,title text,format text,publish_at timestamptz,assignee_name text,outcome text,task_id uuid)
language sql security invoker set search_path='' as $$
  select * from hub_internal.marketing_month(p_org,p_client,p_month,p_confirm);
$$;
revoke all on function hub_internal.marketing_month(uuid,uuid,date,boolean),public.hub_marketing_month(uuid,uuid,date,boolean)
  from public,anon,authenticated;
grant execute on function hub_internal.marketing_month(uuid,uuid,date,boolean),public.hub_marketing_month(uuid,uuid,date,boolean)
  to authenticated;
