create table public.hub_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  timezone text not null default 'America/Sao_Paulo',
  active boolean not null default true
);

create table public.hub_memberships (
  organization_id uuid not null references public.hub_organizations(id),
  user_id uuid not null references auth.users(id),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  role text not null check (role in ('owner', 'collaborator')),
  is_active boolean not null default true,
  joined_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.hub_deliverables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.hub_organizations(id),
  title text not null check (length(btrim(title)) between 1 and 160),
  final_due_at timestamptz not null,
  unique (organization_id, id)
);

create table public.hub_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  deliverable_id uuid not null,
  assignee_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 160),
  stage text not null check (stage in ('production', 'review', 'publication', 'delivery')),
  due_at timestamptz not null,
  state text not null default 'open' check (state in ('open', 'done', 'canceled')),
  foreign key (organization_id, deliverable_id) references public.hub_deliverables(organization_id, id),
  foreign key (organization_id, assignee_id) references public.hub_memberships(organization_id, user_id)
);

create index hub_memberships_active_user_idx on public.hub_memberships (user_id) where is_active;
create index hub_tasks_assignee_due_idx on public.hub_tasks (organization_id, assignee_id, state, due_at);
create index hub_tasks_org_due_idx on public.hub_tasks (organization_id, state, due_at);
create index hub_tasks_deliverable_idx on public.hub_tasks (organization_id, deliverable_id);

alter table public.hub_organizations enable row level security;
alter table public.hub_memberships enable row level security;
alter table public.hub_deliverables enable row level security;
alter table public.hub_tasks enable row level security;

revoke all on public.hub_organizations, public.hub_memberships, public.hub_deliverables, public.hub_tasks from public, anon, authenticated;
grant select on public.hub_organizations, public.hub_memberships, public.hub_deliverables, public.hub_tasks to authenticated;

create policy "members read own organizations" on public.hub_organizations for select to authenticated
  using (active and exists (
    select 1 from public.hub_memberships m where m.organization_id = hub_organizations.id
  ));

create policy "members read their active membership" on public.hub_memberships for select to authenticated
  using (is_active and user_id = (select auth.uid()));

create policy "owners read team tasks and collaborators read assigned tasks" on public.hub_tasks for select to authenticated
  using (exists (
    select 1
    from public.hub_memberships m
    join public.hub_organizations o on o.id = m.organization_id
    where m.organization_id = hub_tasks.organization_id
      and (m.role = 'owner' or hub_tasks.assignee_id = m.user_id)
  ));

create policy "members read deliveries according to task access" on public.hub_deliverables for select to authenticated
  using (
    exists (
      select 1 from public.hub_memberships m
      join public.hub_organizations o on o.id = m.organization_id
      where m.organization_id = hub_deliverables.organization_id and m.role = 'owner'
    )
    or exists (
      select 1 from public.hub_tasks t
      where t.organization_id = hub_deliverables.organization_id and t.deliverable_id = hub_deliverables.id
    )
  );
