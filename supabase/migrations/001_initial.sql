-- House of Goths core schema. Run this file in the Supabase SQL editor.
create extension if not exists "pgcrypto";
create type public.user_role as enum ('owner','manager');
create type public.order_kind as enum ('regular','preorder');
create type public.order_status as enum ('new','confirmed','processing','shipped','delivered','cancelled','returned','awaiting_stock','partially_available','ready_for_fulfillment');
create type public.payment_status as enum ('unpaid','partial','paid','refunded');
create type public.movement_type as enum ('initial','purchase','reservation','delivery','cancellation_release','return','damaged','adjustment');

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text not null, role user_role not null default 'manager', is_active boolean not null default true, created_at timestamptz not null default now());
create table public.product_categories (id uuid primary key default gen_random_uuid(), name text not null unique, archived_at timestamptz, created_at timestamptz not null default now());
create table public.customer_categories (id uuid primary key default gen_random_uuid(), name text not null unique, archived_at timestamptz, created_at timestamptz not null default now());
create table public.customers (id uuid primary key default gen_random_uuid(), full_name text not null, phone text not null unique, address text, category_id uuid references public.customer_categories(id), notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.products (id uuid primary key default gen_random_uuid(), sku text not null unique default ('HOG-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))), name text not null, category_id uuid references public.product_categories(id), description text, purchase_price numeric(12,2) not null check(purchase_price >= 0), selling_price numeric(12,2) not null check(selling_price > 0), physical_stock integer not null default 0 check(physical_stock >= 0), reserved_stock integer not null default 0 check(reserved_stock >= 0 and reserved_stock <= physical_stock), low_stock_threshold integer not null default 2 check(low_stock_threshold >= 0), image_url text, archived_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.orders (id uuid primary key default gen_random_uuid(), order_number text not null unique default ('HOG-O-' || to_char(now(),'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,5))), kind order_kind not null default 'regular', customer_id uuid not null references public.customers(id), status order_status not null default 'new', payment_status payment_status not null default 'unpaid', order_date date not null default current_date, delivery_charge numeric(12,2) not null default 0 check(delivery_charge >= 0), subtotal numeric(12,2) not null default 0, total numeric(12,2) not null default 0, payment_method text, delivery_address text, customer_notes text, internal_notes text, expected_stock_date date, created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.order_items (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade, product_id uuid not null references public.products(id), quantity integer not null check(quantity > 0), allocated_quantity integer not null default 0 check(allocated_quantity >= 0 and allocated_quantity <= quantity), selling_price numeric(12,2) not null check(selling_price >= 0), purchase_cost_snapshot numeric(12,2) not null check(purchase_cost_snapshot >= 0));
create table public.stock_purchases (id uuid primary key default gen_random_uuid(), purchase_number text not null unique default ('HOG-P-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))), supplier_name text, purchase_date date not null default current_date, notes text, created_by uuid references public.profiles(id), created_at timestamptz not null default now());
create table public.stock_purchase_items (id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.stock_purchases(id) on delete cascade, product_id uuid not null references public.products(id), quantity integer not null check(quantity > 0), unit_cost numeric(12,2) not null check(unit_cost >= 0));
create table public.stock_movements (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id), order_id uuid references public.orders(id), purchase_id uuid references public.stock_purchases(id), type movement_type not null, physical_delta integer not null default 0, reserved_delta integer not null default 0, note text, created_by uuid references public.profiles(id), created_at timestamptz not null default now());
create table public.payments (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade, amount numeric(12,2) not null check(amount > 0), method text not null, paid_at timestamptz not null default now(), notes text, recorded_by uuid references public.profiles(id));
create table public.expenses (id uuid primary key default gen_random_uuid(), title text not null, category text not null, amount numeric(12,2) not null check(amount > 0), expense_date date not null default current_date, notes text, created_by uuid references public.profiles(id), created_at timestamptz not null default now());
create table public.activity_logs (id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id), entity_type text not null, entity_id uuid not null, action text not null, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create table public.business_settings (id boolean primary key default true check(id), business_name text not null default 'House of Goths', currency text not null default 'BDT', default_delivery_charge numeric(12,2) not null default 0, default_low_stock_threshold integer not null default 2, contact_details text, logo_url text);

create index on public.orders(status, order_date); create index on public.order_items(product_id); create index on public.stock_movements(product_id, created_at desc); create index on public.products(category_id) where archived_at is null;
alter table public.profiles enable row level security; alter table public.products enable row level security; alter table public.customers enable row level security; alter table public.orders enable row level security; alter table public.order_items enable row level security; alter table public.stock_purchases enable row level security; alter table public.stock_purchase_items enable row level security; alter table public.stock_movements enable row level security; alter table public.payments enable row level security; alter table public.expenses enable row level security; alter table public.product_categories enable row level security; alter table public.customer_categories enable row level security; alter table public.activity_logs enable row level security; alter table public.business_settings enable row level security;
create function public.is_active_staff() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id=auth.uid() and is_active) $$;
create function public.is_owner() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='owner' and is_active) $$;
create policy "staff all data" on public.products for all using (is_active_staff()) with check (is_active_staff());
create policy "staff all customers" on public.customers for all using (is_active_staff()) with check (is_active_staff());
create policy "staff all orders" on public.orders for all using (is_active_staff()) with check (is_active_staff());
create policy "staff all items" on public.order_items for all using (is_active_staff()) with check (is_active_staff());
create policy "staff purchases" on public.stock_purchases for all using (is_active_staff()) with check (is_active_staff());
create policy "staff purchase items" on public.stock_purchase_items for all using (is_active_staff()) with check (is_active_staff());
create policy "staff movements" on public.stock_movements for select using (is_active_staff());
create policy "staff payments" on public.payments for all using (is_active_staff()) with check (is_active_staff());
create policy "staff expenses" on public.expenses for all using (is_active_staff()) with check (is_active_staff());
create policy "staff product cats" on public.product_categories for all using (is_active_staff()) with check (is_active_staff());
create policy "staff customer cats" on public.customer_categories for all using (is_active_staff()) with check (is_active_staff());
create policy "staff settings read" on public.business_settings for select using (is_active_staff()); create policy "owner settings" on public.business_settings for all using (is_owner()) with check (is_owner());
create policy "profile own" on public.profiles for select using (id=auth.uid() or is_owner()); create policy "owner profiles" on public.profiles for all using (is_owner()) with check (is_owner()); create policy "activity read" on public.activity_logs for select using(is_active_staff());

-- Atomic state transition. Locks product rows so competing confirmations cannot oversell.
create or replace function public.transition_order(p_order uuid, p_next order_status) returns void language plpgsql security definer as $$
declare v_order public.orders%rowtype; v_item record; v_allowed boolean := false;
begin
 select * into v_order from public.orders where id=p_order for update; if not found then raise exception 'Order not found'; end if;
 v_allowed := (v_order.status='new' and p_next in ('confirmed','cancelled')) or (v_order.status='confirmed' and p_next in ('processing','cancelled')) or (v_order.status='processing' and p_next in ('shipped','cancelled')) or (v_order.status='shipped' and p_next in ('delivered','cancelled'));
 if not v_allowed then raise exception 'Invalid status transition from % to %', v_order.status, p_next; end if;
 if p_next='confirmed' then
  for v_item in select oi.*, p.physical_stock, p.reserved_stock from public.order_items oi join public.products p on p.id=oi.product_id where oi.order_id=p_order for update of p loop
   if v_item.physical_stock-v_item.reserved_stock < v_item.quantity then raise exception 'Insufficient available stock'; end if;
   update public.products set reserved_stock=reserved_stock+v_item.quantity, updated_at=now() where id=v_item.product_id;
   insert into public.stock_movements(product_id,order_id,type,reserved_delta,note,created_by) values(v_item.product_id,p_order,'reservation',v_item.quantity,'Order confirmed',auth.uid());
  end loop;
 elsif p_next='delivered' then
  for v_item in select * from public.order_items where order_id=p_order loop
   update public.products set physical_stock=physical_stock-v_item.quantity,reserved_stock=reserved_stock-v_item.quantity,updated_at=now() where id=v_item.product_id;
   insert into public.stock_movements(product_id,order_id,type,physical_delta,reserved_delta,note,created_by) values(v_item.product_id,p_order,'delivery',-v_item.quantity,-v_item.quantity,'Order delivered',auth.uid());
  end loop;
 elsif p_next='cancelled' and v_order.status <> 'new' then
  for v_item in select * from public.order_items where order_id=p_order loop
   update public.products set reserved_stock=reserved_stock-v_item.quantity,updated_at=now() where id=v_item.product_id;
   insert into public.stock_movements(product_id,order_id,type,reserved_delta,note,created_by) values(v_item.product_id,p_order,'cancellation_release',-v_item.quantity,'Order cancelled',auth.uid());
  end loop;
 end if;
 update public.orders set status=p_next,updated_by=auth.uid(),updated_at=now() where id=p_order;
 insert into public.activity_logs(actor_id,entity_type,entity_id,action) values(auth.uid(),'order',p_order,'status_changed');
end $$;

create or replace function public.record_stock_purchase(p_purchase uuid) returns void language plpgsql security definer as $$ declare i record; begin
 for i in select * from public.stock_purchase_items where purchase_id=p_purchase loop
  update public.products set physical_stock=physical_stock+i.quantity,purchase_price=i.unit_cost,updated_at=now() where id=i.product_id;
  insert into public.stock_movements(product_id,purchase_id,type,physical_delta,note,created_by) values(i.product_id,p_purchase,'purchase',i.quantity,'Stock purchase',auth.uid());
 end loop; end $$;
