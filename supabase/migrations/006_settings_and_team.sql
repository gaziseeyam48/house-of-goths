-- Phase 5: Business settings & owner-only team management grants.
-- Apply AFTER 005_order_editing_rpc.sql.

alter table public.business_settings
  add column if not exists order_prefix text not null default 'HOG-O';

insert into public.business_settings (id)
values (true)
on conflict (id) do nothing;

grant insert, update on public.business_settings to authenticated;
grant update on public.profiles to authenticated;

