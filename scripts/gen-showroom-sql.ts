// Writes SHOWROOM_SETUP.sql from src/data/schema.ts, so the database always has exactly the
// columns the app sends. Run after changing schema.ts:
//
//   node scripts/gen-showroom-sql.ts
//
// (Node 22.18+ runs TypeScript files directly.)

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TABLES, toColumn, SHOWROOM_SCHEMA_VERSION, type TableDef } from '../src/data/schema.ts';

const q = (ident: string) => `"${ident}"`;

function tableSql(t: TableDef): string {
  const cols = t.columns.map((col) => {
    const name = toColumn(col.field);
    const notNull = col.required ? ' not null' : '';
    const pk = col.field === 'id' ? ' primary key' : '';
    return `  ${q(name)} ${col.type}${pk}${notNull}`;
  });
  const out: string[] = [];
  out.push(`-- ${t.name}`);
  out.push(`create table if not exists public.${q(t.name)} (\n${cols.join(',\n')}\n);`);
  // Columns added in later versions reach older databases too.
  for (const col of t.columns) {
    if (col.field === 'id') continue;
    out.push(`alter table public.${q(t.name)} add column if not exists ${q(toColumn(col.field))} ${col.type};`);
  }
  out.push(`create index if not exists ${q(`${t.name}_updated_at_idx`)} on public.${q(t.name)} (${q('updated_at')});`);
  for (const idx of t.indexes || []) {
    const cols = idx.map((f) => q(toColumn(f))).join(', ');
    const name = `${t.name}_${idx.map(toColumn).join('_')}_idx`;
    out.push(`create index if not exists ${q(name)} on public.${q(t.name)} (${cols});`);
  }
  for (const uq of t.unique || []) {
    const cols = uq.map((f) => `upper(trim(${q(toColumn(f))}))`).join(', ');
    const name = `${t.name}_${uq.map(toColumn).join('_')}_uniq`;
    out.push(
      `create unique index if not exists ${q(name)} on public.${q(t.name)} (${cols}) where coalesce(${q('is_deleted')}, false) = false;`
    );
  }
  out.push(`drop trigger if exists ${q(`${t.name}_touch`)} on public.${q(t.name)};`);
  out.push(
    `create trigger ${q(`${t.name}_touch`)} before insert or update on public.${q(t.name)} for each row execute function public.showroom_touch();`
  );
  out.push(`alter table public.${q(t.name)} enable row level security;`);
  out.push(...policySql(t));
  return out.join('\n');
}

function policySql(t: TableDef): string[] {
  const table = `public.${q(t.name)}`;
  // Only staff (a login with a row in user_roles) can see or change showroom data. Someone who
  // signs up on their own has no role and gets nothing.
  const signedIn = '(select private.is_staff())';
  const drops = ['read', 'write', 'insert', 'update', 'delete'].map(
    (p) => `drop policy if exists ${q(`showroom ${p} ${t.name}`)} on ${table};`
  );
  if (t.name === 'settings') {
    // Everyone signed in reads the store settings (prints need them); only an admin changes them.
    return [
      ...drops,
      `create policy ${q(`showroom read ${t.name}`)} on ${table} for select to authenticated using (${signedIn});`,
      `create policy ${q(`showroom insert ${t.name}`)} on ${table} for insert to authenticated with check ((select private.is_admin()));`,
      `create policy ${q(`showroom update ${t.name}`)} on ${table} for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));`,
    ];
  }
  if (t.insertOnly) {
    // Receipts and the activity log are never changed or removed, not even by an admin.
    return [
      ...drops,
      `create policy ${q(`showroom read ${t.name}`)} on ${table} for select to authenticated using (${signedIn});`,
      `create policy ${q(`showroom insert ${t.name}`)} on ${table} for insert to authenticated with check (${signedIn});`,
    ];
  }
  return [
    ...drops,
    `create policy ${q(`showroom read ${t.name}`)} on ${table} for select to authenticated using (${signedIn});`,
    `create policy ${q(`showroom insert ${t.name}`)} on ${table} for insert to authenticated with check (${signedIn});`,
    `create policy ${q(`showroom update ${t.name}`)} on ${table} for update to authenticated using (${signedIn}) with check (${signedIn});`,
  ];
}

const header = `-- ============================================================================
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
`;

const realtime = `
-- ---------------------------------------------------------------------------
-- Live updates between PCs, tablets and phones (Supabase Realtime)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array[${TABLES.filter((t) => !t.onDemand)
      .map((t) => `'${t.name}'`)
      .join(', ')}] loop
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
as $$ select ${SHOWROOM_SCHEMA_VERSION} $$;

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
`;

const sql = header + TABLES.map(tableSql).join('\n\n') + '\n' + realtime;
const outFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'SHOWROOM_SETUP.sql');
writeFileSync(outFile, sql);
console.log(`Wrote ${outFile} (${TABLES.length} tables)`);
