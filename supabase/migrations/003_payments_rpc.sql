-- Phase 1: Payment & Refund RPCs. Apply AFTER 002_security_and_workflow_fixes.sql.

alter table public.payments
  add column if not exists kind text not null default 'payment'
  check (kind in ('payment', 'refund'));

create or replace function public.record_order_payment(
  p_order uuid,
  p_amount numeric,
  p_method text,
  p_kind text default 'payment',
  p_notes text default null,
  p_paid_at timestamptz default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_paid numeric := 0;
  v_refunded numeric := 0;
  v_net_paid numeric := 0;
  v_outstanding numeric := 0;
  v_payment_id uuid;
  v_status public.payment_status;
  v_method text;
begin
  perform public.require_active_staff();

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  if p_kind not in ('payment', 'refund') then
    raise exception 'Invalid payment kind';
  end if;

  v_method := trim(coalesce(p_method, ''));
  if v_method not in ('Cash on Delivery', 'bKash', 'Nagad', 'Bank Transfer', 'Cash') then
    raise exception 'Unsupported payment method';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = 'cancelled' and p_kind = 'payment' then
    raise exception 'Cannot record a payment on a cancelled order';
  end if;

  select
    coalesce(sum(case when kind = 'payment' then amount else 0 end), 0),
    coalesce(sum(case when kind = 'refund' then amount else 0 end), 0)
  into v_paid, v_refunded
  from public.payments
  where order_id = p_order;

  v_net_paid := v_paid - v_refunded;
  v_outstanding := greatest(0, v_order.total - v_net_paid);

  if p_kind = 'payment' and p_amount > v_outstanding then
    raise exception 'Payment amount (%) exceeds outstanding balance (%)', p_amount, v_outstanding;
  end if;

  if p_kind = 'refund' and p_amount > v_net_paid then
    raise exception 'Refund amount (%) exceeds net paid amount (%)', p_amount, v_net_paid;
  end if;

  insert into public.payments (order_id, amount, kind, method, paid_at, notes, recorded_by)
  values (
    p_order,
    p_amount,
    p_kind,
    v_method,
    coalesce(p_paid_at, now()),
    nullif(trim(coalesce(p_notes, '')), ''),
    auth.uid()
  )
  returning id into v_payment_id;

  select
    coalesce(sum(case when kind = 'payment' then amount else 0 end), 0),
    coalesce(sum(case when kind = 'refund' then amount else 0 end), 0)
  into v_paid, v_refunded
  from public.payments
  where order_id = p_order;

  v_net_paid := v_paid - v_refunded;

  if v_net_paid <= 0 and v_refunded > 0 then
    v_status := 'refunded';
  elsif v_net_paid <= 0 then
    v_status := 'unpaid';
  elsif v_net_paid >= v_order.total then
    v_status := 'paid';
  else
    v_status := 'partial';
  end if;

  update public.orders
  set payment_status = v_status,
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_order;

  insert into public.activity_logs (actor_id, entity_type, entity_id, action, metadata)
  values (
    auth.uid(),
    'order',
    p_order,
    case when p_kind = 'refund' then 'refund_recorded' else 'payment_recorded' end,
    jsonb_build_object(
      'payment_id', v_payment_id,
      'amount', p_amount,
      'method', v_method,
      'kind', p_kind,
      'payment_status', v_status
    )
  );

  return v_payment_id;
end $$;

revoke all on function public.record_order_payment(uuid, numeric, text, text, text, timestamptz) from public, anon;
grant execute on function public.record_order_payment(uuid, numeric, text, text, text, timestamptz) to authenticated;

