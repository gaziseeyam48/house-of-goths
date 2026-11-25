-- Audit remediation. Apply AFTER 001_initial.sql.
-- All state-changing inventory work is performed only through the RPCs below.

create or replace function public.require_active_staff() returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_staff() then raise exception 'Active staff account required'; end if;
end $$;

-- SECURITY DEFINER functions must never be executable by anonymous users.
revoke all on function public.transition_order(uuid, public.order_status) from public, anon;
revoke all on function public.record_stock_purchase(uuid) from public, anon;
grant execute on function public.transition_order(uuid, public.order_status) to authenticated;

drop policy if exists "staff all orders" on public.orders;
drop policy if exists "staff all items" on public.order_items;
drop policy if exists "staff purchases" on public.stock_purchases;
drop policy if exists "staff purchase items" on public.stock_purchase_items;
drop policy if exists "staff movements" on public.stock_movements;
drop policy if exists "staff payments" on public.payments;
drop policy if exists "staff expenses" on public.expenses;
create policy "staff read orders" on public.orders for select using (public.is_active_staff());
create policy "staff read order items" on public.order_items for select using (public.is_active_staff());
create policy "staff read purchases" on public.stock_purchases for select using (public.is_active_staff());
create policy "staff read purchase items" on public.stock_purchase_items for select using (public.is_active_staff());
create policy "staff read movements" on public.stock_movements for select using (public.is_active_staff());
create policy "staff read payments" on public.payments for select using (public.is_active_staff());
create policy "owner manages expenses" on public.expenses for all using (public.is_owner()) with check (public.is_owner());

-- A staff member cannot insert a forged purchase/order directly; the RPCs assign actor IDs.
create or replace function public.create_order(
  p_customer uuid, p_kind public.order_kind, p_items jsonb, p_delivery numeric default 0,
  p_method text default null, p_address text default null, p_expected date default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_item jsonb; v_product public.products%rowtype; v_qty integer; v_subtotal numeric := 0; v_status public.order_status;
begin
  perform public.require_active_staff();
  if p_delivery < 0 or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Invalid order input'; end if;
  if not exists(select 1 from public.customers where id=p_customer) then raise exception 'Customer not found'; end if;
  v_status := case when p_kind='preorder' then 'awaiting_stock' else 'new' end;
  insert into public.orders(customer_id,kind,status,delivery_charge,subtotal,total,payment_method,delivery_address,expected_stock_date,created_by,updated_by)
  values(p_customer,p_kind,v_status,p_delivery,0,p_delivery,p_method,p_address,p_expected,auth.uid(),auth.uid()) returning id into v_order;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 or (v_item->>'product_id') is null then raise exception 'Each line needs a product and positive quantity'; end if;
    select * into v_product from public.products where id=(v_item->>'product_id')::uuid and archived_at is null for share;
    if not found then raise exception 'Product not found or archived'; end if;
    insert into public.order_items(order_id,product_id,quantity,selling_price,purchase_cost_snapshot)
    values(v_order,v_product.id,v_qty,coalesce((v_item->>'selling_price')::numeric,v_product.selling_price),v_product.purchase_price);
    v_subtotal := v_subtotal + coalesce((v_item->>'selling_price')::numeric,v_product.selling_price)*v_qty;
  end loop;
  update public.orders set subtotal=v_subtotal,total=v_subtotal+p_delivery where id=v_order;
  insert into public.activity_logs(actor_id,entity_type,entity_id,action) values(auth.uid(),'order',v_order,'created');
  if p_kind='preorder' then perform public.refresh_preorder_status(v_order); end if;
  return v_order;
end $$;

create or replace function public.refresh_preorder_status(p_order uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders%rowtype; v_available boolean := true; v_any boolean := false; i record;
begin
 select * into v_order from public.orders where id=p_order for update;
 if not found or v_order.kind <> 'preorder' or v_order.status in ('cancelled','delivered') then return; end if;
 for i in select oi.quantity,oi.allocated_quantity,p.physical_stock,p.reserved_stock from public.order_items oi join public.products p on p.id=oi.product_id where oi.order_id=p_order loop
   if i.allocated_quantity > 0 then v_any := true; end if;
   if i.allocated_quantity < i.quantity and i.physical_stock-i.reserved_stock < i.quantity-i.allocated_quantity then v_available := false; end if;
 end loop;
 update public.orders set status=case when v_available then 'ready_for_fulfillment' when v_any then 'partially_available' else 'awaiting_stock' end,updated_at=now() where id=p_order;
end $$;

create or replace function public.allocate_preorder(p_order uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_order public.orders%rowtype; i record; v_allocate integer; v_any boolean := false; v_full boolean := true;
begin
 perform public.require_active_staff(); select * into v_order from public.orders where id=p_order for update;
 if not found or v_order.kind <> 'preorder' or v_order.status in ('cancelled','delivered','processing','shipped') then raise exception 'Pre-order cannot be allocated'; end if;
 for i in select oi.*,p.physical_stock,p.reserved_stock from public.order_items oi join public.products p on p.id=oi.product_id where oi.order_id=p_order for update of p loop
   v_allocate := least(i.quantity-i.allocated_quantity, i.physical_stock-i.reserved_stock);
   if v_allocate > 0 then
     update public.products set reserved_stock=reserved_stock+v_allocate,updated_at=now() where id=i.product_id;
     update public.order_items set allocated_quantity=allocated_quantity+v_allocate where id=i.id;
     insert into public.stock_movements(product_id,order_id,type,reserved_delta,note,created_by) values(i.product_id,p_order,'reservation',v_allocate,'Pre-order allocation',auth.uid());
   end if;
 end loop;
 for i in select quantity,allocated_quantity from public.order_items where order_id=p_order loop
   if i.allocated_quantity > 0 then v_any := true; end if; if i.allocated_quantity < i.quantity then v_full := false; end if;
 end loop;
 update public.orders set status=case when v_full then 'ready_for_fulfillment' when v_any then 'partially_available' else 'awaiting_stock' end,updated_by=auth.uid(),updated_at=now() where id=p_order;
end $$;

create or replace function public.transition_order(p_order uuid, p_next public.order_status) returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; i record; v_qty integer; allowed boolean := false;
begin
 perform public.require_active_staff(); select * into o from public.orders where id=p_order for update; if not found then raise exception 'Order not found'; end if;
 if o.kind='regular' then allowed := (o.status='new' and p_next in ('confirmed','cancelled')) or (o.status='confirmed' and p_next in ('processing','cancelled')) or (o.status='processing' and p_next in ('shipped','cancelled')) or (o.status='shipped' and p_next in ('delivered','cancelled'));
 else allowed := (o.status='ready_for_fulfillment' and p_next='processing') or (o.status='partially_available' and p_next='cancelled') or (o.status in ('awaiting_stock','ready_for_fulfillment','processing','shipped') and p_next='cancelled') or (o.status='processing' and p_next='shipped') or (o.status='shipped' and p_next='delivered'); end if;
 if not allowed then raise exception 'Invalid status transition from % to %',o.status,p_next; end if;
 if p_next='confirmed' then
   for i in select oi.*,p.physical_stock,p.reserved_stock from public.order_items oi join public.products p on p.id=oi.product_id where oi.order_id=p_order for update of p loop
     if i.physical_stock-i.reserved_stock<i.quantity then raise exception 'Insufficient available stock'; end if;
     update public.products set reserved_stock=reserved_stock+i.quantity,updated_at=now() where id=i.product_id; update public.order_items set allocated_quantity=quantity where id=i.id;
     insert into public.stock_movements(product_id,order_id,type,reserved_delta,note,created_by) values(i.product_id,p_order,'reservation',i.quantity,'Order confirmed',auth.uid());
   end loop;
 elsif p_next='delivered' then
   for i in select * from public.order_items where order_id=p_order loop
     v_qty:=i.allocated_quantity; if v_qty<>i.quantity then raise exception 'Order is not fully allocated'; end if;
     update public.products set physical_stock=physical_stock-v_qty,reserved_stock=reserved_stock-v_qty,updated_at=now() where id=i.product_id;
     insert into public.stock_movements(product_id,order_id,type,physical_delta,reserved_delta,note,created_by) values(i.product_id,p_order,'delivery',-v_qty,-v_qty,'Order delivered',auth.uid());
   end loop;
 elsif p_next='cancelled' then
   for i in select * from public.order_items where order_id=p_order loop
     if i.allocated_quantity>0 then update public.products set reserved_stock=reserved_stock-i.allocated_quantity,updated_at=now() where id=i.product_id; insert into public.stock_movements(product_id,order_id,type,reserved_delta,note,created_by) values(i.product_id,p_order,'cancellation_release',-i.allocated_quantity,'Order cancelled',auth.uid()); end if;
   end loop;
 end if;
 update public.orders set status=p_next,updated_by=auth.uid(),updated_at=now() where id=p_order; insert into public.activity_logs(actor_id,entity_type,entity_id,action) values(auth.uid(),'order',p_order,'status_changed');
end $$;

create or replace function public.create_stock_purchase(p_supplier text, p_date date, p_notes text, p_items jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_purchase uuid; i jsonb; v_product uuid; v_qty integer; v_cost numeric;
begin
 perform public.require_active_staff(); if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Purchase must have at least one item'; end if;
 insert into public.stock_purchases(supplier_name,purchase_date,notes,created_by) values(p_supplier,coalesce(p_date,current_date),p_notes,auth.uid()) returning id into v_purchase;
 for i in select * from jsonb_array_elements(p_items) loop
   v_product:=(i->>'product_id')::uuid; v_qty:=(i->>'quantity')::integer; v_cost:=(i->>'unit_cost')::numeric;
   if v_qty is null or v_qty<=0 or v_cost is null or v_cost<0 then raise exception 'Invalid purchase line'; end if;
   perform 1 from public.products where id=v_product for update; if not found then raise exception 'Product not found'; end if;
   insert into public.stock_purchase_items(purchase_id,product_id,quantity,unit_cost) values(v_purchase,v_product,v_qty,v_cost);
   update public.products set physical_stock=physical_stock+v_qty,purchase_price=v_cost,updated_at=now() where id=v_product;
   insert into public.stock_movements(product_id,purchase_id,type,physical_delta,note,created_by) values(v_product,v_purchase,'purchase',v_qty,'Stock purchase',auth.uid());
 end loop;
 -- Update the visibility status of every active pre-order; allocation is still explicit.
 for v_product in select id from public.orders where kind='preorder' and status in ('awaiting_stock','partially_available','ready_for_fulfillment') loop perform public.refresh_preorder_status(v_product); end loop;
 return v_purchase;
end $$;

revoke all on function public.create_order(uuid,public.order_kind,jsonb,numeric,text,text,date) from public,anon;
revoke all on function public.allocate_preorder(uuid) from public,anon;
revoke all on function public.create_stock_purchase(text,date,text,jsonb) from public,anon;
grant execute on function public.create_order(uuid,public.order_kind,jsonb,numeric,text,text,date) to authenticated;
grant execute on function public.allocate_preorder(uuid) to authenticated;
grant execute on function public.create_stock_purchase(text,date,text,jsonb) to authenticated;

-- Product metadata remains staff-editable, but stock balances are ledger-controlled.
-- Security-definer stock RPCs run as the migration owner; PostgREST requests run as `authenticated`.
create or replace function public.reject_direct_stock_mutation() returns trigger language plpgsql as $$
begin
  if current_user <> 'postgres' then
    if tg_op = 'INSERT' and (new.physical_stock <> 0 or new.reserved_stock <> 0) then
      raise exception 'Use a stock purchase or adjustment workflow to set stock';
    end if;
    if tg_op = 'UPDATE' and (new.physical_stock <> old.physical_stock or new.reserved_stock <> old.reserved_stock) then
      raise exception 'Stock balances can only be changed through inventory workflows';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_product_stock on public.products;
create trigger protect_product_stock before insert or update on public.products for each row execute function public.reject_direct_stock_mutation();
revoke all on function public.require_active_staff() from public, anon, authenticated;
revoke all on function public.refresh_preorder_status(uuid) from public, anon, authenticated;

-- RLS decides which rows an authenticated user may reach; these grants permit
-- PostgREST to reach the tables in the first place.
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.products to authenticated;
grant select, insert, update on public.customers to authenticated;
grant select, insert, update on public.product_categories, public.customer_categories to authenticated;
grant select on public.orders, public.order_items, public.stock_purchases,
  public.stock_purchase_items, public.stock_movements, public.payments,
  public.activity_logs, public.business_settings to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
