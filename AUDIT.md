# Phase 2 implementation audit

Audited on 25 November 2026. `npm run build` passed after the remediation below.

## Verified from implementation

- Product and customer creation have database-backed validation and RLS-protected access.
- Product stock has database constraints preventing negative physical or reserved quantities.
- Stock purchases use one authenticated database transaction, create immutable line history, update stock, and write movement records.
- Regular order confirmation locks product rows before testing availability; competing confirmations cannot reserve the same units.
- Delivery removes both physical and reserved quantity; cancellation releases only the allocated reservation.
- Regular orders and pre-orders now share order items, stock movements, reservations, and the delivery/cancellation ledger.
- Pre-orders can be created, displayed, allocated partially or fully, and cancelled. Allocation locks product rows and cannot over-reserve.
- The UI has login, logout, inactive-account handling, and a client access gate. RLS remains the enforcement boundary for direct API calls.
- Database functions are restricted to `authenticated`, explicitly check active staff, and set a safe SQL search path.

## Fixed during this audit

- Removed browser-side two-step order and purchase writes; these previously allowed partial records and client-supplied totals/cost snapshots.
- Added server-side order total and cost snapshot calculation.
- Added active-staff authorization inside every inventory-sensitive RPC and revoked anonymous execution.
- Replaced broad write policies on orders, order items, purchases, purchase items, payments, and stock movements with read-only access; mutations flow through RPCs.
- Added pre-order creation, allocation, cancellation, and stock-arrival availability refresh.
- Added login and route access checks; previously every screen rendered for an unauthenticated visitor.

## Partially implemented / not verified against a live project

- No Supabase URL/key or local Supabase runtime is configured in this workspace. The build and static access-boundary checks passed, but the following must be executed against a provisioned project before release: authentication redirects, RLS requests under owner/manager/anonymous JWTs, and concurrent reservation calls.
- The dashboard queries real records but its `Today's orders` metric still needs a date filter correction. Financial summaries, payment recording, expense UI, reports, category UI, team management, settings, product editing/archive/images, search/filtering, order multi-line editing, invoices, loading/error states, and mobile navigation polish are not implemented.
- Manager/owner permissions are enforced for settings and profiles in RLS. Owner-only team-management endpoints/UI do not exist yet, so this behavior has no user-facing flow to test.
- Payment status/outstanding balance and gross profit reporting are modeled in the schema but not exposed or calculated in the current interface.

## Required live verification

Use an owner account and a manager account after applying both migrations. Confirm a product with limited stock from two sessions at the same time: exactly one confirmation must succeed. Then verify the physical/reserved balances after delivery and cancellation in `products` and `stock_movements`. Repeat with a pre-order: create while unavailable, receive stock, allocate it, then cancel it and verify the reservation is released.
