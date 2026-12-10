-- Quotations: price quotes for prospects (not necessarily members yet), downloadable as PDF from the PWA.
create table if not exists public.cw_quotations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.cw_tenants(id) on delete cascade,
  quote_no text,
  client_name text not null,
  client_company text,
  client_phone text,
  client_email text,
  client_address text,
  issue_date date not null default current_date,
  valid_until date not null default (current_date + 14),
  -- [{ "description": text, "detail": text?, "qty": number, "unit_price": number }]
  items jsonb not null default '[]'::jsonb,
  discount numeric(12,2) not null default 0,
  deposit numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  notes text,
  terms text,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined','expired')),
  member_id uuid references public.cw_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, quote_no)
);

create index if not exists cw_quotations_tenant_created_idx on public.cw_quotations (tenant_id, created_at desc);
create index if not exists cw_quotations_member_idx on public.cw_quotations (member_id);

create or replace function public.cw_assign_quote_no()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.quote_no is null then
    new.quote_no := 'QT-' || public.cw_next_counter(new.tenant_id, 'quotation', 1001);
  end if;
  return new;
end $$;

drop trigger if exists cw_quotations_assign_no on public.cw_quotations;
create trigger cw_quotations_assign_no before insert on public.cw_quotations
  for each row execute function public.cw_assign_quote_no();
drop trigger if exists cw_quotations_updated_at on public.cw_quotations;
create trigger cw_quotations_updated_at before update on public.cw_quotations
  for each row execute function public.cw_set_updated_at();

alter table public.cw_quotations enable row level security;
drop policy if exists cw_quotations_tenant_all on public.cw_quotations;
create policy cw_quotations_tenant_all on public.cw_quotations for all to authenticated
  using ((select public.cw_is_tenant_member(tenant_id))) with check ((select public.cw_is_tenant_member(tenant_id)));
