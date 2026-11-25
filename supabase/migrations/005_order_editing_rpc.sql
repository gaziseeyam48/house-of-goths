-- Phase 3: Atomic Order Editing RPC with reservation adjustments.
-- Apply AFTER 004_storage_bucket.sql.

create or replace function public.update_order(
  p_order uuid,
  p_items jsonb,
  p_delivery numeric default 0,
  p_method text default null,
  p_address text default null,
  p_customer_notes text default null,
  p_internal_notes text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_product public.products%rowtype;
  v_existing public.order_items%rowtype;
  v_pid uuid;
  v_qty integer;
  v_delta integer;
  v_release integer;
  v_alloc integer;
  v_subtotal numeric := 0;
  v_total numeric := 0;
  v_paid numeric := 0;
  v_refunded numeric := 0;
  v_net_paid numeric := 0;
  v_pay_status public.payment_status;
  v_is_reserved_stage boolean := false;
  v_keep_ids uuid[] := '{}';
begin
  perform public.require_active_staff();

  if p_delivery is null or p_delivery < 0 then
    raise exception 'Delivery charge must be zero or greater';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must have at least one item';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status in ('delivered', 'cancelled', 'returned') then
    raise exception 'Cannot edit an order with status %', v_order.status;
  end if;

  v_is_reserved_stage := (
    v_order.kind = 'regular'
    and v_order.status in ('confirmed', 'processing', 'shipped')
  );

  -- Lock all referenced products (existing + incoming) in deterministic order.
  perform 1 from public.products
  where id in (
    select product_id from public.order_items where order_id = p_order
    union
    select (elem->>'product_id')::uuid from jsonb_array_elements(p_items) elem
  )
  order by id
  for update;

  -- Upsert / adjust incoming items
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;

    if v_pid is null or v_qty is null or v_qty <= 0 then
      raise exception 'Each order item requires a valid product and positive quantity';
    end if;

    v_keep_ids := array_append(v_keep_ids, v_pid);

    select * into v_product from public.products where id = v_pid;
    if not found then
      raise exception 'Product not found';
    end if;

    select * into v_existing
    from public.order_items
    where order_id = p_order and product_id = v_pid
    limit 1;

    if found then
      if v_order.kind = 'regular' and v_is_reserved_stage then
        v_delta := v_qty - v_existing.allocated_quantity;
        if v_delta > 0 then
          if v_product.physical_stock - v_product.reserved_stock < v_delta then
            raise exception 'Insufficient available stock for %', v_product.name;
          end if;
          update public.products
          set reserved_stock = reserved_stock + v_delta, updated_at = now()
          where id = v_pid;
          insert into public.stock_movements (product_id, order_id, type, reserved_delta, note, created_by)
          values (v_pid, p_order, 'reservation', v_delta, 'Order quantity increased', auth.uid());
        elsif v_delta < 0 then
          update public.products
          set reserved_stock = reserved_stock + v_delta, updated_at = now()
          where id = v_pid;
          insert into public.stock_movements (product_id, order_id, type, reserved_delta, note, created_by)
          values (v_pid, p_order, 'cancellation_release', v_delta, 'Order quantity decreased', auth.uid());
        end if;
        update public.order_items
        set quantity = v_qty, allocated_quantity = v_qty
        where id = v_existing.id;
      elsif v_order.kind = 'regular' then
        update public.order_items set quantity = v_qty where id = v_existing.id;
      else
        -- Pre-order: release excess allocation if quantity dropped below allocated_quantity
        if v_existing.allocated_quantity > v_qty then
          v_release := v_existing.allocated_quantity - v_qty;
          update public.products
          set reserved_stock = reserved_stock - v_release, updated_at = now()
          where id = v_pid;
          insert into public.stock_movements (product_id, order_id, type, reserved_delta, note, created_by)
          values (v_pid, p_order, 'cancellation_release', -v_release, 'Pre-order quantity decreased', auth.uid());
          update public.order_items
          set quantity = v_qty, allocated_quantity = v_qty
          where id = v_existing.id;
        else
          update public.order_items set quantity = v_qty where id = v_existing.id;
        end if;
      end if;
    else
      if v_product.archived_at is not null then
        raise exception 'Cannot add archived product %', v_product.name;
      end if;
      v_alloc := 0;
      if v_is_reserved_stage then
        if v_product.physical_stock - v_product.reserved_stock < v_qty then
          raise exception 'Insufficient available stock for %', v_product.name;
        end if;
        update public.products
        set reserved_stock = reserved_stock + v_qty, updated_at = now()
        where id = v_pid;
        insert into public.stock_movements (product_id, order_id, type, reserved_delta, note, created_by)
        values (v_pid, p_order, 'reservation', v_qty, 'Item added to confirmed order', auth.uid());
        v_alloc := v_qty;
      end if;

      insert into public.order_items (
        order_id, product_id, quantity, allocated_quantity, selling_price, purchase_cost_snapshot
      ) values (
        p_order, v_pid, v_qty, v_alloc, v_product.selling_price, v_product.purchase_price
      );
    end if;
  end loop;

  -- Remove items no longer in the order and release any reserved stock
  for v_existing in
    select * from public.order_items
    where order_id = p_order and not (product_id = any(v_keep_ids))
  loop
    if v_existing.allocated_quantity > 0 then
      update public.products
      set reserved_stock = reserved_stock - v_existing.allocated_quantity, updated_at = now()
      where id = v_existing.product_id;
      insert into public.stock_movements (product_id, order_id, type, reserved_delta, note, created_by)
      values (v_existing.product_id, p_order, 'cancellation_release', -v_existing.allocated_quantity, 'Order item removed', auth.uid());
    end if;
    delete from public.order_items where id = v_existing.id;
  end loop;

  select coalesce(sum(quantity * selling_price), 0)
  into v_subtotal
  from public.order_items
  where order_id = p_order;

  v_total := v_subtotal + p_delivery;

  select
    coalesce(sum(case when kind = 'payment' then amount else 0 end), 0),
    coalesce(sum(case when kind = 'refund' then amount else 0 end), 0)
  into v_paid, v_refunded
  from public.payments
  where order_id = p_order;

  v_net_paid := v_paid - v_refunded;
  if v_net_paid <= 0 and v_refunded > 0 then
    v_pay_status := 'refunded';
  elsif v_net_paid <= 0 then
    v_pay_status := 'unpaid';
  elsif v_net_paid >= v_total then
    v_pay_status := 'paid';
  else
    v_pay_status := 'partial';
  end if;

  update public.orders
  set subtotal = v_subtotal,
      delivery_charge = p_delivery,
      total = v_total,
      payment_status = v_pay_status,
      payment_method = nullif(trim(coalesce(p_method, '')), ''),
      delivery_address = nullif(trim(coalesce(p_address, '')), ''),
      customer_notes = nullif(trim(coalesce(p_customer_notes, '')), ''),
      internal_notes = nullif(trim(coalesce(p_internal_notes, '')), ''),
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_order;

  if v_order.kind = 'preorder' then
    perform public.refresh_preorder_status(p_order);
  end if;

  insert into public.activity_logs (actor_id, entity_type, entity_id, action, metadata)
  values (
    auth.uid(),
    'order',
    p_order,
    'edited',
    jsonb_build_object(
      'subtotal', v_subtotal,
      'delivery_charge', p_delivery,
      'total', v_total
    )
  );
end $$;

revoke all on function public.update_order(uuid, jsonb, numeric, text, text, text, text) from public, anon;
grant execute on function public.update_order(uuid, jsonb, numeric, text, text, text, text) to authenticated;

