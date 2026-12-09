-- Dynamic Detailing & Custom's LLC — Complete Supabase Schema, Admin Auth Profiles & Strict RLS
-- Safe to re-run in Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. ADMINISTRATOR ROLE PROFILES (Linked to Supabase Auth users)
-- Ordinary signed-up users NEVER receive admin access unless an active row
-- exists for their auth.users UUID in public.admin_profiles.
-- ============================================================================
create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null default 'admin' check (role in ('owner', 'admin', 'staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_admin_profiles_email on public.admin_profiles (lower(email));

-- Security-definer helper used by RLS policies across all tables (non-recursive)
create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.admin_profiles
    where auth.uid() is not null
      and user_id = auth.uid()
      and is_active = true
      and role in ('owner', 'admin', 'staff')
  );
$$;

revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to anon, authenticated;

-- ============================================================================
-- 2. SERVICES & ADD-ONS
-- ============================================================================
create table if not exists public.services (
  id text primary key,
  name text not null,
  slug text unique not null,
  category text not null,
  short_description text not null default '',
  description text not null default '',
  starting_price_cents integer check (starting_price_cents is null or starting_price_cents >= 0),
  price_note text not null default 'Starting at',
  duration_minutes integer not null check (duration_minutes >= 15 and duration_minutes <= 1440),
  buffer_minutes integer not null default 30 check (buffer_minutes >= 0 and buffer_minutes <= 240),
  image_url text not null default '',
  eligible_vehicle_types text[] not null default '{}',
  is_active boolean not null default true,
  is_published boolean not null default false,
  online_booking_enabled boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.services add column if not exists price_note text not null default 'Starting at';

create table if not exists public.service_addons (
  id text primary key,
  service_id text not null references public.services(id) on delete cascade,
  name text not null,
  description text not null default '',
  price_cents integer not null default 0 check (price_cents >= 0),
  duration_minutes integer not null default 0 check (duration_minutes >= 0),
  is_active boolean not null default true,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 3. CUSTOMERS & VEHICLES
-- ============================================================================
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  full_name text not null,
  phone text not null default '',
  preferred_vehicle text not null default '',
  internal_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customers add column if not exists preferred_vehicle text not null default '';

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  vehicle_type text not null,
  vehicle_make text not null,
  vehicle_model text not null,
  vehicle_year text not null,
  vehicle_color text not null default '',
  vehicle_condition text not null default 'Moderate',
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 4. APPOINTMENTS / BOOKINGS
-- ============================================================================
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_id text unique not null,
  booking_ref text not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'rejected', 'no_show')),
  service_id text not null,
  service_name text not null,
  selected_addons text[] not null default '{}',
  addon_total_cents integer not null default 0 check (addon_total_cents >= 0),
  base_price_cents integer check (base_price_cents is null or base_price_cents >= 0),
  total_price_cents integer check (total_price_cents is null or total_price_cents >= 0),
  paid_amount_cents integer not null default 0 check (paid_amount_cents >= 0),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'deposit_paid', 'paid', 'refunded')),
  duration_minutes integer not null check (duration_minutes > 0),
  buffer_minutes integer not null default 0 check (buffer_minutes >= 0),
  appointment_date date not null,
  start_time text not null,
  end_time text not null,
  timezone text not null default 'America/New_York',
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  vehicle_type text not null,
  vehicle_make text not null,
  vehicle_model text not null,
  vehicle_year text not null,
  vehicle_color text not null default '',
  vehicle_condition text not null,
  vehicle_notes text not null default '',
  special_instructions text not null default '',
  internal_notes text not null default '',
  reference_photo_url text not null default '',
  communication_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bookings add column if not exists vehicle_color text not null default '';
alter table public.bookings add column if not exists paid_amount_cents integer not null default 0;
alter table public.bookings add column if not exists payment_status text not null default 'unpaid';
alter table public.bookings add column if not exists internal_notes text not null default '';
alter table public.bookings add column if not exists updated_at timestamptz not null default now();

-- Ensure existing public.bookings tables also receive the current status & payment_status check constraints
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
  add constraint bookings_status_check
  check (status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'rejected', 'no_show'));

alter table public.bookings
  add constraint bookings_payment_status_check
  check (payment_status in ('unpaid', 'deposit_paid', 'paid', 'refunded'));

create unique index if not exists idx_bookings_booking_ref_unique on public.bookings (booking_ref);
create index if not exists idx_bookings_appointment_date on public.bookings (appointment_date desc);
create index if not exists idx_bookings_created_at on public.bookings (created_at desc);
create index if not exists idx_bookings_status on public.bookings (status);
create index if not exists idx_bookings_active_day on public.bookings (appointment_date, start_time, end_time)
  where status not in ('cancelled', 'rejected');

-- Helper to parse HH:MM time text into integer minutes since midnight (0..1440)
create or replace function public.parse_hhmm_to_minutes(t text)
returns integer
language sql
immutable
as $$
  select case
    when t ~ '^[0-9]{2}:[0-9]{2}$'
      then split_part(t, ':', 1)::integer * 60 + split_part(t, ':', 2)::integer
    else 0
  end;
$$;

-- Database-level anti-double-booking trigger (atomic per-day advisory lock + overlap check)
-- Raises SQLSTATE 23P01 (exclusion_violation) if an active appointment overlaps an existing one.
create or replace function public.prevent_overlapping_bookings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_start integer;
  new_end integer;
  conflict_exists boolean;
begin
  -- Released bookings never block or conflict with other slots
  if new.status in ('cancelled', 'rejected') then
    return new;
  end if;

  new_start := public.parse_hhmm_to_minutes(new.start_time);
  new_end := least(
    1440,
    greatest(
      public.parse_hhmm_to_minutes(new.end_time),
      new_start + greatest(15, coalesce(new.duration_minutes, 60))
    ) + greatest(0, coalesce(new.buffer_minutes, 0))
  );

  -- Serialize concurrent inserts/updates for the same calendar day
  perform pg_advisory_xact_lock(hashtext('dd_booking_day:' || new.appointment_date::text));

  select exists (
    select 1
    from public.bookings b
    where b.appointment_date = new.appointment_date
      and b.status not in ('cancelled', 'rejected')
      and b.booking_id <> new.booking_id
      and new_start < least(
        1440,
        greatest(
          public.parse_hhmm_to_minutes(b.end_time),
          public.parse_hhmm_to_minutes(b.start_time) + greatest(15, coalesce(b.duration_minutes, 60))
        ) + greatest(0, coalesce(b.buffer_minutes, 0))
      )
      and public.parse_hhmm_to_minutes(b.start_time) < new_end
  )
  into conflict_exists;

  if conflict_exists then
    raise exception 'Selected appointment time overlaps an existing booking.'
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_overlapping_bookings on public.bookings;
create trigger trg_prevent_overlapping_bookings
  before insert or update of appointment_date, start_time, end_time, duration_minutes, buffer_minutes, status
  on public.bookings
  for each row
  execute function public.prevent_overlapping_bookings();

-- PII-free public availability RPC (exposes ONLY booked time windows, NEVER customer/vehicle PII)
create or replace function public.get_public_booking_slots(p_from_date date default current_date)
returns table (
  appointment_date date,
  start_time text,
  end_time text,
  duration_minutes integer,
  buffer_minutes integer,
  status text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    b.appointment_date,
    b.start_time,
    b.end_time,
    b.duration_minutes,
    b.buffer_minutes,
    b.status
  from public.bookings b
  where b.appointment_date >= coalesce(p_from_date, current_date)
    and b.status not in ('cancelled', 'rejected')
  order by b.appointment_date asc, b.start_time asc;
$$;

revoke all on function public.get_public_booking_slots(date) from public;
grant execute on function public.get_public_booking_slots(date) to anon, authenticated;

-- ============================================================================
-- 5. BUSINESS HOURS, BLOCKED DATES, SETTINGS, GALLERY, REVIEWS, STAFF & LOGS
-- ============================================================================
create table if not exists public.business_hours (
  day_of_week smallint primary key check (day_of_week >= 0 and day_of_week <= 6),
  day_name text not null,
  is_open boolean not null default false,
  is_configured boolean not null default false,
  open_time text not null default '',
  close_time text not null default '',
  break_start text not null default '',
  break_end text not null default '',
  second_open_time text not null default '',
  second_close_time text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.blocked_dates (
  id text primary key,
  rule_type text not null check (rule_type in ('single_date', 'date_range', 'time_slot', 'holiday', 'special_hours')),
  start_date date not null,
  end_date date not null,
  start_time text not null default '',
  end_time text not null default '',
  reason text not null default '',
  is_holiday boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.business_settings (
  id text primary key default 'main',
  business_name text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  address_confirmed boolean not null default false,
  city_state text not null default 'Altoona, Pennsylvania',
  instagram_url text not null default '',
  instagram_handle text not null default '@dynamic_detailing24',
  facebook_url text not null default '',
  google_maps_url text not null default '',
  logo_url text not null default '',
  public_rating numeric(2,1) not null default 4.8,
  public_review_count integer not null default 33,
  timezone text not null default 'America/New_York',
  slot_interval_minutes integer not null default 30,
  default_buffer_minutes integer not null default 30,
  min_notice_hours integer not null default 24,
  max_horizon_days integer not null default 60,
  auto_confirm_bookings boolean not null default false,
  pending_hold_minutes integer not null default 60,
  cancellation_policy text not null default '',
  hero_headline text not null default '',
  hero_subheadline text not null default '',
  seo_title text not null default '',
  seo_description text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.business_settings add column if not exists address_confirmed boolean not null default false;
alter table public.business_settings add column if not exists city_state text not null default 'Altoona, Pennsylvania';
alter table public.business_settings add column if not exists instagram_url text not null default '';
alter table public.business_settings add column if not exists instagram_handle text not null default '@dynamic_detailing24';
alter table public.business_settings add column if not exists facebook_url text not null default '';
alter table public.business_settings add column if not exists google_maps_url text not null default '';
alter table public.business_settings add column if not exists logo_url text not null default '';
alter table public.business_settings add column if not exists public_rating numeric(2,1) not null default 4.8;
alter table public.business_settings add column if not exists public_review_count integer not null default 33;
alter table public.business_settings add column if not exists pending_hold_minutes integer not null default 60;
alter table public.business_settings add column if not exists cancellation_policy text not null default '';
alter table public.business_settings add column if not exists hero_headline text not null default '';
alter table public.business_settings add column if not exists hero_subheadline text not null default '';
alter table public.business_settings add column if not exists seo_title text not null default '';
alter table public.business_settings add column if not exists seo_description text not null default '';

create table if not exists public.gallery_images (
  id text primary key,
  title text not null,
  caption text not null default '',
  category text not null default 'Before & After',
  image_url text not null,
  before_image_url text not null default '',
  is_before_after boolean not null default false,
  is_featured boolean not null default true,
  is_published boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.testimonials (
  id text primary key,
  author_name text not null,
  vehicle_label text not null default '',
  rating smallint not null default 5 check (rating >= 1 and rating <= 5),
  quote text not null,
  source text not null default 'Google' check (source in ('Google', 'Facebook', 'Direct')),
  is_approved boolean not null default true,
  is_featured boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_members (
  id text primary key,
  name text not null,
  role text not null default 'Detailer',
  is_active boolean not null default true,
  working_days smallint[] not null default '{1,2,3,4,5}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  booking_id text not null default '',
  recipient_email text not null default '',
  template text not null,
  status text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.contact_inquiries (
  id uuid primary key default gen_random_uuid(),
  inquiry_id text unique,
  name text not null,
  email text not null,
  phone text not null default '',
  vehicle_info text not null default '',
  message text not null,
  status text not null default 'new'
    check (status in ('new', 'reviewed', 'replied', 'archived')),
  created_at timestamptz not null default now()
);

create index if not exists idx_contact_inquiries_created_at on public.contact_inquiries (created_at desc);

-- ============================================================================
-- 6. STRICT ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.admin_profiles enable row level security;
alter table public.admin_profiles no force row level security;
alter table public.services enable row level security;
alter table public.service_addons enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.bookings enable row level security;
alter table public.business_hours enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.business_settings enable row level security;
alter table public.gallery_images enable row level security;
alter table public.testimonials enable row level security;
alter table public.staff_members enable row level security;
alter table public.notification_logs enable row level security;
alter table public.contact_inquiries enable row level security;

-- Explicit least-privilege grants (prevents 42501 permission denied while RLS enforces row-level access)
grant usage on schema public to anon, authenticated;

revoke all on table public.admin_profiles from public, anon;
grant select, insert, update, delete on table public.admin_profiles to authenticated;

revoke all on table public.customers, public.vehicles, public.notification_logs from public, anon;
grant select, insert, update, delete on table public.customers, public.vehicles, public.notification_logs to authenticated;

revoke all on table public.bookings, public.contact_inquiries from public, anon;
grant insert on table public.bookings, public.contact_inquiries to anon;
grant select, insert, update, delete on table public.bookings, public.contact_inquiries to authenticated;

revoke all on table
  public.services,
  public.service_addons,
  public.business_hours,
  public.blocked_dates,
  public.business_settings,
  public.gallery_images,
  public.testimonials,
  public.staff_members
from public, anon;

grant select on table
  public.services,
  public.service_addons,
  public.business_hours,
  public.blocked_dates,
  public.business_settings,
  public.gallery_images,
  public.testimonials,
  public.staff_members
to anon;

grant select, insert, update, delete on table
  public.services,
  public.service_addons,
  public.business_hours,
  public.blocked_dates,
  public.business_settings,
  public.gallery_images,
  public.testimonials,
  public.staff_members
to authenticated;

-- admin_profiles: authenticated users can read ONLY their own row via auth.uid() = user_id;
-- only verified active admins can read all admin profiles or manage rows.
drop policy if exists "Users can read own admin profile" on public.admin_profiles;
create policy "Users can read own admin profile"
  on public.admin_profiles for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Active admins can read all admin profiles" on public.admin_profiles;
create policy "Active admins can read all admin profiles"
  on public.admin_profiles for select to authenticated
  using (public.is_active_admin());

drop policy if exists "Active admins manage admin profiles" on public.admin_profiles;
drop policy if exists "Active admins can manage admin profiles" on public.admin_profiles;
drop policy if exists "Active admins insert admin profiles" on public.admin_profiles;
create policy "Active admins insert admin profiles"
  on public.admin_profiles for insert to authenticated
  with check (public.is_active_admin());

drop policy if exists "Active admins update admin profiles" on public.admin_profiles;
create policy "Active admins update admin profiles"
  on public.admin_profiles for update to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Active admins delete admin profiles" on public.admin_profiles;
create policy "Active admins delete admin profiles"
  on public.admin_profiles for delete to authenticated
  using (public.is_active_admin());

-- bookings: public insert-only; active admins full access
drop policy if exists "Allow public booking inserts only" on public.bookings;
create policy "Allow public booking inserts only"
  on public.bookings for insert to anon, authenticated
  with check (
    status in ('pending', 'confirmed')
    and length(trim(customer_name)) >= 2
    and length(trim(customer_email)) >= 5
    and communication_consent = true
  );

drop policy if exists "Active admins manage bookings" on public.bookings;
create policy "Active admins manage bookings"
  on public.bookings for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- contact_inquiries: public insert-only; active admins full access
drop policy if exists "Allow public contact inquiry inserts only" on public.contact_inquiries;
create policy "Allow public contact inquiry inserts only"
  on public.contact_inquiries for insert to anon, authenticated
  with check (
    status = 'new'
    and length(trim(name)) >= 2
    and length(trim(email)) >= 5
    and length(trim(message)) >= 5
  );

drop policy if exists "Active admins manage contact inquiries" on public.contact_inquiries;
create policy "Active admins manage contact inquiries"
  on public.contact_inquiries for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- Private CRM & logs: active admins only
drop policy if exists "Active admins manage customers" on public.customers;
create policy "Active admins manage customers"
  on public.customers for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Active admins manage vehicles" on public.vehicles;
create policy "Active admins manage vehicles"
  on public.vehicles for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Active admins manage notification logs" on public.notification_logs;
create policy "Active admins manage notification logs"
  on public.notification_logs for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- Public catalog / schedule / website tables: public read of published rows; active admins full write
drop policy if exists "Public read published services" on public.services;
create policy "Public read published services"
  on public.services for select to anon, authenticated
  using ((is_active = true and is_published = true) or public.is_active_admin());

drop policy if exists "Active admins manage services" on public.services;
create policy "Active admins manage services"
  on public.services for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read published addons" on public.service_addons;
create policy "Public read published addons"
  on public.service_addons for select to anon, authenticated
  using ((is_active = true and is_published = true) or public.is_active_admin());

drop policy if exists "Active admins manage addons" on public.service_addons;
create policy "Active admins manage addons"
  on public.service_addons for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read business hours" on public.business_hours;
create policy "Public read business hours"
  on public.business_hours for select to anon, authenticated
  using (true);

drop policy if exists "Active admins manage business hours" on public.business_hours;
create policy "Active admins manage business hours"
  on public.business_hours for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read blocked dates" on public.blocked_dates;
create policy "Public read blocked dates"
  on public.blocked_dates for select to anon, authenticated
  using (true);

drop policy if exists "Active admins manage blocked dates" on public.blocked_dates;
create policy "Active admins manage blocked dates"
  on public.blocked_dates for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read business settings" on public.business_settings;
create policy "Public read business settings"
  on public.business_settings for select to anon, authenticated
  using (true);

drop policy if exists "Active admins manage business settings" on public.business_settings;
create policy "Active admins manage business settings"
  on public.business_settings for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read published gallery" on public.gallery_images;
create policy "Public read published gallery"
  on public.gallery_images for select to anon, authenticated
  using (is_published = true or public.is_active_admin());

drop policy if exists "Active admins manage gallery" on public.gallery_images;
create policy "Active admins manage gallery"
  on public.gallery_images for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read approved testimonials" on public.testimonials;
create policy "Public read approved testimonials"
  on public.testimonials for select to anon, authenticated
  using (is_approved = true or public.is_active_admin());

drop policy if exists "Active admins manage testimonials" on public.testimonials;
create policy "Active admins manage testimonials"
  on public.testimonials for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read active staff" on public.staff_members;
create policy "Public read active staff"
  on public.staff_members for select to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "Active admins manage staff" on public.staff_members;
create policy "Active admins manage staff"
  on public.staff_members for all to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- ============================================================================
-- 7. BOOTSTRAP YOUR FIRST ADMINISTRATOR ACCOUNT
-- Step 1: In Supabase Dashboard -> Authentication -> Users, click "Add user"
--         -> "Create new user", enter your admin email + strong password, and
--         check "Auto Confirm User".
-- Step 2: Copy the new user's UUID and run the INSERT below (replacing the
--         placeholders with your real UUID and email):
--
-- insert into public.admin_profiles (user_id, email, display_name, role, is_active)
-- values (
--   'PASTE-USER-UUID-HERE',
--   'your-admin-email@example.com',
--   'Owner',
--   'owner',
--   true
-- )
-- on conflict (user_id) do update
--   set email = excluded.email,
--       display_name = excluded.display_name,
--       role = excluded.role,
--       is_active = true,
--       updated_at = now();
-- ============================================================================
