-- ============================================================================
-- Migration: Fix public.admin_profiles Grants, RLS Policies & is_active_admin()
-- Safe & Idempotent: Can be executed multiple times in Supabase SQL Editor.
-- Preserves all existing auth.users and public.admin_profiles rows (including Owner).
-- Does NOT disable RLS and does NOT grant unrestricted access.
-- ============================================================================

begin;

-- 1. Ensure RLS is enabled on public.admin_profiles (and not forced onto SECURITY DEFINER owner)
alter table public.admin_profiles enable row level security;
alter table public.admin_profiles no force row level security;

-- 2. Repair non-recursive SECURITY DEFINER helper function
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

-- 3. Least-privilege table & schema permissions (fixes 42501 permission denied)
grant usage on schema public to anon, authenticated;

revoke all on table public.admin_profiles from public, anon;
grant select, insert, update, delete on table public.admin_profiles to authenticated;

-- 4. Drop any legacy/overlapping policies on public.admin_profiles
drop policy if exists "Users can read own admin profile" on public.admin_profiles;
drop policy if exists "Active admins can read all admin profiles" on public.admin_profiles;
drop policy if exists "Active admins manage admin profiles" on public.admin_profiles;
drop policy if exists "Active admins can manage admin profiles" on public.admin_profiles;
drop policy if exists "Active admins insert admin profiles" on public.admin_profiles;
drop policy if exists "Active admins update admin profiles" on public.admin_profiles;
drop policy if exists "Active admins delete admin profiles" on public.admin_profiles;

-- 5. Recreate strict, non-recursive RLS policies
-- Authenticated users may read ONLY their own row via auth.uid() = user_id
create policy "Users can read own admin profile"
  on public.admin_profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Active admins (verified via non-recursive SECURITY DEFINER function) may view the admin roster
create policy "Active admins can read all admin profiles"
  on public.admin_profiles
  for select
  to authenticated
  using (public.is_active_admin());

-- Only verified active admins can insert, update, or delete admin profiles
create policy "Active admins insert admin profiles"
  on public.admin_profiles
  for insert
  to authenticated
  with check (public.is_active_admin());

create policy "Active admins update admin profiles"
  on public.admin_profiles
  for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Active admins delete admin profiles"
  on public.admin_profiles
  for delete
  to authenticated
  using (public.is_active_admin());

commit;
