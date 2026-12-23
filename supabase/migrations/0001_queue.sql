-- Agents prepare work, a person decides.
-- The rule lives here, not in the interface: an agent has no way to write a decision.

create type member_kind as enum ('person', 'agent');
create type item_kind as enum ('mail', 'post', 'design', 'release');
create type outcome as enum ('approved', 'declined');

create table members (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  kind member_kind not null
);

create table items (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null default auth.uid() references members,
  kind item_kind not null,
  title text not null check (length(trim(title)) between 3 and 120),
  draft text not null check (length(trim(draft)) > 0),
  -- Why the agent did not just do it.
  reason text not null check (length(trim(reason)) > 0),
  -- What stops if nobody answers, and when. Both or neither, so an agent
  -- cannot set a deadline without naming what it holds up.
  blocks text check (length(trim(blocks)) > 0),
  blocked_from timestamptz,
  created_at timestamptz not null default now(),
  check ((blocks is null) = (blocked_from is null))
);

create table decisions (
  -- One item, one decision. The primary key settles it if two people click at once.
  item_id uuid primary key references items on delete cascade,
  person_id uuid not null default auth.uid() references members,
  outcome outcome not null,
  note text,
  -- Set only when the person changed the draft before approving.
  final_draft text check (length(trim(final_draft)) > 0),
  decided_at timestamptz not null default now(),
  -- A decline without a reason teaches the agent nothing.
  constraint decline_needs_note check (outcome = 'approved' or length(trim(coalesce(note, ''))) > 0),
  constraint decline_has_no_draft check (outcome = 'approved' or final_draft is null)
);

create index items_by_agent on items (agent_id, created_at desc);

create function is_kind(wanted public.member_kind) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members where id = auth.uid() and kind = wanted) $$;

alter table members enable row level security;
alter table items enable row level security;
alter table decisions enable row level security;

-- Nobody edits or deletes through the API. Agents cannot set who or when.
revoke all on members, items, decisions from anon, authenticated;
grant select on members, items, decisions to authenticated;
grant insert (kind, title, draft, reason, blocks, blocked_from) on items to authenticated;
grant insert (item_id, outcome, note, final_draft) on decisions to authenticated;

create policy "see yourself, people see everyone" on members for select to authenticated
  using (id = (select auth.uid()) or (select is_kind('person')));

create policy "agents see their own items, people see all" on items for select to authenticated
  using (agent_id = (select auth.uid()) or (select is_kind('person')));

create policy "agents submit as themselves" on items for insert to authenticated
  with check (agent_id = (select auth.uid()) and (select is_kind('agent')));

-- The items policy above applies inside this subquery, so agents only reach their own.
create policy "read decisions on items you can see" on decisions for select to authenticated
  using (exists (select 1 from items where items.id = item_id));

create policy "only people decide" on decisions for insert to authenticated
  with check (person_id = (select auth.uid()) and (select is_kind('person')));
