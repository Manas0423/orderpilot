-- Phase 2: owner-scoped catalogue writes and atomic inventory operations.
-- Apply as a new migration; do not edit the Phase 1 migration.

begin;

-- Approved D40 reason codes; custom reasons remain available as well.
alter table public.inventory_ledger
  add constraint inventory_ledger_predefined_reason_code_check
  check (reason_kind <> 'predefined' or reason_code in (
    'count_correction', 'damaged', 'lost', 'found'
  ));

alter table public.product_variants
  add column pack_size_unit text;

alter table public.product_variants
  drop constraint product_variants_packaging_check;

alter table public.product_variants
  add constraint product_variants_packaging_check check (
    (sell_mode = 'packaged'
      and pack_size_base is not null
      and pack_size_base > 0
      and pack_size_unit is not null
      and btrim(pack_size_unit) <> ''
      and stock_unit in ('pack', 'packet'))
    or (sell_mode = 'loose'
      and pack_size_base is null
      and pack_size_unit is null)
  );

create table private.inventory_mutation_idempotency (
  shop_id uuid not null references public.shops(id) on delete restrict,
  action text not null check (action in ('initial_stock', 'stock_adjustment')),
  idempotency_key uuid not null,
  fingerprint text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (shop_id, action, idempotency_key)
);

revoke all on table private.inventory_mutation_idempotency from public, anon, authenticated;

create unique index inventory_ledger_effect_once_idx
  on public.inventory_ledger(shop_id, variant_id, txn_type, ref_id)
  where ref_id is not null;

create or replace function public.owner_create_product(
  p_shop_id uuid,
  p_name text,
  p_short_description text default null,
  p_brand text default null,
  p_category text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  insert into public.products (shop_id, name, short_description, brand, category)
  values (p_shop_id, btrim(p_name), nullif(btrim(p_short_description), ''),
          nullif(btrim(p_brand), ''), nullif(btrim(p_category), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.owner_update_product(
  p_shop_id uuid,
  p_product_id uuid,
  p_name text,
  p_short_description text default null,
  p_brand text default null,
  p_category text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  update public.products
     set name = btrim(p_name),
         short_description = nullif(btrim(p_short_description), ''),
         brand = nullif(btrim(p_brand), ''),
         category = nullif(btrim(p_category), '')
   where shop_id = p_shop_id and id = p_product_id
  returning id into v_id;
  if v_id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  return v_id;
end;
$$;

create or replace function public.owner_archive_product(p_shop_id uuid, p_product_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  update public.products set active = false
   where shop_id = p_shop_id and id = p_product_id
  returning id into v_id;
  if v_id is null then
    raise exception using errcode = 'P0002', message = 'NOT_FOUND';
  end if;
  return v_id;
end;
$$;

create or replace function public.owner_save_product_variant(
  p_shop_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_label text,
  p_dimension text,
  p_sell_mode text,
  p_pack_size_base numeric,
  p_pack_size_unit text,
  p_stock_unit text,
  p_price_paise bigint,
  p_sku text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_stock_unit text;
  v_pack_size_unit text;
  v_existing public.product_variants%rowtype;
begin
  if (select auth.uid()) is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if nullif(btrim(p_label), '') is null
     or p_dimension is null or p_dimension not in ('mass', 'volume', 'count')
     or p_sell_mode is null or p_sell_mode not in ('packaged', 'loose')
     or p_price_paise is null or p_price_paise < 0
     or nullif(btrim(p_stock_unit), '') is null then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  if p_sell_mode = 'packaged' then
    if p_pack_size_base is null or p_pack_size_base <= 0
       or p_pack_size_base > 999999999.999
       or p_pack_size_base <> trunc(p_pack_size_base, 3)
       or nullif(btrim(p_pack_size_unit), '') is null then
      raise exception using errcode = '22023', message = 'PACK_SIZE_REQUIRED';
    end if;
    if (lower(btrim(p_pack_size_unit)) in ('kg', 'gram') and p_dimension <> 'mass')
       or (lower(btrim(p_pack_size_unit)) in ('litre', 'ml') and p_dimension <> 'volume')
       or (lower(btrim(p_pack_size_unit)) in ('piece', 'packet') and p_dimension <> 'count') then
      raise exception using errcode = '22023', message = 'UNIT_DIMENSION_MISMATCH';
    end if;
    v_stock_unit := 'packet';
    v_pack_size_unit := btrim(p_pack_size_unit);
  else
    if p_pack_size_base is not null or p_pack_size_unit is not null then
      raise exception using errcode = '22023', message = 'LOOSE_VARIANT_CANNOT_HAVE_PACK_SIZE';
    end if;
    v_stock_unit := btrim(p_stock_unit);
    v_pack_size_unit := null;
    if (lower(v_stock_unit) in ('kg', 'gram') and p_dimension <> 'mass')
       or (lower(v_stock_unit) in ('litre', 'ml') and p_dimension <> 'volume')
       or (lower(v_stock_unit) in ('piece', 'packet') and p_dimension <> 'count') then
      raise exception using errcode = '22023', message = 'UNIT_DIMENSION_MISMATCH';
    end if;
  end if;

  if p_variant_id is null then
    insert into public.product_variants (
      shop_id, product_id, label, dimension, sell_mode, pack_size_base,
      pack_size_unit, stock_unit, price_paise, sku
    )
    select p_shop_id, p_product_id, btrim(p_label), p_dimension, p_sell_mode,
           p_pack_size_base, v_pack_size_unit, v_stock_unit, p_price_paise,
           nullif(btrim(p_sku), '')
     where exists (select 1 from public.products p
                    where p.id = p_product_id and p.shop_id = p_shop_id and p.active)
    returning id into v_id;
  else
    select v.* into v_existing from public.product_variants v
     where v.id = p_variant_id and v.shop_id = p_shop_id and v.product_id = p_product_id
       and exists (select 1 from public.products p
                    where p.id = p_product_id and p.shop_id = p_shop_id and p.active)
     for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'PRODUCT_OR_VARIANT_NOT_FOUND';
    end if;
    if (exists (select 1 from public.inventory i
                 where i.shop_id = p_shop_id and i.variant_id = p_variant_id)
        or exists (select 1 from public.inventory_ledger l
                    where l.shop_id = p_shop_id and l.variant_id = p_variant_id))
       and (v_existing.dimension is distinct from p_dimension
         or v_existing.sell_mode is distinct from p_sell_mode
         or v_existing.pack_size_base is distinct from p_pack_size_base
         or v_existing.pack_size_unit is distinct from v_pack_size_unit
         or v_existing.stock_unit is distinct from v_stock_unit) then
      raise exception using errcode = 'P0001', message = 'VARIANT_UNIT_LOCKED';
    end if;
    update public.product_variants
       set label = btrim(p_label), dimension = p_dimension, sell_mode = p_sell_mode,
           pack_size_base = p_pack_size_base, pack_size_unit = v_pack_size_unit,
           stock_unit = v_stock_unit, price_paise = p_price_paise,
           sku = nullif(btrim(p_sku), '')
     where id = p_variant_id and shop_id = p_shop_id and product_id = p_product_id
       and exists (select 1 from public.products p
                    where p.id = p_product_id and p.shop_id = p_shop_id and p.active)
    returning id into v_id;
  end if;
  if v_id is null then
    raise exception using errcode = 'P0002', message = 'PRODUCT_OR_VARIANT_NOT_FOUND';
  end if;
  return v_id;
end;
$$;

create or replace function public.owner_set_initial_stock(
  p_shop_id uuid,
  p_variant_id uuid,
  p_on_hand numeric,
  p_low_stock_threshold numeric default 0,
  p_idempotency_key uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_fingerprint text;
  v_saved private.inventory_mutation_idempotency%rowtype;
  v_rows integer;
  v_response jsonb;
  v_variant public.product_variants%rowtype;
begin
  if v_actor is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if p_idempotency_key is null or p_on_hand is null or p_on_hand < 0
     or p_on_hand > 999999999.999 or p_on_hand <> trunc(p_on_hand, 3)
     or p_low_stock_threshold is null or p_low_stock_threshold < 0
     or p_low_stock_threshold > 999999999.999
     or p_low_stock_threshold <> trunc(p_low_stock_threshold, 3) then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  select v.* into v_variant from public.product_variants v
   join public.products p on p.id = v.product_id and p.shop_id = v.shop_id
   where v.id = p_variant_id and v.shop_id = p_shop_id and v.active and p.active
   for update of v;
  if not found then
    raise exception using errcode = 'P0002', message = 'VARIANT_NOT_FOUND';
  end if;
  if v_variant.sell_mode = 'packaged' and p_on_hand <> trunc(p_on_hand) then
    raise exception using errcode = '22023', message = 'PACK_QUANTITY_MUST_BE_WHOLE';
  end if;

  v_fingerprint := encode(extensions.digest(convert_to(jsonb_build_object(
    'variant_id', p_variant_id, 'on_hand', p_on_hand,
    'low_stock_threshold', p_low_stock_threshold
  )::text, 'UTF8'), 'sha256'), 'hex');

  insert into private.inventory_mutation_idempotency
    (shop_id, action, idempotency_key, fingerprint)
  values (p_shop_id, 'initial_stock', p_idempotency_key, v_fingerprint)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select * into v_saved from private.inventory_mutation_idempotency
     where shop_id = p_shop_id and action = 'initial_stock'
       and idempotency_key = p_idempotency_key for update;
    if v_saved.fingerprint <> v_fingerprint then
      raise exception using errcode = 'P0001', message = 'DUPLICATE_REQUEST';
    end if;
    return jsonb_set(v_saved.response, '{meta,duplicate_request}', 'true'::jsonb);
  end if;

  insert into public.inventory (shop_id, variant_id, on_hand, reserved, low_stock_threshold)
  values (p_shop_id, p_variant_id, p_on_hand, 0, p_low_stock_threshold)
  on conflict (variant_id) do nothing;
  if not found then
    raise exception using errcode = 'P0001', message = 'INVENTORY_ALREADY_INITIALIZED';
  end if;

  if p_on_hand <> 0 then
    insert into public.inventory_ledger (
      shop_id, variant_id, txn_type, on_hand_delta, reserved_delta,
      on_hand_after, reserved_after, ref_type, ref_id, actor_id
    ) values (
      p_shop_id, p_variant_id, 'initial_stock', p_on_hand, 0,
      p_on_hand, 0, 'initial_stock', p_idempotency_key, v_actor
    );
  end if;

  v_response := jsonb_build_object('ok', true,
    'data', jsonb_build_object('variant_id', p_variant_id, 'on_hand', p_on_hand,
      'reserved', 0, 'low_stock_threshold', p_low_stock_threshold),
    'meta', jsonb_build_object('duplicate_request', false));
  update private.inventory_mutation_idempotency
     set response = v_response
   where shop_id = p_shop_id and action = 'initial_stock'
     and idempotency_key = p_idempotency_key;
  return v_response;
end;
$$;

create or replace function public.owner_set_low_stock_threshold(
  p_shop_id uuid, p_variant_id uuid, p_threshold numeric
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_threshold numeric;
begin
  if (select auth.uid()) is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if p_threshold is null or p_threshold < 0 or p_threshold > 999999999.999
     or p_threshold <> trunc(p_threshold, 3) then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  update public.inventory set low_stock_threshold = p_threshold, updated_at = now()
   where shop_id = p_shop_id and variant_id = p_variant_id
  returning low_stock_threshold into v_threshold;
  if v_threshold is null then
    raise exception using errcode = 'P0002', message = 'INVENTORY_NOT_FOUND';
  end if;
  return v_threshold;
end;
$$;

create or replace function public.owner_adjust_inventory(
  p_shop_id uuid,
  p_items jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_fingerprint text;
  v_saved private.inventory_mutation_idempotency%rowtype;
  v_rows integer;
  v_line record;
  v_count integer;
  v_found integer;
  v_duplicate_count integer;
  v_difference numeric;
  v_result_items jsonb := '[]'::jsonb;
  v_response jsonb;
begin
  if v_actor is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if p_idempotency_key is null or p_items is null
     or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as e(value)
     where jsonb_typeof(e.value) is distinct from 'object'
        or e.value ->> 'variant_id' is null
        or jsonb_typeof(e.value -> 'counted_quantity') is distinct from 'number'
        or jsonb_typeof(e.value -> 'reason') is distinct from 'object'
  ) then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as e(value)
     where (e.value -> 'reason' ->> 'kind') is distinct from 'predefined'
       and (e.value -> 'reason' ->> 'kind') is distinct from 'custom'
  ) then
    raise exception using errcode = '22023', message = 'ADJUSTMENT_REASON_REQUIRED';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as e(value)
     where (e.value -> 'reason' ->> 'kind') = 'predefined'
       and ((e.value -> 'reason' ->> 'code') is null
         or (e.value -> 'reason' ->> 'code') not in ('count_correction', 'damaged', 'lost', 'found')
         or (e.value -> 'reason' ->> 'text') is not null)
  ) or exists (
    select 1 from jsonb_array_elements(p_items) as e(value)
     where (e.value -> 'reason' ->> 'kind') = 'custom'
       and (nullif(btrim(e.value -> 'reason' ->> 'text'), '') is null
         or (e.value -> 'reason' ->> 'code') is not null)
  ) then
    raise exception using errcode = '22023', message = 'INVALID_ADJUSTMENT_REASON';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as e(value)
     where (e.value ->> 'counted_quantity')::numeric < 0
        or (e.value ->> 'counted_quantity')::numeric > 999999999.999
        or (e.value ->> 'counted_quantity')::numeric <>
             trunc((e.value ->> 'counted_quantity')::numeric, 3)
  ) then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  select count(*) into v_count from jsonb_array_elements(p_items);
  select count(distinct (e.value ->> 'variant_id')::uuid) into v_duplicate_count
    from jsonb_array_elements(p_items) as e(value);
  if v_count <> v_duplicate_count then
    raise exception using errcode = '22023', message = 'DUPLICATE_VARIANT';
  end if;

  v_fingerprint := encode(extensions.digest(convert_to(p_items::text, 'UTF8'), 'sha256'), 'hex');
  insert into private.inventory_mutation_idempotency
    (shop_id, action, idempotency_key, fingerprint)
  values (p_shop_id, 'stock_adjustment', p_idempotency_key, v_fingerprint)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select * into v_saved from private.inventory_mutation_idempotency
     where shop_id = p_shop_id and action = 'stock_adjustment'
       and idempotency_key = p_idempotency_key for update;
    if v_saved.fingerprint <> v_fingerprint then
      raise exception using errcode = 'P0001', message = 'DUPLICATE_REQUEST';
    end if;
    return jsonb_set(v_saved.response, '{meta,duplicate_request}', 'true'::jsonb);
  end if;

  select count(*) into v_found
    from jsonb_to_recordset(p_items) as e(variant_id uuid, counted_quantity numeric, reason jsonb)
    join public.inventory i on i.shop_id = p_shop_id and i.variant_id = e.variant_id
    join public.product_variants v on v.shop_id = p_shop_id and v.id = i.variant_id and v.active
    join public.products p on p.shop_id = p_shop_id and p.id = v.product_id and p.active;
  if v_found <> v_count then
    raise exception using errcode = 'P0002', message = 'VARIANT_OR_INVENTORY_NOT_FOUND';
  end if;

  -- Locks all affected inventory rows in deterministic order for atomic batches.
  perform i.variant_id
    from jsonb_to_recordset(p_items) as e(variant_id uuid, counted_quantity numeric, reason jsonb)
    join public.inventory i on i.shop_id = p_shop_id and i.variant_id = e.variant_id
    order by i.variant_id
    for update of i;

  for v_line in
    select e.variant_id, e.counted_quantity, e.reason,
           i.on_hand as previous_on_hand, i.reserved
      from jsonb_to_recordset(p_items) as e(variant_id uuid, counted_quantity numeric, reason jsonb)
      join public.inventory i on i.shop_id = p_shop_id and i.variant_id = e.variant_id
     order by i.variant_id
  loop
    if v_line.counted_quantity < v_line.reserved then
      raise exception using errcode = 'P0001', message = 'RESERVED_CONFLICT';
    end if;
    if exists (select 1 from public.product_variants v
                where v.id = v_line.variant_id and v.shop_id = p_shop_id
                  and v.sell_mode = 'packaged'
                  and v_line.counted_quantity <> trunc(v_line.counted_quantity)) then
      raise exception using errcode = '22023', message = 'PACK_QUANTITY_MUST_BE_WHOLE';
    end if;

    v_difference := v_line.counted_quantity - v_line.previous_on_hand;
    if v_difference <> 0 then
      update public.inventory
         set on_hand = v_line.counted_quantity, updated_at = now()
       where shop_id = p_shop_id and variant_id = v_line.variant_id;
      insert into public.inventory_ledger (
        shop_id, variant_id, txn_type, on_hand_delta, reserved_delta,
        on_hand_after, reserved_after, ref_type, ref_id, reason_kind,
        reason_code, reason_text, actor_id
      ) values (
        p_shop_id, v_line.variant_id, 'stock_adjustment', v_difference, 0,
        v_line.counted_quantity, v_line.reserved, 'adjustment', p_idempotency_key,
        v_line.reason ->> 'kind', v_line.reason ->> 'code', v_line.reason ->> 'text', v_actor
      );
    end if;

    v_result_items := v_result_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_line.variant_id,
      'previous_on_hand', v_line.previous_on_hand,
      'counted_quantity', v_line.counted_quantity,
      'difference', v_difference,
      'on_hand', v_line.counted_quantity,
      'reason', v_line.reason
    ));
  end loop;

  v_response := jsonb_build_object('ok', true,
    'data', jsonb_build_object('items', v_result_items),
    'meta', jsonb_build_object('duplicate_request', false));
  update private.inventory_mutation_idempotency
     set response = v_response
   where shop_id = p_shop_id and action = 'stock_adjustment'
     and idempotency_key = p_idempotency_key;
  return v_response;
end;
$$;

revoke all on function public.owner_create_product(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.owner_update_product(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.owner_archive_product(uuid, uuid) from public, anon, authenticated;
revoke all on function public.owner_save_product_variant(uuid, uuid, uuid, text, text, text, numeric, text, text, bigint, text) from public, anon, authenticated;
revoke all on function public.owner_set_initial_stock(uuid, uuid, numeric, numeric, uuid) from public, anon, authenticated;
revoke all on function public.owner_set_low_stock_threshold(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.owner_adjust_inventory(uuid, jsonb, uuid) from public, anon, authenticated;

grant execute on function public.owner_create_product(uuid, text, text, text, text) to authenticated;
grant execute on function public.owner_update_product(uuid, uuid, text, text, text, text) to authenticated;
grant execute on function public.owner_archive_product(uuid, uuid) to authenticated;
grant execute on function public.owner_save_product_variant(uuid, uuid, uuid, text, text, text, numeric, text, text, bigint, text) to authenticated;
grant execute on function public.owner_set_initial_stock(uuid, uuid, numeric, numeric, uuid) to authenticated;
grant execute on function public.owner_set_low_stock_threshold(uuid, uuid, numeric) to authenticated;
grant execute on function public.owner_adjust_inventory(uuid, jsonb, uuid) to authenticated;

commit;
