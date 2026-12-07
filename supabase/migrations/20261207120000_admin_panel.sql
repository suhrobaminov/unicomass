-- Admin panel: anonymous usage events + feedback status. Safe to re-run.

create table if not exists public.usage_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  visitor text,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists usage_events_created_at_idx on public.usage_events (created_at desc);
alter table public.usage_events enable row level security;

-- Anyone can record a usage event (small, known kinds only); only the admin can read them.
drop policy if exists "Anyone can record usage events" on public.usage_events;
create policy "Anyone can record usage events"
  on public.usage_events for insert to anon, authenticated
  with check (
    kind in ('report_generated', 'requirement_check', 'major_assessment', 'visit')
    and coalesce(length(visitor), 0) <= 64
    and length(detail::text) <= 2000
  );

drop policy if exists "Site admin can read usage events" on public.usage_events;
create policy "Site admin can read usage events"
  on public.usage_events for select to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'suhrobaminov067@gmail.com');

grant insert on public.usage_events to anon, authenticated;
grant usage, select on sequence public.usage_events_id_seq to anon, authenticated;
grant select on public.usage_events to authenticated;

-- Feedback: let the admin mark items as done or delete them.
alter table public.site_feedback add column if not exists status text not null default 'new';

drop policy if exists "Site admin can update feedback" on public.site_feedback;
create policy "Site admin can update feedback"
  on public.site_feedback for update to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'suhrobaminov067@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'suhrobaminov067@gmail.com');

drop policy if exists "Site admin can delete feedback" on public.site_feedback;
create policy "Site admin can delete feedback"
  on public.site_feedback for delete to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'suhrobaminov067@gmail.com');

grant update (status), delete on public.site_feedback to authenticated;
