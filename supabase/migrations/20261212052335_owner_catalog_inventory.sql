-- OrderPilot owner, catalogue, and inventory foundation.
-- This migration is additive and has not been applied to any database.

begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- Retention policy: shop and owner records are not deletable through these
-- foreign keys. No shop/account deletion workflow is defined in this phase.
create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  created_at timestamptz not null default now()
);

create table public.shop_members (
  shop_id uuid not null references public.shops(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null default 'owner' check (role = 'owner'),
  created_at timestamptz not null default now(),
  constraint shop_members_pkey primary key (shop_id, user_id),
  constraint one_owner_per_shop unique (shop_id)
);

create index shop_members_user_id_idx on public.shop_members(user_id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  name_hi text,
  short_description text,
  brand text,
  category text,
  image_ref text,
  allow_pack_multiples boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint products_shop_id_id_key unique (shop_id, id)
);

create index products_shop_id_active_idx on public.products(shop_id, active);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  product_id uuid not null,
  label text not null check (btrim(label) <> ''),
  dimension text not null check (dimension in ('mass', 'volume', 'count')),
  sell_mode text not null check (sell_mode in ('packaged', 'loose')),
  pack_size_base numeric(12, 3),
  stock_unit text not null check (btrim(stock_unit) <> ''),
  price_paise bigint not null check (price_paise >= 0),
  sku text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint product_variants_shop_product_fkey
    foreign key (shop_id, product_id)
    references public.products(shop_id, id) on delete restrict,
  constraint product_variants_shop_id_id_key unique (shop_id, id),
  constraint product_variants_packaging_check check (
    (sell_mode = 'packaged'
      and pack_size_base is not null
      and pack_size_base > 0
      and stock_unit = 'pack')
    or (sell_mode = 'loose' and pack_size_base is null)
  )
);

create index product_variants_shop_product_idx
  on public.product_variants(shop_id, product_id, active);

create table public.inventory (
  variant_id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  on_hand numeric(12, 3) not null default 0 check (on_hand >= 0),
  reserved numeric(12, 3) not null default 0 check (reserved >= 0),
  low_stock_threshold numeric(12, 3) not null default 0 check (low_stock_threshold >= 0),
  last_stock_verified_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint inventory_reserved_not_over_on_hand check (reserved <= on_hand),
  constraint inventory_shop_variant_fkey
    foreign key (shop_id, variant_id)
    references public.product_variants(shop_id, id) on delete restrict,
  constraint inventory_shop_variant_key unique (shop_id, variant_id)
);

create index inventory_shop_id_idx on public.inventory(shop_id);

create table public.inventory_ledger (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  variant_id uuid not null,
  txn_type text not null check (
    txn_type in ('initial_stock', 'reserve', 'release', 'complete_sale', 'counter_sale', 'stock_adjustment', 'reconciliation')
  ),
  on_hand_delta numeric(12, 3) not null,
  reserved_delta numeric(12, 3) not null,
  on_hand_after numeric(12, 3) not null check (on_hand_after >= 0),
  reserved_after numeric(12, 3) not null check (reserved_after >= 0 and reserved_after <= on_hand_after),
  ref_type text,
  ref_id uuid,
  reason_kind text check (reason_kind in ('predefined', 'custom')),
  reason_code text,
  reason_text text,
  -- Keep the actor UUID as an immutable snapshot; no FK action may rewrite history.
  actor_id uuid,
  reverses_ledger_id uuid,
  created_at timestamptz not null default now(),
  constraint inventory_ledger_effect_nonzero check (on_hand_delta <> 0 or reserved_delta <> 0),
  constraint inventory_ledger_reversal_type_check check (
    reverses_ledger_id is null
    or (txn_type = 'stock_adjustment' and reverses_ledger_id <> id)
  ),
  constraint inventory_ledger_shop_variant_id_key unique (shop_id, variant_id, id),
  constraint inventory_ledger_reversal_fkey
    foreign key (shop_id, variant_id, reverses_ledger_id)
    references public.inventory_ledger(shop_id, variant_id, id) on delete restrict,
  constraint inventory_ledger_shop_variant_fkey
    foreign key (shop_id, variant_id)
    references public.product_variants(shop_id, id) on delete restrict,
  constraint inventory_ledger_adjustment_reason_check check (
    (txn_type = 'stock_adjustment'
      and reason_kind = 'predefined'
      and reason_code is not null and btrim(reason_code) <> ''
      and reason_text is null)
    or (txn_type = 'stock_adjustment'
      and reason_kind = 'custom'
      and reason_text is not null and btrim(reason_text) <> ''
      and reason_code is null)
    or (txn_type <> 'stock_adjustment'
      and reason_kind is null and reason_code is null and reason_text is null)
  )
);

create index inventory_ledger_shop_variant_created_idx
  on public.inventory_ledger(shop_id, variant_id, created_at, id);
create index inventory_ledger_reverses_idx
  on public.inventory_ledger(reverses_ledger_id)
  where reverses_ledger_id is not null;

comment on table public.shops is
  'Shop deletion is restricted while shop-owned records or owner membership exist; no deletion workflow is defined.';
comment on table public.inventory_ledger is
  'Append-only stock history retained indefinitely. actor_id is an immutable UUID snapshot without an auth.users foreign key.';

create or replace function private.is_shop_member(target_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members as member
    where member.shop_id = target_shop_id
      and member.user_id = (select auth.uid())
      and member.role = 'owner'
  );
$$;

revoke all on function private.is_shop_member(uuid) from public, anon, authenticated;
grant execute on function private.is_shop_member(uuid) to authenticated;

create or replace function private.provision_owner_shop()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_shop_name text;
  new_shop_id uuid;
begin
  if new.email_confirmed_at is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then
    return new;
  end if;

  if exists (select 1 from public.shop_members where user_id = new.id) then
    return new;
  end if;

  requested_shop_name := nullif(btrim(new.raw_user_meta_data ->> 'shop_name'), '');
  if requested_shop_name is null then
    raise exception 'Shop name is required to provision an owner account';
  end if;

  insert into public.shops (name)
  values (requested_shop_name)
  returning id into new_shop_id;

  insert into public.shop_members (shop_id, user_id, role)
  values (new_shop_id, new.id, 'owner');

  return new;
end;
$$;

revoke all on function private.provision_owner_shop() from public, anon, authenticated;

create trigger provision_shop_after_email_verification
  after insert or update of email_confirmed_at on auth.users
  for each row execute function private.provision_owner_shop();

create or replace function public.prevent_inventory_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'inventory_ledger is append-only';
end;
$$;

revoke all on function public.prevent_inventory_ledger_mutation() from public, anon, authenticated;

create trigger inventory_ledger_append_only
  before update or delete on public.inventory_ledger
  for each row execute function public.prevent_inventory_ledger_mutation();

alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_ledger enable row level security;

revoke all on table public.shops, public.shop_members, public.products,
  public.product_variants, public.inventory, public.inventory_ledger
  from public, anon, authenticated;

grant select on public.shops, public.shop_members, public.products,
  public.product_variants, public.inventory, public.inventory_ledger
  to authenticated;

create policy shops_member_select on public.shops
  for select to authenticated
  using ((select private.is_shop_member(id)));

create policy shop_members_self_select on public.shop_members
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy products_member_select on public.products
  for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy variants_member_select on public.product_variants
  for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy inventory_member_select on public.inventory
  for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy inventory_ledger_member_select on public.inventory_ledger
  for select to authenticated
  using ((select private.is_shop_member(shop_id)));

commit;
