create table if not exists public.agency_knowledge_base (
  id uuid primary key default gen_random_uuid(),
  agency_user_id uuid not null default public.mafuz_main_agency_id(),
  title text not null,
  content text not null,
  source_type text not null default 'document',
  source_name text,
  is_public boolean not null default true,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

alter table public.agency_knowledge_base enable row level security;

create index if not exists idx_agency_knowledge_base_agency_active
  on public.agency_knowledge_base (agency_user_id, active);

create index if not exists idx_agency_knowledge_base_source_type
  on public.agency_knowledge_base (source_type);

create index if not exists idx_agency_knowledge_base_metadata
  on public.agency_knowledge_base using gin (metadata);

create policy "Agency team can view knowledge base"
on public.agency_knowledge_base
for select
to authenticated
using (
  active = true
  and (
    auth.uid() = agency_user_id
    or public.has_role(auth.uid(), 'agency'::app_role)
    or public.has_role(auth.uid(), 'broker'::app_role)
  )
);

create policy "Agency can create knowledge entries"
on public.agency_knowledge_base
for insert
to authenticated
with check (
  auth.uid() = agency_user_id
  or public.has_role(auth.uid(), 'agency'::app_role)
);

create policy "Agency can update knowledge entries"
on public.agency_knowledge_base
for update
to authenticated
using (
  auth.uid() = agency_user_id
  or public.has_role(auth.uid(), 'agency'::app_role)
)
with check (
  auth.uid() = agency_user_id
  or public.has_role(auth.uid(), 'agency'::app_role)
);

create trigger update_agency_knowledge_base_updated_at
before update on public.agency_knowledge_base
for each row
execute function public.update_updated_at_column();