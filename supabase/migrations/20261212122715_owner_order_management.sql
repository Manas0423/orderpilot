-- OrderPilot Phase 3: owner-created orders, transactional confirmation and full payments.
-- Additive only. This migration is prepared for review and has NOT been applied.

begin;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  phone text not null check (btrim(phone) <> ''),
  normalized_phone text not null check (normalized_phone <> ''),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, normalized_phone)
);

create table public.shop_order_counters (
  shop_id uuid primary key references public.shops(id) on delete restrict,
  last_number bigint not null check (last_number > 0)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete restrict,
  channel text not null check (channel in ('customer_message', 'public_catalogue', 'counter', 'owner_created')),
  status text not null default 'draft' check (status in ('draft','needs_clarification','pending_approval','confirmed','rejected','cancelled','completed')),
  display_number text not null,
  customer_id uuid,
  customer_name_snapshot text,
  customer_phone_snapshot text,
  subtotal_paise integer not null default 0 check (subtotal_paise >= 0),
  reason text,
  version integer not null default 1 check (version > 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  completed_at timestamptz,
  closed_at timestamptz,
  unique (shop_id, id),
  unique (shop_id, display_number),
  foreign key (shop_id, customer_id) references public.customers(shop_id, id) on delete restrict,
  check (customer_name_snapshot is null or btrim(customer_name_snapshot) <> ''),
  check (customer_phone_snapshot is null or btrim(customer_phone_snapshot) <> ''),
  check (channel <> 'owner_created' or created_by is not null)
);

create index orders_shop_status_created_idx on public.orders(shop_id, status, created_at desc);
create index orders_shop_customer_idx on public.orders(shop_id, customer_id) where customer_id is not null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid not null,
  line_no integer not null check (line_no > 0),
  variant_id uuid not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price_paise integer not null check (unit_price_paise >= 0),
  line_total_paise integer not null check (line_total_paise >= 0),
  created_at timestamptz not null default now(),
  unique (shop_id, id),
  unique (order_id, line_no),
  foreign key (shop_id, order_id) references public.orders(shop_id, id) on delete restrict,
  foreign key (shop_id, variant_id) references public.product_variants(shop_id, id) on delete restrict
);

create index order_items_shop_variant_idx on public.order_items(shop_id, variant_id);

create table public.order_status_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid not null,
  from_status text check (from_status is null or from_status in ('draft','needs_clarification','pending_approval','confirmed','rejected','cancelled','completed')),
  to_status text not null check (to_status in ('draft','needs_clarification','pending_approval','confirmed','rejected','cancelled','completed')),
  actor_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references public.orders(shop_id, id) on delete restrict
);

create index order_status_events_order_idx on public.order_status_events(shop_id, order_id, created_at);

create table public.order_edit_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  order_version_before integer not null,
  order_version_after integer not null,
  change_kind text not null check (change_kind in ('created','confirmed','payment_recorded','completed','cancelled')),
  before_snapshot jsonb,
  after_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references public.orders(shop_id, id) on delete restrict
);

create index order_edit_events_order_idx on public.order_edit_events(shop_id, order_id, created_at);

create table public.order_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid not null,
  amount_paise integer not null check (amount_paise >= 0),
  method text not null check (method in ('cash','upi','card','other')),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  unique (shop_id, order_id),
  foreign key (shop_id, order_id) references public.orders(shop_id, id) on delete restrict
);

create table private.owner_order_create_idempotency (
  shop_id uuid not null references public.shops(id) on delete restrict,
  idempotency_key uuid not null,
  fingerprint text not null,
  order_id uuid,
  created_at timestamptz not null default now(),
  primary key (shop_id, idempotency_key),
  foreign key (shop_id, order_id) references public.orders(shop_id, id) on delete restrict
);

revoke all on table private.owner_order_create_idempotency from public, anon, authenticated;

create or replace function public.prevent_order_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'order audit and payment history is append-only';
end;
$$;

revoke all on function public.prevent_order_history_mutation() from public, anon, authenticated;

create trigger order_status_events_append_only
  before update or delete on public.order_status_events
  for each row execute function public.prevent_order_history_mutation();
create trigger order_edit_events_append_only
  before update or delete on public.order_edit_events
  for each row execute function public.prevent_order_history_mutation();
create trigger order_payments_append_only
  before update or delete on public.order_payments
  for each row execute function public.prevent_order_history_mutation();

alter table public.customers enable row level security;
alter table public.shop_order_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_events enable row level security;
alter table public.order_edit_events enable row level security;
alter table public.order_payments enable row level security;

revoke all on table public.customers, public.shop_order_counters, public.orders,
  public.order_items, public.order_status_events, public.order_edit_events,
  public.order_payments from public, anon, authenticated;
grant select on public.customers, public.orders, public.order_items,
  public.order_status_events, public.order_edit_events, public.order_payments
  to authenticated;

create policy customers_owner_select on public.customers
  for select to authenticated using ((select private.is_shop_member(shop_id)));
create policy orders_owner_select on public.orders
  for select to authenticated using ((select private.is_shop_member(shop_id)));
create policy order_items_owner_select on public.order_items
  for select to authenticated using ((select private.is_shop_member(shop_id)));
create policy order_status_events_owner_select on public.order_status_events
  for select to authenticated using ((select private.is_shop_member(shop_id)));
create policy order_edit_events_owner_select on public.order_edit_events
  for select to authenticated using ((select private.is_shop_member(shop_id)));
create policy order_payments_owner_select on public.order_payments
  for select to authenticated using ((select private.is_shop_member(shop_id)));

create or replace function public.owner_create_order(
  p_shop_id uuid,
  p_items jsonb,
  p_idempotency_key uuid,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_customer_id uuid default null,
  p_save_customer boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_item jsonb;
  v_variant_id uuid;
  v_quantity numeric;
  v_price integer;
  v_line_total bigint;
  v_subtotal bigint := 0;
  v_line_no integer := 0;
  v_order_id uuid;
  v_display_number text;
  v_customer_id uuid := p_customer_id;
  v_customer_name text := nullif(btrim(p_customer_name), '');
  v_customer_phone text := nullif(btrim(p_customer_phone), '');
  v_normalized_phone text;
  v_fingerprint text;
  v_saved private.owner_order_create_idempotency%rowtype;
  v_existing_order jsonb;
begin
  if v_actor is null or p_shop_id is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if p_idempotency_key is null then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'ORDER_ITEMS_REQUIRED';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'ORDER_ITEMS_REQUIRED';
  end if;
  if p_save_customer and (v_customer_name is null or v_customer_phone is null) then
    raise exception using errcode = '22023', message = 'CUSTOMER_PROFILE_REQUIRES_NAME_AND_PHONE';
  end if;
  if v_customer_name is not null and char_length(v_customer_name) > 160 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  if v_customer_phone is not null and char_length(v_customer_phone) > 40 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  v_fingerprint := encode(extensions.digest(convert_to(jsonb_build_object(
    'v', 1, 'items', p_items, 'customer_name', v_customer_name,
    'customer_phone', v_customer_phone, 'customer_id', p_customer_id,
    'save_customer', p_save_customer
  )::text, 'UTF8'), 'sha256'), 'hex');
  insert into private.owner_order_create_idempotency(shop_id, idempotency_key, fingerprint)
  values (p_shop_id, p_idempotency_key, v_fingerprint)
  on conflict (shop_id, idempotency_key) do nothing;
  if not found then
    select * into v_saved from private.owner_order_create_idempotency
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key for update;
    if v_saved.fingerprint <> v_fingerprint then
      raise exception using errcode = 'P0001', message = 'DUPLICATE_REQUEST';
    end if;
    if v_saved.order_id is null then
      raise exception using errcode = 'P0001', message = 'DUPLICATE_REQUEST';
    end if;
    select jsonb_build_object('id', o.id, 'display_number', o.display_number,
      'status', o.status, 'subtotal_paise', o.subtotal_paise, 'version', o.version,
      'duplicate_request', true) into v_existing_order
      from public.orders o where o.shop_id = p_shop_id and o.id = v_saved.order_id;
    return v_existing_order;
  end if;

  if p_save_customer then
    v_normalized_phone := lower(regexp_replace(v_customer_phone, '[[:space:]().-]', '', 'g'));
    if v_normalized_phone = '' then
      raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
    end if;
    insert into public.customers(shop_id, name, phone, normalized_phone)
    values (p_shop_id, v_customer_name, v_customer_phone, v_normalized_phone)
    on conflict (shop_id, normalized_phone) do update
      set name = excluded.name, phone = excluded.phone, archived_at = null
    returning id, name, phone into v_customer_id, v_customer_name, v_customer_phone;
  elsif v_customer_id is not null then
    select c.name, c.phone into v_customer_name, v_customer_phone
      from public.customers c
      where c.shop_id = p_shop_id and c.id = v_customer_id and c.archived_at is null;
    if not found then
      raise exception using errcode = 'P0002', message = 'CUSTOMER_NOT_FOUND';
    end if;
  end if;

  insert into public.shop_order_counters(shop_id, last_number) values (p_shop_id, 1)
  on conflict (shop_id) do update set last_number = public.shop_order_counters.last_number + 1
  returning last_number into v_line_no;
  v_display_number := 'ORD-' || lpad(v_line_no::text, 4, '0');
  v_line_no := 0;

  insert into public.orders(shop_id, channel, status, display_number, customer_id,
    customer_name_snapshot, customer_phone_snapshot, created_by)
  values (p_shop_id, 'owner_created', 'draft', v_display_number, v_customer_id,
    v_customer_name, v_customer_phone, v_actor)
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_line_no := v_line_no + 1;
    begin
      v_variant_id := (v_item->>'variant_id')::uuid;
      v_quantity := (v_item->>'quantity')::numeric;
    exception when others then
      raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
    end;
    if v_variant_id is null or v_quantity is null or v_quantity <= 0
       or v_quantity <> trunc(v_quantity, 3)
       or v_quantity > 999999999.999 then
      raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
    end if;
    select pv.price_paise into v_price
      from public.product_variants pv
      join public.products p on p.shop_id = pv.shop_id and p.id = pv.product_id
      where pv.shop_id = p_shop_id and pv.id = v_variant_id
        and pv.active and p.active;
    if not found then
      raise exception using errcode = 'P0002', message = 'VARIANT_NOT_FOUND';
    end if;
    if exists (select 1 from public.product_variants pv
        where pv.shop_id = p_shop_id and pv.id = v_variant_id
          and pv.sell_mode = 'packaged' and v_quantity <> trunc(v_quantity)) then
      raise exception using errcode = '22023', message = 'PACK_QUANTITY_MUST_BE_WHOLE';
    end if;
    v_line_total := round(v_quantity * v_price)::bigint;
    if v_line_total > 2147483647 then
      raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
    end if;
    v_subtotal := v_subtotal + v_line_total;
    if v_subtotal > 2147483647 then
      raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
    end if;
    insert into public.order_items(shop_id, order_id, line_no, variant_id,
      quantity, unit_price_paise, line_total_paise)
    values (p_shop_id, v_order_id, v_line_no, v_variant_id,
      v_quantity, v_price, v_line_total::integer);
  end loop;

  update public.orders set subtotal_paise = v_subtotal::integer,
    status = 'pending_approval' where shop_id = p_shop_id and id = v_order_id;
  insert into public.order_status_events(shop_id, order_id, from_status, to_status, actor_id)
  values (p_shop_id, v_order_id, null, 'draft', v_actor),
         (p_shop_id, v_order_id, 'draft', 'pending_approval', v_actor);
  insert into public.order_edit_events(shop_id, order_id, actor_id,
    order_version_before, order_version_after, change_kind, before_snapshot, after_snapshot)
  values (p_shop_id, v_order_id, v_actor, 0, 1, 'created', null,
    jsonb_build_object('display_number', v_display_number,
      'customer_name_snapshot', v_customer_name,
      'customer_phone_snapshot', v_customer_phone,
      'subtotal_paise', v_subtotal, 'items', (
        select jsonb_agg(jsonb_build_object('line_no', oi.line_no,
          'variant_id', oi.variant_id, 'quantity', oi.quantity,
          'unit_price_paise', oi.unit_price_paise, 'line_total_paise', oi.line_total_paise)
          order by oi.line_no)
        from public.order_items oi where oi.shop_id = p_shop_id and oi.order_id = v_order_id
      )));
  update private.owner_order_create_idempotency set order_id = v_order_id
    where shop_id = p_shop_id and idempotency_key = p_idempotency_key;

  return jsonb_build_object('id', v_order_id, 'display_number', v_display_number,
    'status', 'pending_approval', 'subtotal_paise', v_subtotal, 'version', 1,
    'duplicate_request', false);
end;
$$;

create or replace function public.owner_confirm_order(
  p_shop_id uuid, p_order_id uuid, p_expected_version integer, p_acknowledge_low_stock boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_line record;
  v_on_hand numeric(12,3);
  v_reserved numeric(12,3);
  v_threshold numeric(12,3);
  v_available numeric(12,3);
  v_shortages jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;
  v_reserved_items jsonb := '[]'::jsonb;
begin
  if v_actor is null or p_shop_id is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  select * into v_order from public.orders
    where shop_id = p_shop_id and id = p_order_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
  if v_order.status = 'confirmed' then
    return jsonb_build_object('id', v_order.id, 'display_number', v_order.display_number,
      'status', v_order.status, 'version', v_order.version, 'duplicate_request', true);
  end if;
  if v_order.status <> 'pending_approval' then
    raise exception using errcode = 'P0001', message = 'INVALID_STATE';
  end if;
  if v_order.version <> p_expected_version then
    raise exception using errcode = 'P0001', message = 'VERSION_CONFLICT';
  end if;

  if not exists (select 1 from public.order_items oi
      where oi.shop_id = p_shop_id and oi.order_id = p_order_id)
     or exists (select 1 from public.order_items oi
      left join public.product_variants pv on pv.shop_id = oi.shop_id and pv.id = oi.variant_id and pv.active
      left join public.products p on p.shop_id = pv.shop_id and p.id = pv.product_id and p.active
      where oi.shop_id = p_shop_id and oi.order_id = p_order_id
        and (pv.id is null or p.id is null)) then
    raise exception using errcode = 'P0001', message = 'UNRESOLVED_ITEMS';
  end if;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::numeric(12,3) as quantity,
      min(oi.line_no) as first_line
    from public.order_items oi
    join public.product_variants pv on pv.shop_id = oi.shop_id and pv.id = oi.variant_id and pv.active
    join public.products p on p.shop_id = pv.shop_id and p.id = pv.product_id and p.active
    where oi.shop_id = p_shop_id and oi.order_id = p_order_id
    group by oi.variant_id order by oi.variant_id
  loop
    select i.on_hand, i.reserved, i.low_stock_threshold
      into v_on_hand, v_reserved, v_threshold
      from public.inventory i where i.shop_id = p_shop_id and i.variant_id = v_line.variant_id
      for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'VARIANT_OR_INVENTORY_NOT_FOUND';
    end if;
    v_available := v_on_hand - v_reserved;
    if v_available < v_line.quantity then
      v_shortages := v_shortages || jsonb_build_array(jsonb_build_object(
        'variant_id', v_line.variant_id, 'requested', v_line.quantity, 'available', v_available));
    elsif v_available <= v_threshold then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'variant_id', v_line.variant_id, 'available', v_available, 'threshold', v_threshold));
    end if;
  end loop;
  if jsonb_array_length(v_shortages) > 0 then
    raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK', detail = v_shortages::text;
  end if;
  if jsonb_array_length(v_warnings) > 0 and not coalesce(p_acknowledge_low_stock, false) then
    raise exception using errcode = 'P0001', message = 'LOW_STOCK_NOT_ACKNOWLEDGED', detail = v_warnings::text;
  end if;
  if not exists (select 1 from public.order_items where shop_id = p_shop_id and order_id = p_order_id) then
    raise exception using errcode = 'P0001', message = 'UNRESOLVED_ITEMS';
  end if;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::numeric(12,3) as quantity
    from public.order_items oi where oi.shop_id = p_shop_id and oi.order_id = p_order_id
    group by oi.variant_id order by oi.variant_id
  loop
    update public.inventory set reserved = reserved + v_line.quantity, updated_at = now()
      where shop_id = p_shop_id and variant_id = v_line.variant_id;
    select i.on_hand, i.reserved into v_on_hand, v_reserved from public.inventory i
      where i.shop_id = p_shop_id and i.variant_id = v_line.variant_id;
    insert into public.inventory_ledger(shop_id, variant_id, txn_type,
      on_hand_delta, reserved_delta, on_hand_after, reserved_after,
      ref_type, ref_id, actor_id)
    values (p_shop_id, v_line.variant_id, 'reserve', 0, v_line.quantity,
      v_on_hand, v_reserved, 'order', p_order_id, v_actor);
    v_reserved_items := v_reserved_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_line.variant_id, 'quantity', v_line.quantity));
  end loop;

  update public.orders set status = 'confirmed', confirmed_at = now(), version = version + 1
    where shop_id = p_shop_id and id = p_order_id returning * into v_order;
  insert into public.order_status_events(shop_id, order_id, from_status, to_status, actor_id)
    values (p_shop_id, p_order_id, 'pending_approval', 'confirmed', v_actor);
  insert into public.order_edit_events(shop_id, order_id, actor_id,
    order_version_before, order_version_after, change_kind, before_snapshot, after_snapshot)
  values (p_shop_id, p_order_id, v_actor, v_order.version - 1, v_order.version,
    'confirmed', jsonb_build_object('status','pending_approval'),
    jsonb_build_object('status','confirmed','reserved',v_reserved_items));
  return jsonb_build_object('id', v_order.id, 'display_number', v_order.display_number,
    'status', v_order.status, 'version', v_order.version, 'reserved', v_reserved_items,
    'low_stock_warnings', v_warnings, 'duplicate_request', false);
end;
$$;

create or replace function public.owner_record_full_payment(
  p_shop_id uuid, p_order_id uuid, p_method text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_payment public.order_payments%rowtype;
begin
  if v_actor is null or p_shop_id is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if p_method is null or p_method not in ('cash','upi','card','other') then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;
  select * into v_order from public.orders
    where shop_id = p_shop_id and id = p_order_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
  if v_order.status <> 'confirmed' then
    raise exception using errcode = 'P0001', message = 'INVALID_STATE';
  end if;
  select * into v_payment from public.order_payments
    where shop_id = p_shop_id and order_id = p_order_id;
  if found then
    if v_payment.method = p_method and v_payment.amount_paise = v_order.subtotal_paise then
      return jsonb_build_object('order_id', p_order_id, 'amount_paise', v_payment.amount_paise,
        'method', v_payment.method, 'duplicate_request', true);
    end if;
    raise exception using errcode = 'P0001', message = 'PAYMENT_ALREADY_RECORDED';
  end if;
  if v_order.subtotal_paise = 0 and p_method <> 'other' then
    raise exception using errcode = '22023', message = 'ZERO_TOTAL_REQUIRES_OTHER';
  end if;
  insert into public.order_payments(shop_id, order_id, amount_paise, method, recorded_by)
    values (p_shop_id, p_order_id, v_order.subtotal_paise, p_method, v_actor)
    returning * into v_payment;
  insert into public.order_edit_events(shop_id, order_id, actor_id,
    order_version_before, order_version_after, change_kind, before_snapshot, after_snapshot)
  values (p_shop_id, p_order_id, v_actor, v_order.version, v_order.version,
    'payment_recorded', null,
    jsonb_build_object('amount_paise', v_payment.amount_paise, 'method', v_payment.method));
  return jsonb_build_object('order_id', p_order_id, 'amount_paise', v_payment.amount_paise,
    'method', v_payment.method, 'duplicate_request', false);
end;
$$;

create or replace function public.owner_complete_order(p_shop_id uuid, p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_line record;
  v_on_hand numeric(12,3);
  v_reserved numeric(12,3);
  v_payment integer;
begin
  if v_actor is null or p_shop_id is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  select * into v_order from public.orders
    where shop_id = p_shop_id and id = p_order_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
  if v_order.status = 'completed' then
    return jsonb_build_object('id', v_order.id, 'status', 'completed',
      'version', v_order.version, 'duplicate_request', true);
  end if;
  if v_order.status <> 'confirmed' then
    raise exception using errcode = 'P0001', message = 'INVALID_STATE';
  end if;
  select amount_paise into v_payment from public.order_payments
    where shop_id = p_shop_id and order_id = p_order_id;
  if v_payment is distinct from v_order.subtotal_paise then
    raise exception using errcode = 'P0001', message = 'FULL_PAYMENT_REQUIRED';
  end if;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::numeric(12,3) as quantity
    from public.order_items oi where oi.shop_id = p_shop_id and oi.order_id = p_order_id
    group by oi.variant_id order by oi.variant_id
  loop
    select i.on_hand, i.reserved into v_on_hand, v_reserved
      from public.inventory i where i.shop_id = p_shop_id and i.variant_id = v_line.variant_id
      for update;
    if not found or v_on_hand < v_line.quantity or v_reserved < v_line.quantity then
      raise exception using errcode = 'P0001', message = 'INTEGRITY_ERROR';
    end if;
    update public.inventory set on_hand = on_hand - v_line.quantity,
      reserved = reserved - v_line.quantity, updated_at = now()
      where shop_id = p_shop_id and variant_id = v_line.variant_id;
    insert into public.inventory_ledger(shop_id, variant_id, txn_type,
      on_hand_delta, reserved_delta, on_hand_after, reserved_after,
      ref_type, ref_id, actor_id)
    values (p_shop_id, v_line.variant_id, 'complete_sale', -v_line.quantity,
      -v_line.quantity, v_on_hand - v_line.quantity, v_reserved - v_line.quantity,
      'order', p_order_id, v_actor);
  end loop;
  update public.orders set status = 'completed', completed_at = now(), version = version + 1
    where shop_id = p_shop_id and id = p_order_id returning * into v_order;
  insert into public.order_status_events(shop_id, order_id, from_status, to_status, actor_id)
    values (p_shop_id, p_order_id, 'confirmed', 'completed', v_actor);
  insert into public.order_edit_events(shop_id, order_id, actor_id,
    order_version_before, order_version_after, change_kind, before_snapshot, after_snapshot)
  values (p_shop_id, p_order_id, v_actor, v_order.version - 1, v_order.version,
    'completed', jsonb_build_object('status','confirmed'), jsonb_build_object('status','completed'));
  return jsonb_build_object('id', v_order.id, 'status', 'completed',
    'version', v_order.version, 'duplicate_request', false);
end;
$$;

create or replace function public.owner_cancel_order(
  p_shop_id uuid, p_order_id uuid, p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_line record;
  v_on_hand numeric(12,3);
  v_reserved numeric(12,3);
  v_released_items jsonb := '[]'::jsonb;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_actor is null or p_shop_id is null or not private.is_shop_member(p_shop_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception using errcode = '22023', message = 'VALIDATION_ERROR';
  end if;

  select * into v_order from public.orders
    where shop_id = p_shop_id and id = p_order_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'NOT_FOUND'; end if;
  if v_order.status = 'cancelled' then
    return jsonb_build_object('id', v_order.id, 'status', 'cancelled',
      'version', v_order.version, 'duplicate_request', true);
  end if;
  if v_order.status <> 'confirmed' then
    raise exception using errcode = 'P0001', message = 'INVALID_STATE';
  end if;
  if exists (select 1 from public.order_payments
      where shop_id = p_shop_id and order_id = p_order_id) then
    raise exception using errcode = 'P0001', message = 'PAYMENT_REVERSAL_REQUIRED';
  end if;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::numeric(12,3) as quantity
    from public.order_items oi
    where oi.shop_id = p_shop_id and oi.order_id = p_order_id
    group by oi.variant_id order by oi.variant_id
  loop
    select i.on_hand, i.reserved into v_on_hand, v_reserved
      from public.inventory i
      where i.shop_id = p_shop_id and i.variant_id = v_line.variant_id
      for update;
    if not found or v_reserved < v_line.quantity then
      raise exception using errcode = 'P0001', message = 'INTEGRITY_ERROR';
    end if;

    update public.inventory set reserved = reserved - v_line.quantity, updated_at = now()
      where shop_id = p_shop_id and variant_id = v_line.variant_id;
    insert into public.inventory_ledger(shop_id, variant_id, txn_type,
      on_hand_delta, reserved_delta, on_hand_after, reserved_after,
      ref_type, ref_id, actor_id)
    values (p_shop_id, v_line.variant_id, 'release', 0, -v_line.quantity,
      v_on_hand, v_reserved - v_line.quantity, 'order', p_order_id, v_actor);
    v_released_items := v_released_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_line.variant_id, 'quantity', v_line.quantity));
  end loop;

  update public.orders set status = 'cancelled', closed_at = now(), reason = v_reason,
    version = version + 1
    where shop_id = p_shop_id and id = p_order_id returning * into v_order;
  insert into public.order_status_events(shop_id, order_id, from_status, to_status, actor_id)
    values (p_shop_id, p_order_id, 'confirmed', 'cancelled', v_actor);
  insert into public.order_edit_events(shop_id, order_id, actor_id,
    order_version_before, order_version_after, change_kind, before_snapshot, after_snapshot)
  values (p_shop_id, p_order_id, v_actor, v_order.version - 1, v_order.version,
    'cancelled', jsonb_build_object('status','confirmed'),
    jsonb_build_object('status','cancelled','reason',v_reason,'released',v_released_items));
  return jsonb_build_object('id', v_order.id, 'status', v_order.status,
    'version', v_order.version, 'released', v_released_items, 'duplicate_request', false);
end;
$$;

revoke all on function public.owner_create_order(uuid, jsonb, uuid, text, text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.owner_confirm_order(uuid, uuid, integer, boolean) from public, anon, authenticated;
revoke all on function public.owner_record_full_payment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.owner_complete_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.owner_cancel_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.owner_create_order(uuid, jsonb, uuid, text, text, uuid, boolean) to authenticated;
grant execute on function public.owner_confirm_order(uuid, uuid, integer, boolean) to authenticated;
grant execute on function public.owner_record_full_payment(uuid, uuid, text) to authenticated;
grant execute on function public.owner_complete_order(uuid, uuid) to authenticated;
grant execute on function public.owner_cancel_order(uuid, uuid, text) to authenticated;

commit;
