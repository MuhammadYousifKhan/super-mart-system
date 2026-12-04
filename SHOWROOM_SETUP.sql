-- ============================================================================
-- Electric Scooter Showroom POS: database setup
-- ============================================================================
-- Generated from src/data/schema.ts by scripts/gen-showroom-sql.ts. Do not edit by hand.
--
-- How to run: Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
-- Safe to run again after an app update: it only adds what is missing.
--
-- Use a NEW Supabase project for the showroom. This script stops if it finds the old
-- Super Mart POS tables, so the two systems never mix their data.
-- ============================================================================

do $$
begin
  if to_regclass('public.order_items') is not null or to_regclass('public.customer_transactions') is not null then
    raise exception 'This database already holds the Super Mart POS. Create a new Supabase project for the scooter showroom.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff accounts and roles: Admin, Manager, Salesperson. Each user belongs to a branch.
-- ---------------------------------------------------------------------------
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null unique,
  email text not null unique,
  role text not null default 'salesperson',
  full_name text,
  branch_id text,
  created_at timestamptz not null default now()
);
alter table public.user_roles add column if not exists branch_id text;
alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check check (role in ('admin', 'manager', 'salesperson'));
alter table public.user_roles enable row level security;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- Staff = any login the admin gave a role (Admin, Manager or Salesperson).
create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(select 1 from public.user_roles where user_id = (select auth.uid()));
$$;
revoke execute on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated;

drop policy if exists "Users can read their own role" on public.user_roles;
drop policy if exists "Users can read role by email" on public.user_roles;
drop policy if exists "Signed-in users can read roles" on public.user_roles;
drop policy if exists "Staff can read roles" on public.user_roles;
-- Everyone reads their own role; staff also see the staff list (names on sales, salesperson reports).
-- Only the manage-users Edge Function (service role) changes it.
create policy "Staff can read roles" on public.user_roles
  for select to authenticated using ((select auth.uid()) = user_id or (select private.is_staff()));

-- ---------------------------------------------------------------------------
-- updated_at is always set by the server, so every PC downloads changes in the same order.
-- ---------------------------------------------------------------------------
create or replace function public.showroom_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and new.created_at is null then
    new.created_at := now();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Data tables
-- ---------------------------------------------------------------------------
-- settings
create table if not exists public."settings" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "store_name" text,
  "tagline" text,
  "address" text,
  "phone" text,
  "email" text,
  "ntn" text,
  "logo" text,
  "invoice_footer" text,
  "invoice_terms" text,
  "print_paper" text,
  "print_language" text,
  "brands" jsonb,
  "categories" jsonb,
  "motor_types" jsonb,
  "battery_chemistries" jsonb,
  "colors" jsonb,
  "part_categories" jsonb,
  "expense_categories" jsonb,
  "registration_fee" numeric,
  "plate_charge" numeric,
  "installment" jsonb,
  "messaging" jsonb,
  "aging_days" integer
);
alter table public."settings" add column if not exists "created_at" timestamptz;
alter table public."settings" add column if not exists "updated_at" timestamptz;
alter table public."settings" add column if not exists "is_deleted" boolean;
alter table public."settings" add column if not exists "store_name" text;
alter table public."settings" add column if not exists "tagline" text;
alter table public."settings" add column if not exists "address" text;
alter table public."settings" add column if not exists "phone" text;
alter table public."settings" add column if not exists "email" text;
alter table public."settings" add column if not exists "ntn" text;
alter table public."settings" add column if not exists "logo" text;
alter table public."settings" add column if not exists "invoice_footer" text;
alter table public."settings" add column if not exists "invoice_terms" text;
alter table public."settings" add column if not exists "print_paper" text;
alter table public."settings" add column if not exists "print_language" text;
alter table public."settings" add column if not exists "brands" jsonb;
alter table public."settings" add column if not exists "categories" jsonb;
alter table public."settings" add column if not exists "motor_types" jsonb;
alter table public."settings" add column if not exists "battery_chemistries" jsonb;
alter table public."settings" add column if not exists "colors" jsonb;
alter table public."settings" add column if not exists "part_categories" jsonb;
alter table public."settings" add column if not exists "expense_categories" jsonb;
alter table public."settings" add column if not exists "registration_fee" numeric;
alter table public."settings" add column if not exists "plate_charge" numeric;
alter table public."settings" add column if not exists "installment" jsonb;
alter table public."settings" add column if not exists "messaging" jsonb;
alter table public."settings" add column if not exists "aging_days" integer;
create index if not exists "settings_updated_at_idx" on public."settings" ("updated_at");
drop trigger if exists "settings_touch" on public."settings";
create trigger "settings_touch" before insert or update on public."settings" for each row execute function public.showroom_touch();
alter table public."settings" enable row level security;
drop policy if exists "showroom read settings" on public."settings";
drop policy if exists "showroom write settings" on public."settings";
drop policy if exists "showroom insert settings" on public."settings";
drop policy if exists "showroom update settings" on public."settings";
drop policy if exists "showroom delete settings" on public."settings";
create policy "showroom read settings" on public."settings" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert settings" on public."settings" for insert to authenticated with check ((select private.is_admin()));
create policy "showroom update settings" on public."settings" for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- branches
create table if not exists public."branches" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "name" text not null,
  "address" text,
  "phone" text,
  "is_active" boolean
);
alter table public."branches" add column if not exists "created_at" timestamptz;
alter table public."branches" add column if not exists "updated_at" timestamptz;
alter table public."branches" add column if not exists "is_deleted" boolean;
alter table public."branches" add column if not exists "name" text;
alter table public."branches" add column if not exists "address" text;
alter table public."branches" add column if not exists "phone" text;
alter table public."branches" add column if not exists "is_active" boolean;
create index if not exists "branches_updated_at_idx" on public."branches" ("updated_at");
drop trigger if exists "branches_touch" on public."branches";
create trigger "branches_touch" before insert or update on public."branches" for each row execute function public.showroom_touch();
alter table public."branches" enable row level security;
drop policy if exists "showroom read branches" on public."branches";
drop policy if exists "showroom write branches" on public."branches";
drop policy if exists "showroom insert branches" on public."branches";
drop policy if exists "showroom update branches" on public."branches";
drop policy if exists "showroom delete branches" on public."branches";
create policy "showroom read branches" on public."branches" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert branches" on public."branches" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update branches" on public."branches" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- accounts
create table if not exists public."accounts" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "name" text not null,
  "type" text not null,
  "details" text,
  "branch_id" text,
  "opening_balance" numeric,
  "is_active" boolean
);
alter table public."accounts" add column if not exists "created_at" timestamptz;
alter table public."accounts" add column if not exists "updated_at" timestamptz;
alter table public."accounts" add column if not exists "is_deleted" boolean;
alter table public."accounts" add column if not exists "name" text;
alter table public."accounts" add column if not exists "type" text;
alter table public."accounts" add column if not exists "details" text;
alter table public."accounts" add column if not exists "branch_id" text;
alter table public."accounts" add column if not exists "opening_balance" numeric;
alter table public."accounts" add column if not exists "is_active" boolean;
create index if not exists "accounts_updated_at_idx" on public."accounts" ("updated_at");
drop trigger if exists "accounts_touch" on public."accounts";
create trigger "accounts_touch" before insert or update on public."accounts" for each row execute function public.showroom_touch();
alter table public."accounts" enable row level security;
drop policy if exists "showroom read accounts" on public."accounts";
drop policy if exists "showroom write accounts" on public."accounts";
drop policy if exists "showroom insert accounts" on public."accounts";
drop policy if exists "showroom update accounts" on public."accounts";
drop policy if exists "showroom delete accounts" on public."accounts";
create policy "showroom read accounts" on public."accounts" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert accounts" on public."accounts" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update accounts" on public."accounts" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- models
create table if not exists public."models" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "brand" text not null,
  "name" text not null,
  "category" text,
  "motor_power_w" numeric,
  "motor_type" text,
  "battery_chemistry" text,
  "battery_voltage_v" numeric,
  "battery_capacity_ah" numeric,
  "batteries_per_scooter" integer,
  "range_km" numeric,
  "top_speed_kmh" numeric,
  "charging_hours" numeric,
  "brakes" text,
  "wheel_size" text,
  "max_load_kg" numeric,
  "warranty" jsonb,
  "default_purchase_price" numeric,
  "sale_price" numeric,
  "colors" jsonb,
  "notes" text,
  "is_active" boolean
);
alter table public."models" add column if not exists "created_at" timestamptz;
alter table public."models" add column if not exists "updated_at" timestamptz;
alter table public."models" add column if not exists "is_deleted" boolean;
alter table public."models" add column if not exists "brand" text;
alter table public."models" add column if not exists "name" text;
alter table public."models" add column if not exists "category" text;
alter table public."models" add column if not exists "motor_power_w" numeric;
alter table public."models" add column if not exists "motor_type" text;
alter table public."models" add column if not exists "battery_chemistry" text;
alter table public."models" add column if not exists "battery_voltage_v" numeric;
alter table public."models" add column if not exists "battery_capacity_ah" numeric;
alter table public."models" add column if not exists "batteries_per_scooter" integer;
alter table public."models" add column if not exists "range_km" numeric;
alter table public."models" add column if not exists "top_speed_kmh" numeric;
alter table public."models" add column if not exists "charging_hours" numeric;
alter table public."models" add column if not exists "brakes" text;
alter table public."models" add column if not exists "wheel_size" text;
alter table public."models" add column if not exists "max_load_kg" numeric;
alter table public."models" add column if not exists "warranty" jsonb;
alter table public."models" add column if not exists "default_purchase_price" numeric;
alter table public."models" add column if not exists "sale_price" numeric;
alter table public."models" add column if not exists "colors" jsonb;
alter table public."models" add column if not exists "notes" text;
alter table public."models" add column if not exists "is_active" boolean;
create index if not exists "models_updated_at_idx" on public."models" ("updated_at");
drop trigger if exists "models_touch" on public."models";
create trigger "models_touch" before insert or update on public."models" for each row execute function public.showroom_touch();
alter table public."models" enable row level security;
drop policy if exists "showroom read models" on public."models";
drop policy if exists "showroom write models" on public."models";
drop policy if exists "showroom insert models" on public."models";
drop policy if exists "showroom update models" on public."models";
drop policy if exists "showroom delete models" on public."models";
create policy "showroom read models" on public."models" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert models" on public."models" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update models" on public."models" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- units
create table if not exists public."units" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "model_id" text not null,
  "motor_no" text not null,
  "chassis_no" text not null,
  "battery_serials" jsonb,
  "controller_serial" text,
  "charger_serial" text,
  "key_no" text,
  "color" text,
  "year" integer,
  "condition" text,
  "purchase_cost" numeric,
  "extra_cost" numeric,
  "sale_price" numeric,
  "supplier_id" text,
  "purchase_invoice_id" text,
  "trade_in_id" text,
  "branch_id" text,
  "status" text not null,
  "sale_id" text,
  "stock_in_date" date,
  "notes" text
);
alter table public."units" add column if not exists "created_at" timestamptz;
alter table public."units" add column if not exists "updated_at" timestamptz;
alter table public."units" add column if not exists "is_deleted" boolean;
alter table public."units" add column if not exists "model_id" text;
alter table public."units" add column if not exists "motor_no" text;
alter table public."units" add column if not exists "chassis_no" text;
alter table public."units" add column if not exists "battery_serials" jsonb;
alter table public."units" add column if not exists "controller_serial" text;
alter table public."units" add column if not exists "charger_serial" text;
alter table public."units" add column if not exists "key_no" text;
alter table public."units" add column if not exists "color" text;
alter table public."units" add column if not exists "year" integer;
alter table public."units" add column if not exists "condition" text;
alter table public."units" add column if not exists "purchase_cost" numeric;
alter table public."units" add column if not exists "extra_cost" numeric;
alter table public."units" add column if not exists "sale_price" numeric;
alter table public."units" add column if not exists "supplier_id" text;
alter table public."units" add column if not exists "purchase_invoice_id" text;
alter table public."units" add column if not exists "trade_in_id" text;
alter table public."units" add column if not exists "branch_id" text;
alter table public."units" add column if not exists "status" text;
alter table public."units" add column if not exists "sale_id" text;
alter table public."units" add column if not exists "stock_in_date" date;
alter table public."units" add column if not exists "notes" text;
create index if not exists "units_updated_at_idx" on public."units" ("updated_at");
create index if not exists "units_model_id_idx" on public."units" ("model_id");
create index if not exists "units_status_idx" on public."units" ("status");
create index if not exists "units_sale_id_idx" on public."units" ("sale_id");
create unique index if not exists "units_motor_no_uniq" on public."units" (upper(trim("motor_no"))) where coalesce("is_deleted", false) = false;
create unique index if not exists "units_chassis_no_uniq" on public."units" (upper(trim("chassis_no"))) where coalesce("is_deleted", false) = false;
drop trigger if exists "units_touch" on public."units";
create trigger "units_touch" before insert or update on public."units" for each row execute function public.showroom_touch();
alter table public."units" enable row level security;
drop policy if exists "showroom read units" on public."units";
drop policy if exists "showroom write units" on public."units";
drop policy if exists "showroom insert units" on public."units";
drop policy if exists "showroom update units" on public."units";
drop policy if exists "showroom delete units" on public."units";
create policy "showroom read units" on public."units" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert units" on public."units" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update units" on public."units" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- parts
create table if not exists public."parts" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "name" text not null,
  "sku" text not null,
  "barcode" text,
  "category" text,
  "unit_cost" numeric,
  "sale_price" numeric,
  "min_qty" numeric,
  "warranty_months" numeric,
  "opening_qty" numeric,
  "notes" text,
  "is_active" boolean
);
alter table public."parts" add column if not exists "created_at" timestamptz;
alter table public."parts" add column if not exists "updated_at" timestamptz;
alter table public."parts" add column if not exists "is_deleted" boolean;
alter table public."parts" add column if not exists "name" text;
alter table public."parts" add column if not exists "sku" text;
alter table public."parts" add column if not exists "barcode" text;
alter table public."parts" add column if not exists "category" text;
alter table public."parts" add column if not exists "unit_cost" numeric;
alter table public."parts" add column if not exists "sale_price" numeric;
alter table public."parts" add column if not exists "min_qty" numeric;
alter table public."parts" add column if not exists "warranty_months" numeric;
alter table public."parts" add column if not exists "opening_qty" numeric;
alter table public."parts" add column if not exists "notes" text;
alter table public."parts" add column if not exists "is_active" boolean;
create index if not exists "parts_updated_at_idx" on public."parts" ("updated_at");
create unique index if not exists "parts_sku_uniq" on public."parts" (upper(trim("sku"))) where coalesce("is_deleted", false) = false;
drop trigger if exists "parts_touch" on public."parts";
create trigger "parts_touch" before insert or update on public."parts" for each row execute function public.showroom_touch();
alter table public."parts" enable row level security;
drop policy if exists "showroom read parts" on public."parts";
drop policy if exists "showroom write parts" on public."parts";
drop policy if exists "showroom insert parts" on public."parts";
drop policy if exists "showroom update parts" on public."parts";
drop policy if exists "showroom delete parts" on public."parts";
create policy "showroom read parts" on public."parts" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert parts" on public."parts" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update parts" on public."parts" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- part_adjustments
create table if not exists public."part_adjustments" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "part_id" text not null,
  "qty_change" numeric not null,
  "reason" text,
  "date" date,
  "branch_id" text,
  "user_id" text,
  "user_name" text
);
alter table public."part_adjustments" add column if not exists "created_at" timestamptz;
alter table public."part_adjustments" add column if not exists "updated_at" timestamptz;
alter table public."part_adjustments" add column if not exists "is_deleted" boolean;
alter table public."part_adjustments" add column if not exists "part_id" text;
alter table public."part_adjustments" add column if not exists "qty_change" numeric;
alter table public."part_adjustments" add column if not exists "reason" text;
alter table public."part_adjustments" add column if not exists "date" date;
alter table public."part_adjustments" add column if not exists "branch_id" text;
alter table public."part_adjustments" add column if not exists "user_id" text;
alter table public."part_adjustments" add column if not exists "user_name" text;
create index if not exists "part_adjustments_updated_at_idx" on public."part_adjustments" ("updated_at");
create index if not exists "part_adjustments_part_id_idx" on public."part_adjustments" ("part_id");
drop trigger if exists "part_adjustments_touch" on public."part_adjustments";
create trigger "part_adjustments_touch" before insert or update on public."part_adjustments" for each row execute function public.showroom_touch();
alter table public."part_adjustments" enable row level security;
drop policy if exists "showroom read part_adjustments" on public."part_adjustments";
drop policy if exists "showroom write part_adjustments" on public."part_adjustments";
drop policy if exists "showroom insert part_adjustments" on public."part_adjustments";
drop policy if exists "showroom update part_adjustments" on public."part_adjustments";
drop policy if exists "showroom delete part_adjustments" on public."part_adjustments";
create policy "showroom read part_adjustments" on public."part_adjustments" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert part_adjustments" on public."part_adjustments" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update part_adjustments" on public."part_adjustments" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- suppliers
create table if not exists public."suppliers" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "name" text not null,
  "company" text,
  "phone" text,
  "address" text,
  "ntn" text,
  "opening_balance" numeric,
  "notes" text,
  "is_active" boolean
);
alter table public."suppliers" add column if not exists "created_at" timestamptz;
alter table public."suppliers" add column if not exists "updated_at" timestamptz;
alter table public."suppliers" add column if not exists "is_deleted" boolean;
alter table public."suppliers" add column if not exists "name" text;
alter table public."suppliers" add column if not exists "company" text;
alter table public."suppliers" add column if not exists "phone" text;
alter table public."suppliers" add column if not exists "address" text;
alter table public."suppliers" add column if not exists "ntn" text;
alter table public."suppliers" add column if not exists "opening_balance" numeric;
alter table public."suppliers" add column if not exists "notes" text;
alter table public."suppliers" add column if not exists "is_active" boolean;
create index if not exists "suppliers_updated_at_idx" on public."suppliers" ("updated_at");
drop trigger if exists "suppliers_touch" on public."suppliers";
create trigger "suppliers_touch" before insert or update on public."suppliers" for each row execute function public.showroom_touch();
alter table public."suppliers" enable row level security;
drop policy if exists "showroom read suppliers" on public."suppliers";
drop policy if exists "showroom write suppliers" on public."suppliers";
drop policy if exists "showroom insert suppliers" on public."suppliers";
drop policy if exists "showroom update suppliers" on public."suppliers";
drop policy if exists "showroom delete suppliers" on public."suppliers";
create policy "showroom read suppliers" on public."suppliers" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert suppliers" on public."suppliers" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update suppliers" on public."suppliers" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- customers
create table if not exists public."customers" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "name" text not null,
  "father_name" text,
  "phone" text,
  "cnic" text,
  "address" text,
  "opening_balance" numeric,
  "notes" text,
  "branch_id" text,
  "is_active" boolean
);
alter table public."customers" add column if not exists "created_at" timestamptz;
alter table public."customers" add column if not exists "updated_at" timestamptz;
alter table public."customers" add column if not exists "is_deleted" boolean;
alter table public."customers" add column if not exists "name" text;
alter table public."customers" add column if not exists "father_name" text;
alter table public."customers" add column if not exists "phone" text;
alter table public."customers" add column if not exists "cnic" text;
alter table public."customers" add column if not exists "address" text;
alter table public."customers" add column if not exists "opening_balance" numeric;
alter table public."customers" add column if not exists "notes" text;
alter table public."customers" add column if not exists "branch_id" text;
alter table public."customers" add column if not exists "is_active" boolean;
create index if not exists "customers_updated_at_idx" on public."customers" ("updated_at");
create index if not exists "customers_phone_idx" on public."customers" ("phone");
create index if not exists "customers_cnic_idx" on public."customers" ("cnic");
drop trigger if exists "customers_touch" on public."customers";
create trigger "customers_touch" before insert or update on public."customers" for each row execute function public.showroom_touch();
alter table public."customers" enable row level security;
drop policy if exists "showroom read customers" on public."customers";
drop policy if exists "showroom write customers" on public."customers";
drop policy if exists "showroom insert customers" on public."customers";
drop policy if exists "showroom update customers" on public."customers";
drop policy if exists "showroom delete customers" on public."customers";
create policy "showroom read customers" on public."customers" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert customers" on public."customers" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update customers" on public."customers" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- purchase_invoices
create table if not exists public."purchase_invoices" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "number" text not null,
  "supplier_id" text not null,
  "supplier_invoice_no" text,
  "date" date,
  "payment_terms" text,
  "due_date" date,
  "branch_id" text,
  "lines" jsonb,
  "extra_costs" jsonb,
  "extra_costs_paid_to" text,
  "extra_costs_account_id" text,
  "subtotal" numeric,
  "extra_cost_total" numeric,
  "total" numeric,
  "notes" text,
  "status" text,
  "cancel_reason" text,
  "user_id" text,
  "user_name" text
);
alter table public."purchase_invoices" add column if not exists "created_at" timestamptz;
alter table public."purchase_invoices" add column if not exists "updated_at" timestamptz;
alter table public."purchase_invoices" add column if not exists "is_deleted" boolean;
alter table public."purchase_invoices" add column if not exists "number" text;
alter table public."purchase_invoices" add column if not exists "supplier_id" text;
alter table public."purchase_invoices" add column if not exists "supplier_invoice_no" text;
alter table public."purchase_invoices" add column if not exists "date" date;
alter table public."purchase_invoices" add column if not exists "payment_terms" text;
alter table public."purchase_invoices" add column if not exists "due_date" date;
alter table public."purchase_invoices" add column if not exists "branch_id" text;
alter table public."purchase_invoices" add column if not exists "lines" jsonb;
alter table public."purchase_invoices" add column if not exists "extra_costs" jsonb;
alter table public."purchase_invoices" add column if not exists "extra_costs_paid_to" text;
alter table public."purchase_invoices" add column if not exists "extra_costs_account_id" text;
alter table public."purchase_invoices" add column if not exists "subtotal" numeric;
alter table public."purchase_invoices" add column if not exists "extra_cost_total" numeric;
alter table public."purchase_invoices" add column if not exists "total" numeric;
alter table public."purchase_invoices" add column if not exists "notes" text;
alter table public."purchase_invoices" add column if not exists "status" text;
alter table public."purchase_invoices" add column if not exists "cancel_reason" text;
alter table public."purchase_invoices" add column if not exists "user_id" text;
alter table public."purchase_invoices" add column if not exists "user_name" text;
create index if not exists "purchase_invoices_updated_at_idx" on public."purchase_invoices" ("updated_at");
create index if not exists "purchase_invoices_supplier_id_idx" on public."purchase_invoices" ("supplier_id");
create index if not exists "purchase_invoices_date_idx" on public."purchase_invoices" ("date");
drop trigger if exists "purchase_invoices_touch" on public."purchase_invoices";
create trigger "purchase_invoices_touch" before insert or update on public."purchase_invoices" for each row execute function public.showroom_touch();
alter table public."purchase_invoices" enable row level security;
drop policy if exists "showroom read purchase_invoices" on public."purchase_invoices";
drop policy if exists "showroom write purchase_invoices" on public."purchase_invoices";
drop policy if exists "showroom insert purchase_invoices" on public."purchase_invoices";
drop policy if exists "showroom update purchase_invoices" on public."purchase_invoices";
drop policy if exists "showroom delete purchase_invoices" on public."purchase_invoices";
create policy "showroom read purchase_invoices" on public."purchase_invoices" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert purchase_invoices" on public."purchase_invoices" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update purchase_invoices" on public."purchase_invoices" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- purchase_returns
create table if not exists public."purchase_returns" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "number" text not null,
  "supplier_id" text not null,
  "date" date,
  "branch_id" text,
  "unit_ids" jsonb,
  "part_lines" jsonb,
  "amount" numeric,
  "reason" text,
  "user_id" text,
  "user_name" text
);
alter table public."purchase_returns" add column if not exists "created_at" timestamptz;
alter table public."purchase_returns" add column if not exists "updated_at" timestamptz;
alter table public."purchase_returns" add column if not exists "is_deleted" boolean;
alter table public."purchase_returns" add column if not exists "number" text;
alter table public."purchase_returns" add column if not exists "supplier_id" text;
alter table public."purchase_returns" add column if not exists "date" date;
alter table public."purchase_returns" add column if not exists "branch_id" text;
alter table public."purchase_returns" add column if not exists "unit_ids" jsonb;
alter table public."purchase_returns" add column if not exists "part_lines" jsonb;
alter table public."purchase_returns" add column if not exists "amount" numeric;
alter table public."purchase_returns" add column if not exists "reason" text;
alter table public."purchase_returns" add column if not exists "user_id" text;
alter table public."purchase_returns" add column if not exists "user_name" text;
create index if not exists "purchase_returns_updated_at_idx" on public."purchase_returns" ("updated_at");
create index if not exists "purchase_returns_supplier_id_idx" on public."purchase_returns" ("supplier_id");
drop trigger if exists "purchase_returns_touch" on public."purchase_returns";
create trigger "purchase_returns_touch" before insert or update on public."purchase_returns" for each row execute function public.showroom_touch();
alter table public."purchase_returns" enable row level security;
drop policy if exists "showroom read purchase_returns" on public."purchase_returns";
drop policy if exists "showroom write purchase_returns" on public."purchase_returns";
drop policy if exists "showroom insert purchase_returns" on public."purchase_returns";
drop policy if exists "showroom update purchase_returns" on public."purchase_returns";
drop policy if exists "showroom delete purchase_returns" on public."purchase_returns";
create policy "showroom read purchase_returns" on public."purchase_returns" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert purchase_returns" on public."purchase_returns" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update purchase_returns" on public."purchase_returns" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- sales
create table if not exists public."sales" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "number" text not null,
  "date" timestamptz,
  "branch_id" text,
  "customer_id" text not null,
  "salesperson_id" text,
  "salesperson_name" text,
  "payment_mode" text,
  "status" text,
  "lines" jsonb,
  "subtotal" numeric,
  "discount" numeric,
  "charges_total" numeric,
  "markup_amount" numeric,
  "total" numeric,
  "trade_in_id" text,
  "trade_in_value" numeric,
  "booking_model_id" text,
  "booking_color" text,
  "delivered_at" timestamptz,
  "promised_date" date,
  "plan" jsonb,
  "registration_id" text,
  "notes" text,
  "return_info" jsonb,
  "cancel_info" jsonb
);
alter table public."sales" add column if not exists "created_at" timestamptz;
alter table public."sales" add column if not exists "updated_at" timestamptz;
alter table public."sales" add column if not exists "is_deleted" boolean;
alter table public."sales" add column if not exists "number" text;
alter table public."sales" add column if not exists "date" timestamptz;
alter table public."sales" add column if not exists "branch_id" text;
alter table public."sales" add column if not exists "customer_id" text;
alter table public."sales" add column if not exists "salesperson_id" text;
alter table public."sales" add column if not exists "salesperson_name" text;
alter table public."sales" add column if not exists "payment_mode" text;
alter table public."sales" add column if not exists "status" text;
alter table public."sales" add column if not exists "lines" jsonb;
alter table public."sales" add column if not exists "subtotal" numeric;
alter table public."sales" add column if not exists "discount" numeric;
alter table public."sales" add column if not exists "charges_total" numeric;
alter table public."sales" add column if not exists "markup_amount" numeric;
alter table public."sales" add column if not exists "total" numeric;
alter table public."sales" add column if not exists "trade_in_id" text;
alter table public."sales" add column if not exists "trade_in_value" numeric;
alter table public."sales" add column if not exists "booking_model_id" text;
alter table public."sales" add column if not exists "booking_color" text;
alter table public."sales" add column if not exists "delivered_at" timestamptz;
alter table public."sales" add column if not exists "promised_date" date;
alter table public."sales" add column if not exists "plan" jsonb;
alter table public."sales" add column if not exists "registration_id" text;
alter table public."sales" add column if not exists "notes" text;
alter table public."sales" add column if not exists "return_info" jsonb;
alter table public."sales" add column if not exists "cancel_info" jsonb;
create index if not exists "sales_updated_at_idx" on public."sales" ("updated_at");
create index if not exists "sales_customer_id_idx" on public."sales" ("customer_id");
create index if not exists "sales_date_idx" on public."sales" ("date");
create index if not exists "sales_status_idx" on public."sales" ("status");
drop trigger if exists "sales_touch" on public."sales";
create trigger "sales_touch" before insert or update on public."sales" for each row execute function public.showroom_touch();
alter table public."sales" enable row level security;
drop policy if exists "showroom read sales" on public."sales";
drop policy if exists "showroom write sales" on public."sales";
drop policy if exists "showroom insert sales" on public."sales";
drop policy if exists "showroom update sales" on public."sales";
drop policy if exists "showroom delete sales" on public."sales";
create policy "showroom read sales" on public."sales" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert sales" on public."sales" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update sales" on public."sales" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- installments
create table if not exists public."installments" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "sale_id" text not null,
  "customer_id" text,
  "seq" integer,
  "due_date" date,
  "amount" numeric,
  "late_fee" numeric,
  "late_fee_assessed_at" timestamptz
);
alter table public."installments" add column if not exists "created_at" timestamptz;
alter table public."installments" add column if not exists "updated_at" timestamptz;
alter table public."installments" add column if not exists "is_deleted" boolean;
alter table public."installments" add column if not exists "sale_id" text;
alter table public."installments" add column if not exists "customer_id" text;
alter table public."installments" add column if not exists "seq" integer;
alter table public."installments" add column if not exists "due_date" date;
alter table public."installments" add column if not exists "amount" numeric;
alter table public."installments" add column if not exists "late_fee" numeric;
alter table public."installments" add column if not exists "late_fee_assessed_at" timestamptz;
create index if not exists "installments_updated_at_idx" on public."installments" ("updated_at");
create index if not exists "installments_sale_id_idx" on public."installments" ("sale_id");
create index if not exists "installments_due_date_idx" on public."installments" ("due_date");
drop trigger if exists "installments_touch" on public."installments";
create trigger "installments_touch" before insert or update on public."installments" for each row execute function public.showroom_touch();
alter table public."installments" enable row level security;
drop policy if exists "showroom read installments" on public."installments";
drop policy if exists "showroom write installments" on public."installments";
drop policy if exists "showroom insert installments" on public."installments";
drop policy if exists "showroom update installments" on public."installments";
drop policy if exists "showroom delete installments" on public."installments";
create policy "showroom read installments" on public."installments" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert installments" on public."installments" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update installments" on public."installments" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- trade_ins
create table if not exists public."trade_ins" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "sale_id" text,
  "customer_id" text,
  "model_id" text,
  "motor_no" text,
  "chassis_no" text,
  "color" text,
  "year" integer,
  "condition_notes" text,
  "agreed_value" numeric,
  "unit_id" text,
  "date" timestamptz
);
alter table public."trade_ins" add column if not exists "created_at" timestamptz;
alter table public."trade_ins" add column if not exists "updated_at" timestamptz;
alter table public."trade_ins" add column if not exists "is_deleted" boolean;
alter table public."trade_ins" add column if not exists "sale_id" text;
alter table public."trade_ins" add column if not exists "customer_id" text;
alter table public."trade_ins" add column if not exists "model_id" text;
alter table public."trade_ins" add column if not exists "motor_no" text;
alter table public."trade_ins" add column if not exists "chassis_no" text;
alter table public."trade_ins" add column if not exists "color" text;
alter table public."trade_ins" add column if not exists "year" integer;
alter table public."trade_ins" add column if not exists "condition_notes" text;
alter table public."trade_ins" add column if not exists "agreed_value" numeric;
alter table public."trade_ins" add column if not exists "unit_id" text;
alter table public."trade_ins" add column if not exists "date" timestamptz;
create index if not exists "trade_ins_updated_at_idx" on public."trade_ins" ("updated_at");
drop trigger if exists "trade_ins_touch" on public."trade_ins";
create trigger "trade_ins_touch" before insert or update on public."trade_ins" for each row execute function public.showroom_touch();
alter table public."trade_ins" enable row level security;
drop policy if exists "showroom read trade_ins" on public."trade_ins";
drop policy if exists "showroom write trade_ins" on public."trade_ins";
drop policy if exists "showroom insert trade_ins" on public."trade_ins";
drop policy if exists "showroom update trade_ins" on public."trade_ins";
drop policy if exists "showroom delete trade_ins" on public."trade_ins";
create policy "showroom read trade_ins" on public."trade_ins" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert trade_ins" on public."trade_ins" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update trade_ins" on public."trade_ins" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- registrations
create table if not exists public."registrations" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "sale_id" text not null,
  "customer_id" text,
  "unit_id" text,
  "registration_fee" numeric,
  "plate_charge" numeric,
  "status" text,
  "registration_no" text,
  "plate_no" text,
  "applied_date" date,
  "received_date" date,
  "handed_date" date,
  "notes" text
);
alter table public."registrations" add column if not exists "created_at" timestamptz;
alter table public."registrations" add column if not exists "updated_at" timestamptz;
alter table public."registrations" add column if not exists "is_deleted" boolean;
alter table public."registrations" add column if not exists "sale_id" text;
alter table public."registrations" add column if not exists "customer_id" text;
alter table public."registrations" add column if not exists "unit_id" text;
alter table public."registrations" add column if not exists "registration_fee" numeric;
alter table public."registrations" add column if not exists "plate_charge" numeric;
alter table public."registrations" add column if not exists "status" text;
alter table public."registrations" add column if not exists "registration_no" text;
alter table public."registrations" add column if not exists "plate_no" text;
alter table public."registrations" add column if not exists "applied_date" date;
alter table public."registrations" add column if not exists "received_date" date;
alter table public."registrations" add column if not exists "handed_date" date;
alter table public."registrations" add column if not exists "notes" text;
create index if not exists "registrations_updated_at_idx" on public."registrations" ("updated_at");
create index if not exists "registrations_status_idx" on public."registrations" ("status");
drop trigger if exists "registrations_touch" on public."registrations";
create trigger "registrations_touch" before insert or update on public."registrations" for each row execute function public.showroom_touch();
alter table public."registrations" enable row level security;
drop policy if exists "showroom read registrations" on public."registrations";
drop policy if exists "showroom write registrations" on public."registrations";
drop policy if exists "showroom insert registrations" on public."registrations";
drop policy if exists "showroom update registrations" on public."registrations";
drop policy if exists "showroom delete registrations" on public."registrations";
create policy "showroom read registrations" on public."registrations" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert registrations" on public."registrations" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update registrations" on public."registrations" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- warranty_claims
create table if not exists public."warranty_claims" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "number" text not null,
  "date" date not null,
  "branch_id" text,
  "user_id" text,
  "user_name" text,
  "unit_id" text,
  "sale_id" text,
  "customer_id" text,
  "kind" text,
  "part_id" text,
  "qty" numeric,
  "part" text,
  "issue" text,
  "odometer_km" numeric,
  "in_warranty" boolean,
  "coverage_note" text,
  "accepted" boolean,
  "status" text,
  "supplier_id" text,
  "supplier_ref" text,
  "sent_to_supplier_date" date,
  "resolution" text,
  "resolution_notes" text,
  "old_serial" text,
  "new_serial" text,
  "resolved_date" date,
  "closed_date" date,
  "notes" text
);
alter table public."warranty_claims" add column if not exists "created_at" timestamptz;
alter table public."warranty_claims" add column if not exists "updated_at" timestamptz;
alter table public."warranty_claims" add column if not exists "is_deleted" boolean;
alter table public."warranty_claims" add column if not exists "number" text;
alter table public."warranty_claims" add column if not exists "date" date;
alter table public."warranty_claims" add column if not exists "branch_id" text;
alter table public."warranty_claims" add column if not exists "user_id" text;
alter table public."warranty_claims" add column if not exists "user_name" text;
alter table public."warranty_claims" add column if not exists "unit_id" text;
alter table public."warranty_claims" add column if not exists "sale_id" text;
alter table public."warranty_claims" add column if not exists "customer_id" text;
alter table public."warranty_claims" add column if not exists "kind" text;
alter table public."warranty_claims" add column if not exists "part_id" text;
alter table public."warranty_claims" add column if not exists "qty" numeric;
alter table public."warranty_claims" add column if not exists "part" text;
alter table public."warranty_claims" add column if not exists "issue" text;
alter table public."warranty_claims" add column if not exists "odometer_km" numeric;
alter table public."warranty_claims" add column if not exists "in_warranty" boolean;
alter table public."warranty_claims" add column if not exists "coverage_note" text;
alter table public."warranty_claims" add column if not exists "accepted" boolean;
alter table public."warranty_claims" add column if not exists "status" text;
alter table public."warranty_claims" add column if not exists "supplier_id" text;
alter table public."warranty_claims" add column if not exists "supplier_ref" text;
alter table public."warranty_claims" add column if not exists "sent_to_supplier_date" date;
alter table public."warranty_claims" add column if not exists "resolution" text;
alter table public."warranty_claims" add column if not exists "resolution_notes" text;
alter table public."warranty_claims" add column if not exists "old_serial" text;
alter table public."warranty_claims" add column if not exists "new_serial" text;
alter table public."warranty_claims" add column if not exists "resolved_date" date;
alter table public."warranty_claims" add column if not exists "closed_date" date;
alter table public."warranty_claims" add column if not exists "notes" text;
create index if not exists "warranty_claims_updated_at_idx" on public."warranty_claims" ("updated_at");
create index if not exists "warranty_claims_status_idx" on public."warranty_claims" ("status");
create index if not exists "warranty_claims_unit_id_idx" on public."warranty_claims" ("unit_id");
drop trigger if exists "warranty_claims_touch" on public."warranty_claims";
create trigger "warranty_claims_touch" before insert or update on public."warranty_claims" for each row execute function public.showroom_touch();
alter table public."warranty_claims" enable row level security;
drop policy if exists "showroom read warranty_claims" on public."warranty_claims";
drop policy if exists "showroom write warranty_claims" on public."warranty_claims";
drop policy if exists "showroom insert warranty_claims" on public."warranty_claims";
drop policy if exists "showroom update warranty_claims" on public."warranty_claims";
drop policy if exists "showroom delete warranty_claims" on public."warranty_claims";
create policy "showroom read warranty_claims" on public."warranty_claims" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert warranty_claims" on public."warranty_claims" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update warranty_claims" on public."warranty_claims" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- payments
create table if not exists public."payments" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "receipt_no" text not null,
  "date" timestamptz not null,
  "branch_id" text,
  "user_id" text,
  "user_name" text,
  "direction" text not null,
  "party_type" text not null,
  "party_id" text not null,
  "kind" text not null,
  "sale_id" text,
  "purchase_invoice_id" text,
  "amount" numeric not null,
  "splits" jsonb,
  "allocations" jsonb,
  "note" text,
  "reversal_of_id" text,
  "reversal_reason" text
);
alter table public."payments" add column if not exists "created_at" timestamptz;
alter table public."payments" add column if not exists "updated_at" timestamptz;
alter table public."payments" add column if not exists "is_deleted" boolean;
alter table public."payments" add column if not exists "receipt_no" text;
alter table public."payments" add column if not exists "date" timestamptz;
alter table public."payments" add column if not exists "branch_id" text;
alter table public."payments" add column if not exists "user_id" text;
alter table public."payments" add column if not exists "user_name" text;
alter table public."payments" add column if not exists "direction" text;
alter table public."payments" add column if not exists "party_type" text;
alter table public."payments" add column if not exists "party_id" text;
alter table public."payments" add column if not exists "kind" text;
alter table public."payments" add column if not exists "sale_id" text;
alter table public."payments" add column if not exists "purchase_invoice_id" text;
alter table public."payments" add column if not exists "amount" numeric;
alter table public."payments" add column if not exists "splits" jsonb;
alter table public."payments" add column if not exists "allocations" jsonb;
alter table public."payments" add column if not exists "note" text;
alter table public."payments" add column if not exists "reversal_of_id" text;
alter table public."payments" add column if not exists "reversal_reason" text;
create index if not exists "payments_updated_at_idx" on public."payments" ("updated_at");
create index if not exists "payments_party_id_idx" on public."payments" ("party_id");
create index if not exists "payments_sale_id_idx" on public."payments" ("sale_id");
create index if not exists "payments_date_idx" on public."payments" ("date");
drop trigger if exists "payments_touch" on public."payments";
create trigger "payments_touch" before insert or update on public."payments" for each row execute function public.showroom_touch();
alter table public."payments" enable row level security;
drop policy if exists "showroom read payments" on public."payments";
drop policy if exists "showroom write payments" on public."payments";
drop policy if exists "showroom insert payments" on public."payments";
drop policy if exists "showroom update payments" on public."payments";
drop policy if exists "showroom delete payments" on public."payments";
create policy "showroom read payments" on public."payments" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert payments" on public."payments" for insert to authenticated with check ((select private.is_staff()));

-- expenses
create table if not exists public."expenses" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "number" text not null,
  "date" date not null,
  "category" text,
  "amount" numeric not null,
  "account_id" text,
  "method" text,
  "unit_id" text,
  "note" text,
  "branch_id" text,
  "user_id" text,
  "user_name" text
);
alter table public."expenses" add column if not exists "created_at" timestamptz;
alter table public."expenses" add column if not exists "updated_at" timestamptz;
alter table public."expenses" add column if not exists "is_deleted" boolean;
alter table public."expenses" add column if not exists "number" text;
alter table public."expenses" add column if not exists "date" date;
alter table public."expenses" add column if not exists "category" text;
alter table public."expenses" add column if not exists "amount" numeric;
alter table public."expenses" add column if not exists "account_id" text;
alter table public."expenses" add column if not exists "method" text;
alter table public."expenses" add column if not exists "unit_id" text;
alter table public."expenses" add column if not exists "note" text;
alter table public."expenses" add column if not exists "branch_id" text;
alter table public."expenses" add column if not exists "user_id" text;
alter table public."expenses" add column if not exists "user_name" text;
create index if not exists "expenses_updated_at_idx" on public."expenses" ("updated_at");
create index if not exists "expenses_date_idx" on public."expenses" ("date");
drop trigger if exists "expenses_touch" on public."expenses";
create trigger "expenses_touch" before insert or update on public."expenses" for each row execute function public.showroom_touch();
alter table public."expenses" enable row level security;
drop policy if exists "showroom read expenses" on public."expenses";
drop policy if exists "showroom write expenses" on public."expenses";
drop policy if exists "showroom insert expenses" on public."expenses";
drop policy if exists "showroom update expenses" on public."expenses";
drop policy if exists "showroom delete expenses" on public."expenses";
create policy "showroom read expenses" on public."expenses" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert expenses" on public."expenses" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update expenses" on public."expenses" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- recurring_expenses
create table if not exists public."recurring_expenses" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "category" text,
  "amount" numeric,
  "note" text,
  "day_of_month" integer,
  "account_id" text,
  "branch_id" text,
  "is_active" boolean,
  "last_posted_month" text
);
alter table public."recurring_expenses" add column if not exists "created_at" timestamptz;
alter table public."recurring_expenses" add column if not exists "updated_at" timestamptz;
alter table public."recurring_expenses" add column if not exists "is_deleted" boolean;
alter table public."recurring_expenses" add column if not exists "category" text;
alter table public."recurring_expenses" add column if not exists "amount" numeric;
alter table public."recurring_expenses" add column if not exists "note" text;
alter table public."recurring_expenses" add column if not exists "day_of_month" integer;
alter table public."recurring_expenses" add column if not exists "account_id" text;
alter table public."recurring_expenses" add column if not exists "branch_id" text;
alter table public."recurring_expenses" add column if not exists "is_active" boolean;
alter table public."recurring_expenses" add column if not exists "last_posted_month" text;
create index if not exists "recurring_expenses_updated_at_idx" on public."recurring_expenses" ("updated_at");
drop trigger if exists "recurring_expenses_touch" on public."recurring_expenses";
create trigger "recurring_expenses_touch" before insert or update on public."recurring_expenses" for each row execute function public.showroom_touch();
alter table public."recurring_expenses" enable row level security;
drop policy if exists "showroom read recurring_expenses" on public."recurring_expenses";
drop policy if exists "showroom write recurring_expenses" on public."recurring_expenses";
drop policy if exists "showroom insert recurring_expenses" on public."recurring_expenses";
drop policy if exists "showroom update recurring_expenses" on public."recurring_expenses";
drop policy if exists "showroom delete recurring_expenses" on public."recurring_expenses";
create policy "showroom read recurring_expenses" on public."recurring_expenses" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert recurring_expenses" on public."recurring_expenses" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update recurring_expenses" on public."recurring_expenses" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- audit_log
create table if not exists public."audit_log" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "at" timestamptz not null,
  "user_id" text,
  "user_name" text,
  "action" text,
  "entity" text,
  "record_id" text,
  "summary" text,
  "before" jsonb,
  "after" jsonb
);
alter table public."audit_log" add column if not exists "created_at" timestamptz;
alter table public."audit_log" add column if not exists "updated_at" timestamptz;
alter table public."audit_log" add column if not exists "is_deleted" boolean;
alter table public."audit_log" add column if not exists "at" timestamptz;
alter table public."audit_log" add column if not exists "user_id" text;
alter table public."audit_log" add column if not exists "user_name" text;
alter table public."audit_log" add column if not exists "action" text;
alter table public."audit_log" add column if not exists "entity" text;
alter table public."audit_log" add column if not exists "record_id" text;
alter table public."audit_log" add column if not exists "summary" text;
alter table public."audit_log" add column if not exists "before" jsonb;
alter table public."audit_log" add column if not exists "after" jsonb;
create index if not exists "audit_log_updated_at_idx" on public."audit_log" ("updated_at");
create index if not exists "audit_log_at_idx" on public."audit_log" ("at");
drop trigger if exists "audit_log_touch" on public."audit_log";
create trigger "audit_log_touch" before insert or update on public."audit_log" for each row execute function public.showroom_touch();
alter table public."audit_log" enable row level security;
drop policy if exists "showroom read audit_log" on public."audit_log";
drop policy if exists "showroom write audit_log" on public."audit_log";
drop policy if exists "showroom insert audit_log" on public."audit_log";
drop policy if exists "showroom update audit_log" on public."audit_log";
drop policy if exists "showroom delete audit_log" on public."audit_log";
create policy "showroom read audit_log" on public."audit_log" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert audit_log" on public."audit_log" for insert to authenticated with check ((select private.is_staff()));

-- messages
create table if not exists public."messages" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "channel" text,
  "recipient" text,
  "customer_id" text,
  "text" text,
  "status" text,
  "related_type" text,
  "related_id" text,
  "user_name" text
);
alter table public."messages" add column if not exists "created_at" timestamptz;
alter table public."messages" add column if not exists "updated_at" timestamptz;
alter table public."messages" add column if not exists "is_deleted" boolean;
alter table public."messages" add column if not exists "channel" text;
alter table public."messages" add column if not exists "recipient" text;
alter table public."messages" add column if not exists "customer_id" text;
alter table public."messages" add column if not exists "text" text;
alter table public."messages" add column if not exists "status" text;
alter table public."messages" add column if not exists "related_type" text;
alter table public."messages" add column if not exists "related_id" text;
alter table public."messages" add column if not exists "user_name" text;
create index if not exists "messages_updated_at_idx" on public."messages" ("updated_at");
drop trigger if exists "messages_touch" on public."messages";
create trigger "messages_touch" before insert or update on public."messages" for each row execute function public.showroom_touch();
alter table public."messages" enable row level security;
drop policy if exists "showroom read messages" on public."messages";
drop policy if exists "showroom write messages" on public."messages";
drop policy if exists "showroom insert messages" on public."messages";
drop policy if exists "showroom update messages" on public."messages";
drop policy if exists "showroom delete messages" on public."messages";
create policy "showroom read messages" on public."messages" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert messages" on public."messages" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update messages" on public."messages" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- attachments
create table if not exists public."attachments" (
  "id" text primary key not null,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "is_deleted" boolean,
  "owner_type" text not null,
  "owner_id" text not null,
  "kind" text,
  "name" text,
  "mime_type" text,
  "data_url" text
);
alter table public."attachments" add column if not exists "created_at" timestamptz;
alter table public."attachments" add column if not exists "updated_at" timestamptz;
alter table public."attachments" add column if not exists "is_deleted" boolean;
alter table public."attachments" add column if not exists "owner_type" text;
alter table public."attachments" add column if not exists "owner_id" text;
alter table public."attachments" add column if not exists "kind" text;
alter table public."attachments" add column if not exists "name" text;
alter table public."attachments" add column if not exists "mime_type" text;
alter table public."attachments" add column if not exists "data_url" text;
create index if not exists "attachments_updated_at_idx" on public."attachments" ("updated_at");
create index if not exists "attachments_owner_type_owner_id_idx" on public."attachments" ("owner_type", "owner_id");
drop trigger if exists "attachments_touch" on public."attachments";
create trigger "attachments_touch" before insert or update on public."attachments" for each row execute function public.showroom_touch();
alter table public."attachments" enable row level security;
drop policy if exists "showroom read attachments" on public."attachments";
drop policy if exists "showroom write attachments" on public."attachments";
drop policy if exists "showroom insert attachments" on public."attachments";
drop policy if exists "showroom update attachments" on public."attachments";
drop policy if exists "showroom delete attachments" on public."attachments";
create policy "showroom read attachments" on public."attachments" for select to authenticated using ((select private.is_staff()));
create policy "showroom insert attachments" on public."attachments" for insert to authenticated with check ((select private.is_staff()));
create policy "showroom update attachments" on public."attachments" for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- ---------------------------------------------------------------------------
-- Live updates between PCs, tablets and phones (Supabase Realtime)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['settings', 'branches', 'accounts', 'models', 'units', 'parts', 'part_adjustments', 'suppliers', 'customers', 'purchase_invoices', 'purchase_returns', 'sales', 'installments', 'trade_ins', 'registrations', 'warranty_claims', 'payments', 'expenses', 'recurring_expenses', 'audit_log', 'messages'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tells the app this database is ready
-- ---------------------------------------------------------------------------
create or replace function public.showroom_schema_version()
returns integer
language sql
stable
as $$ select 2 $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- First admin
-- ---------------------------------------------------------------------------
-- 1. Supabase dashboard > Authentication > Users > Add user (email + password, auto confirm).
-- 2. Run this once with that email (change it first):
--
--   insert into public.user_roles (user_id, email, role, full_name)
--   select id, email, 'admin', 'Owner' from auth.users where email = 'owner@example.com'
--   on conflict (user_id) do update set role = 'admin';
--
-- 3. Deploy supabase/functions/manage-users so the admin can add Managers and Salespersons
--    from Settings > Users.
-- 4. Authentication > Sign In / Providers: turn OFF "Allow new users to sign up". Staff accounts
--    are made by the admin from the app, so nobody needs to sign up on their own.
