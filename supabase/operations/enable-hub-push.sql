-- Run only on the 2Type Hub's hosted Supabase project, after deploying hub-push.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create function hub_internal.run_push_tick()
returns bigint language plpgsql security definer set search_path='' as $$
declare
  dispatch_id bigint;
begin
  perform hub_internal.make_deadline_notices();
  select net.http_post(
    url => 'https://hulthncrbuyqedvdkynv.supabase.co/functions/v1/hub-push',
    body => '{}'::jsonb,
    headers => jsonb_build_object('Content-Type','application/json','x-hub-worker',s.worker_secret),
    timeout_milliseconds => 30000
  ) into dispatch_id
  from hub_internal.push_settings s
  where s.public_key is null or exists (
    select 1 from hub_internal.push_queue q
    join hub_internal.push_devices d on d.id=q.device_id and d.enabled
    join public.hub_notifications n on n.id=q.notice_id
    join public.hub_tasks t on t.id=n.task_id and t.organization_id=n.organization_id and t.assignee_id=n.recipient_id
    join public.hub_organizations o on o.id=n.organization_id and o.active
    join public.hub_memberships m on m.organization_id=n.organization_id and m.user_id=n.recipient_id and m.is_active
    where q.finished_at is null and q.attempts<5 and q.available_at<=now()
      and (q.claimed_until is null or q.claimed_until<now()) and n.created_at>=now()-interval '1 day'
      and (t.state='open' or (n.kind='canceled' and t.state='canceled'))
  );
  delete from hub_internal.push_queue q using public.hub_notifications n
    where q.notice_id=n.id and n.created_at<now()-interval '7 days';
  return dispatch_id;
end;
$$;
revoke all on function hub_internal.run_push_tick() from public,anon,authenticated,service_role;

select cron.schedule('2type-hub-mobile-alerts','* * * * *','select hub_internal.run_push_tick();');
