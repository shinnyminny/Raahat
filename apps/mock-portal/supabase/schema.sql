-- One-time setup for the Kavach sandbox portal. Paste into the Supabase SQL editor and run.

-- Portal state: a single JSON document (claims, queries, responses).
create table if not exists public.kavach_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- No policies: only the service-role key, used server-side by the portal, can read or write.
alter table public.kavach_state enable row level security;

-- Private bucket for uploaded response documents (4 MB limit, PDF and images only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kavach-uploads', 'kavach-uploads', false, 4194304, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
