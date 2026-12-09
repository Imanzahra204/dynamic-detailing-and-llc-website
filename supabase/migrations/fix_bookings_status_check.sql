-- ============================================================================
-- Dynamic Detailing & Custom's LLC — Safe, Idempotent Migration
-- Fixes: new row for relation "bookings" violates check constraint "bookings_status_check"
--
-- What this migration does:
-- 1. Preserves all existing booking rows and their current status values.
-- 2. Keeps Row Level Security (RLS) enabled and all security policies intact.
-- 3. Atomically replaces any outdated status/payment_status CHECK constraints
--    on public.bookings with the exact allowed values used by the application:
--      status:         pending, confirmed, in_progress, completed, cancelled, rejected, no_show
--      payment_status: unpaid, deposit_paid, paid, refunded
--
-- Where to run: Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================================

-- Optional diagnostic (read-only): see existing status values and constraints before applying
-- select status, count(*) from public.bookings group by status order by status;
-- select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.bookings'::regclass and contype = 'c';

begin;

-- Ensure required workflow columns exist without touching existing rows
alter table public.bookings add column if not exists paid_amount_cents integer not null default 0;
alter table public.bookings add column if not exists payment_status text not null default 'unpaid';
alter table public.bookings add column if not exists internal_notes text not null default '';
alter table public.bookings add column if not exists updated_at timestamptz not null default now();

-- Drop any legacy status CHECK constraint(s) on public.bookings (including auto-named ones)
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and contype = 'c'
      and (
        conname = 'bookings_status_check'
        or (
          pg_get_constraintdef(oid) ~* '\bstatus\b'
          and pg_get_constraintdef(oid) !~* '\bpayment_status\b'
        )
      )
  loop
    execute format('alter table public.bookings drop constraint if exists %I', r.conname);
  end loop;
end $$;

-- Re-add the canonical bookings_status_check matching all Admin Dashboard & Booking workflows
alter table public.bookings
  add constraint bookings_status_check
  check (
    status in (
      'pending',
      'confirmed',
      'in_progress',
      'completed',
      'cancelled',
      'rejected',
      'no_show'
    )
  );

-- Align payment_status CHECK constraint with all app payment statuses
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and contype = 'c'
      and (
        conname = 'bookings_payment_status_check'
        or pg_get_constraintdef(oid) ~* '\bpayment_status\b'
      )
  loop
    execute format('alter table public.bookings drop constraint if exists %I', r.conname);
  end loop;
end $$;

alter table public.bookings
  add constraint bookings_payment_status_check
  check (
    payment_status in ('unpaid', 'deposit_paid', 'paid', 'refunded')
  );

-- Ensure Row Level Security remains strictly enabled on public.bookings
alter table public.bookings enable row level security;

commit;

-- Verification query (read-only): confirm updated constraints & RLS status
select
  conname as constraint_name,
  pg_get_constraintdef(oid) as constraint_definition
from pg_constraint
where conrelid = 'public.bookings'::regclass
  and contype = 'c'
order by conname;
