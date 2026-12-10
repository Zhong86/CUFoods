# CU Foods
Project for Entrepreneur-1. A website to connect food tenants and students. Similar to gofood / grab food, hwoever we are more tailored to these tenants. our features include: 
* tenant can choose available options: dine in, pickup, delivery (minimal 1)
* student can choose 1 of the available options from the tenants
* a scheduling system for the orders. tenants can select their respective cycles (like every 30 minutes, so 14.00, 14.30, the food will ALWAYS arrive at 14.00 or 14.30) and have the maximum order quota per cycle, so if it exceeds it then students cannot choose that time cycle. 
* the schedule can be booked form that day (when the tenant opens then closes), for ex, its 8.00 am and i want to preorder for the delivery at 12.00. 

## Tech Stack 
* NEXTJS
* TypeScript
* Supabase (SQL)
* Vercel

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + anon key
npm run dev                  # http://localhost:3000
```

The UI currently runs on mock data (`src/lib/mock-data.ts`), so it works without Supabase.

### Supabase setup (one time)

1. Create a project at [supabase.com](https://supabase.com) (region: Singapore is closest).
2. **Project Settings → API**: copy the Project URL and the `anon` public key into `.env.local`.
3. **SQL Editor**: run each file in `supabase/migrations/` **in filename order**, one at a time.
4. **Authentication → URL Configuration**:
   - Site URL: `http://localhost:3000` (later: your Vercel URL)
   - Redirect URLs: add `http://localhost:3000/**` (and `https://*.ngrok-free.dev/**` when sharing via ngrok)
5. Make yourself an admin after signing up:
   `update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');`

### WhatsApp order alerts (one time, after deploying)

Order changes are sent on WhatsApp through our WA harness (github.com/Zhong86/WA-harness):
the shop gets new orders, payments, receipts and reports on its WhatsApp number (or the
owner's phone); students get "accepted", "ready", cancellations and rejected payments on the
phone in their account.

1. Run the harness, link the sending WhatsApp account (scan the QR in its dashboard).
2. Set `WA_URL` (the harness address, e.g. `http://<vps-ip>:3000`), `WA_API_KEY` (the
   harness's `API_KEY`), `WA_SESSION` (the account's session id, default `default`),
   `PUSH_WEBHOOK_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` in the app's environment (`.env`
   locally, Vercel in production).
3. Tell the database where to send order changes (SQL Editor; needs `pg_net`, enabled by
   `20261204000000_web_push.sql`). The URL must be reachable from the internet, so use the
   deployed site (or an ngrok URL while testing locally):
   ```sql
   insert into private.push_webhook (url, secret)
   values ('https://your-site.example/api/notify', '<PUSH_WEBHOOK_SECRET>')
   on conflict (only_row) do update set url = excluded.url, secret = excluded.secret;
   ```

While the site is open, tenants also hear a sound and see an alert for each new order.

### Test data (development only)

`supabase/seed.sql` creates test accounts (admin, 5 tenants, 2 students), five shops
(one waiting for approval), menus, and today's orders around the current time.
Paste it into the SQL Editor after the migrations; re-running it resets that data.
The accounts and their shared password are listed at the top of the file.
**Never run it on the production project.** To take the test data out again, run
`supabase/remove-seed.sql` in the SQL Editor (real accounts and shops are kept).

### Checking the database locally

`npm run test:db` applies all migrations and the seed to a throwaway Postgres in Docker
and runs `supabase/tests/smoke.sql` (permissions, order rules, quotas). It doesn't touch
your Supabase project. Run it after changing any migration.

Accounts: anyone can sign up as a student; tenant sign-ups get a shop that stays hidden
until an admin approves it. Roles can't be changed by users themselves.

### Database

The schema lives in `supabase/migrations/`. Apply it with the Supabase CLI (`supabase db push`)
or paste it into the SQL editor. Key pieces:

| Object | Purpose |
| --- | --- |
| `tenants` | opening hours, `slot_interval_minutes` (cycle), `slot_quota`, `lead_time_minutes`, `offers_*` flags (DB check: at least one) |
| `menu_items` | per-tenant menu, prices in whole Rupiah |
| `orders` / `order_items` | one order = one slot; items snapshot name + price |
| `slot_bookings(tenant, date)` | booked count per slot (students can't read others' orders) |
| `slot_quotas` | per-slot limit for a time of day (repeats daily); `0` closes the slot |
| guard triggers | an order option can't be switched off while unfinished orders use it; hours/cycle can't move under unfinished orders; no limit below an upcoming slot's bookings |
| `menu_items.menu_type` | `regular` (ordered for a same-day slot) or `po` (pre-order: ordered between `po_opens_at` and `po_closes_at`, collected on `po_pickup_date` from `open_time`, optional `po_stock` portions). `po_sold(tenant)` gives the count sold per PO item; the pickup date can't move under unfinished orders and the stock can't drop below what's sold. PO orders (`orders.is_pre_order`) are paid online before the shop can accept them; unpaid ones cancel after 30 minutes |
| payments | `cash` (when `accepts_cash`), `qris` (shop's QR image) or `transfer` (shop's `bank_*` account); a shop takes at least one, chosen when it is created. Non-cash orders are paid after acceptance via `submit_payment_proof(order, path)`: the image lives in the private `payment-proofs` bucket under `<order id>/`, readable by the student and the shop. The shop can `reject_payment_proof(order, reason)`: the order goes back to unpaid with the reason (an unpaid pre-order gets a fresh 30 minutes) |
| order steps | `pending` → `confirmed` → `ready` → `completed` (`preparing` is kept in the enum for old rows only) |
| `place_order(...)` | **the only way to create an order** — locks the tenant row, checks the option is offered, the slot is today, on-cycle, after the lead time and under quota (for PO items: all share one pickup date, the window is open, the stock is left, and payment is QRIS/transfer) |

## Project layout

```
src/
  app/
    page.tsx                 Food – approved, open shops (cached, refreshed on changes)
    tenants/[slug]/page.tsx  Shop menu + order panel (option, live slot availability, cart)
    checkout/                Review + place order (calls place_order)
    orders/                  Student: my orders, live status, cancel while pending
    dashboard/               Tenant: today's orders (live), menu, settings, first-time setup
    admin/                   Admin: approve or revoke shops
    login, signup, account, forgot-password, auth/confirm
  components/                UI (cart-provider holds the cart, one tenant at a time)
  lib/
    scheduling.ts            Slot generation / availability (mirrors place_order rules)
    catalog.ts               Cached public shop + menu reads
    auth.ts, tenants.ts, orders.ts   Server-side reads for the signed-in user
    supabase/                Browser, server and proxy clients (@supabase/ssr)
    types.ts                 Types matching the DB schema
  proxy.ts                   Refreshes Supabase auth cookies (Next 16 "middleware")
supabase/migrations/         SQL schema, RPCs and RLS policies
```

All times are WIB (Asia/Jakarta). Slots run from `open_time` up to (not including) `close_time`.
