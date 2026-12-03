# E-Scooter Showroom POS

Point of sale for an electric scooter showroom. Every scooter is tracked by its **motor and chassis
number** from the supplier invoice that brings it in to the sale that takes it out, including sales
the customer pays in parts.

Built with React, TypeScript, Vite, Tailwind/shadcn and Supabase. Runs in the browser (PC, tablet,
phone) and as a Windows desktop app (Electron). It keeps working offline: every change is saved on
the device first and uploaded when the internet is back.

## What it does

| Module | Highlights |
| --- | --- |
| Products | Scooter **models** (brand, motor W, battery chemistry, V/Ah, battery count, range, speed, warranty per part in months + km, colours, photos) and **units** (motor no., chassis no., battery serials, controller/charger serial, key no., colour, year, cost). Spare parts and accessories as quantity stock with low-stock alerts. |
| Purchases (stock-in) | Supplier invoice with one row per scooter (or Excel import). Blocks a motor or chassis number that already exists. Extra costs (freight, loading) spread over the scooters. Pay now, partly or later. Purchase returns by chassis number. QR sticker per scooter. |
| Sales | One sale screen for **full payment, partial payment, installment plan and booking (advance)**. Scan the QR/chassis number, add parts, free items (helmet, extra charger), registration and number-plate charges, discount, **trade-in** of an old scooter, customer credit. Payment by cash, bank transfer, JazzCash, Easypaisa, cheque, or a mix. |
| Installments | Down payment, weekly/monthly schedule, optional markup and late fee, guarantor and post-dated cheques. Each receipt pays the oldest unpaid installment first. Recovery list, WhatsApp reminders (SMS sending is switched on later). Paid-in-full certificate. |
| Money rules | Receipts are never edited or deleted: a mistake is fixed with a reversal entry. Overpayment becomes customer credit. A sale return puts the scooter back in stock and refunds or credits what was paid, minus a deduction. |
| Registration | Fee and plate charge on the sale; status Applied, Received, Handed to customer; pending list. |
| Expenses | Category, account it was paid from, optional link to one scooter (added to that scooter's cost), receipt photo, monthly reminders. |
| Reports | Stock, unit history, sales register, profit per scooter, customer dues, supplier dues, ledgers, purchase register, expenses, cash book, profit and loss, installment collection, warranty expiry. Print/PDF and Excel. |
| Printing | Sale invoice, booking receipt, payment receipt, delivery note, warranty card, installment schedule card, paid-in-full certificate, purchase invoice, QR stickers. A4 or 80 mm thermal, English or Urdu labels. |
| Users | Admin, Manager, Salesperson. Manager and Salesperson see cost prices but never profit. Each user belongs to a branch; all branches sell from one shared stock. Activity log of every change. |

## Run it

```bash
npm install
npm run dev          # http://localhost:8080
```

Without a `.env` file the app runs in **local mode**: data stays in this browser/PC and these demo
logins work:

| Email | Password | Role |
| --- | --- | --- |
| admin@pos.com | password | Admin |
| manager@pos.com | password | Manager |
| sales@pos.com | password | Salesperson |

To try every screen with sample data: sign in as admin, open **Settings > Data & sync > Load sample
data** (adds "DemoRide" models, scooters, a supplier, customers, sales and an installment plan).

## Connect the cloud database (Supabase)

1. Create a **new** Supabase project (do not reuse the old Super Mart database: the setup script
   refuses to run on it so the two systems never mix).
2. Supabase > SQL Editor > New query: paste all of `SHOWROOM_SETUP.sql` and run it. It is safe to
   run again after updates.
3. Authentication > Users > Add user for the owner, then run once (with that email):

   ```sql
   insert into public.user_roles (user_id, email, role, full_name)
   select id, email, 'admin', 'Owner' from auth.users where email = 'owner@example.com'
   on conflict (user_id) do update set role = 'admin';
   ```

4. Deploy the Edge Function `supabase/functions/manage-users` (Dashboard > Edge Functions, or
   `supabase functions deploy manage-users`) so the admin can add Managers and Salespersons from
   Settings > Users.
5. Copy `.env.example` to `.env` and fill in the Project URL and anon key (Project Settings > API).
6. Restart `npm run dev`. The sidebar shows the sync state; every PC, tablet and phone signed in to
   the same project sees the same data live.

Supabase keeps daily backups of the database on paid plans. Settings > Data & sync can also
download a full backup file at any time.

## Desktop app (Windows)

```bash
npm run electron:dev   # with npm run dev running
npm run dist           # installer + portable .exe in release/
```

In the desktop app a thermal printer can be chosen in Settings > Printing; English receipts on
80 mm paper then print straight away without a dialog.

## For developers

- `src/types/showroom.ts`: the data model (19 tables of the spec plus settings, attachments,
  messages).
- `src/data/schema.ts`: the one list of tables and columns. `npm run db:sql` regenerates
  `SHOWROOM_SETUP.sql` from it, so the app and the database never disagree.
- `src/data/actions.ts`: every change (stock-in, sale, booking, payment, reversal, return,
  expense ...) with its rules. Each action saves all the rows it touches in one commit.
- `src/lib/showroom/derive.ts`: balances, ledgers, part quantities, sale and installment balances
  are worked out from the documents instead of being stored, so two PCs working at the same time
  can never get them wrong.
- `src/data/cloudSync.ts` + `src/contexts/ShowroomContext.tsx`: offline-first storage (IndexedDB)
  with an upload queue, background download and Supabase Realtime.
- `src/lib/showroom/print.ts`: printouts (A4 / 80 mm, English / Urdu).
