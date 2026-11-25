# House of Goths

Internal operations platform for a jewellery business. It is intentionally built around staff-entered orders, atomic stock reservations, and a separate pre-order flow rather than storefront checkout.

## Stack

- Next.js 15 + TypeScript
- Supabase Auth and PostgreSQL
- Supabase Row Level Security
- Zod validation and a dark responsive UI

## Setup

1. Create a free Supabase project, then copy `.env.example` to `.env.local` and set the project URL and publishable anon key.
2. In Supabase SQL Editor, run the migrations in order:
   - `supabase/migrations/001_initial.sql`
   - `supabase/migrations/002_security_and_workflow_fixes.sql`
   - `supabase/migrations/003_payments_rpc.sql`
   - `supabase/migrations/004_storage_bucket.sql`
   - `supabase/migrations/005_order_editing_rpc.sql`
   - `supabase/migrations/006_settings_and_team.sql`
3. Create the first auth user in Supabase Authentication, then insert its profile as the owner:

```sql
insert into public.profiles (id, full_name, role)
values ('AUTH_USER_UUID', 'Business Owner', 'owner');
```

4. Run `npm install`, then `npm run dev`.

## Critical inventory behaviour

- New orders do not reserve inventory.
- `transition_order(..., 'confirmed')` locks the affected product rows and rejects insufficient availability.
- Delivery atomically deducts physical stock and releases the reservation.
- Cancellation releases a reservation without changing physical stock.
- Purchases are applied through `record_stock_purchase`, generating stock movement records.

## Production notes

Keep the Supabase service-role key off the frontend. The client uses only the public anonymous key and database access is protected by RLS. The first owner must be provisioned server-side/through the Supabase dashboard. For owner-only manager creation (`/team` -> `/api/team`), set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (server-side only, never prefixed with `NEXT_PUBLIC_`).
