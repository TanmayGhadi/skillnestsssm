-- ============================================================================
-- SKILLNEST (Student Skill & Service Management)
-- Migration 004: Admin Dashboard Moderation, Boosts, Audit Logs & Security
-- ============================================================================
-- Idempotent migration: safe to run multiple times in Supabase SQL Editor.
-- Preserves all existing auth users, profiles, freelancer data, and history.
-- ============================================================================

-- 1. Soft-deletion / deactivation tracking on profiles (preserves FK history)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- 2. Boosted & Featured Freelancer fields on consultant_profiles
ALTER TABLE public.consultant_profiles
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_boosted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS boost_starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS boost_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS boost_note TEXT NOT NULL DEFAULT '';

-- 3. Service / Skill moderation & featured flags
ALTER TABLE public.skills
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.consultant_skills
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (moderation_status IN ('approved', 'pending', 'flagged', 'removed'));

-- 4. Project & Review moderation fields
ALTER TABLE public.consultation_requests
  ADD COLUMN IF NOT EXISTS is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT NOT NULL DEFAULT '';

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS is_reported BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS report_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;

-- 5. Dedicated Freelancer Boost History table
CREATE TABLE IF NOT EXISTS public.freelancer_boosts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consultant_id UUID NOT NULL REFERENCES public.consultant_profiles(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  boost_type TEXT NOT NULL DEFAULT 'boost' CHECK (boost_type IN ('boost', 'featured')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_freelancer_boosts_consultant ON public.freelancer_boosts(consultant_id);
CREATE INDEX IF NOT EXISTS idx_freelancer_boosts_active ON public.freelancer_boosts(is_active, expires_at);

-- 6. Admin Audit Log table (strictly admin-only)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT 'system',
  target_id TEXT NOT NULL DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target ON public.admin_audit_logs(target_type, target_id);

-- 7. Security trigger hardening: protect privileged fields on profiles & consultant_profiles
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR COALESCE(current_setting('role', TRUE), '') IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_admin() THEN
    NEW.is_admin := OLD.is_admin;
    NEW.is_verified := OLD.is_verified;
    NEW.is_suspended := OLD.is_suspended;
    NEW.honor_points := OLD.honor_points;
    NEW.deleted_at := OLD.deleted_at;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_consultant_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR COALESCE(current_setting('role', TRUE), '') IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_admin() THEN
    NEW.approval_status := OLD.approval_status;
    NEW.is_featured := OLD.is_featured;
    NEW.is_boosted := OLD.is_boosted;
    NEW.boost_starts_at := OLD.boost_starts_at;
    NEW.boost_expires_at := OLD.boost_expires_at;
    NEW.boost_note := OLD.boost_note;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_consultant_protect_fields ON public.consultant_profiles;
CREATE TRIGGER trg_consultant_protect_fields
  BEFORE UPDATE ON public.consultant_profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_consultant_privileged_fields();

-- 8. Helper to compute whether a boost is currently live (used cleanly in queries)
CREATE OR REPLACE FUNCTION public.is_freelancer_boost_live(
  p_is_boosted BOOLEAN,
  p_starts_at TIMESTAMPTZ,
  p_expires_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT COALESCE(p_is_boosted, FALSE)
    AND (p_starts_at IS NULL OR p_starts_at <= NOW())
    AND (p_expires_at IS NULL OR p_expires_at > NOW());
$$;

-- 9. Sync public_profiles to respect soft-deleted accounts cleanly
CREATE OR REPLACE FUNCTION public.sync_public_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.public_profiles (
    id, full_name, college, department, semester, bio, avatar_url, honor_points,
    is_verified, is_active_account, created_at, updated_at
  )
  VALUES (
    NEW.id, NEW.full_name, NEW.college, NEW.department, NEW.semester, NEW.bio, NEW.avatar_url, NEW.honor_points,
    NEW.is_verified, (NOT NEW.is_suspended AND NEW.deleted_at IS NULL), NEW.created_at, NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name         = EXCLUDED.full_name,
    college           = EXCLUDED.college,
    department        = EXCLUDED.department,
    semester          = EXCLUDED.semester,
    bio               = EXCLUDED.bio,
    avatar_url        = EXCLUDED.avatar_url,
    honor_points      = EXCLUDED.honor_points,
    is_verified       = EXCLUDED.is_verified,
    is_active_account = EXCLUDED.is_active_account,
    updated_at        = NOW();
  RETURN NEW;
END;
$$;

-- 10. Enable RLS on new tables & tighten Admin policies
ALTER TABLE public.freelancer_boosts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Freelancer boosts: public/auth can read active non-expired boosts; admins manage all
DROP POLICY IF EXISTS "Public read active boosts" ON public.freelancer_boosts;
CREATE POLICY "Public read active boosts"
  ON public.freelancer_boosts FOR SELECT
  USING (
    public.is_admin()
    OR (is_active = TRUE AND (expires_at IS NULL OR expires_at > NOW()))
  );

DROP POLICY IF EXISTS "Admins manage boosts" ON public.freelancer_boosts;
CREATE POLICY "Admins manage boosts"
  ON public.freelancer_boosts FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Admin audit logs: strictly admins only
DROP POLICY IF EXISTS "Admins read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins read audit logs"
  ON public.admin_audit_logs FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins insert audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins insert audit logs"
  ON public.admin_audit_logs FOR INSERT
  WITH CHECK (public.is_admin());

-- Allow admins to manage freelancer skills/services listings and reviews
DROP POLICY IF EXISTS "Admins manage all consultant skills" ON public.consultant_skills;
CREATE POLICY "Admins manage all consultant skills"
  ON public.consultant_skills FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins manage all reviews" ON public.reviews;
CREATE POLICY "Admins manage all reviews"
  ON public.reviews FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins delete profiles" ON public.profiles;
CREATE POLICY "Admins delete profiles"
  ON public.profiles FOR DELETE
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins read all notifications" ON public.notifications;
CREATE POLICY "Admins read all notifications"
  ON public.notifications FOR SELECT
  USING (public.is_admin() OR auth.uid() = user_id);

-- 11. Promote primary administrator profile if already created in Supabase Auth
-- (Safe idempotent SQL Editor helper; contains zero passwords)
INSERT INTO public.profiles (
  id, full_name, email, college, department, semester, role_preference, is_admin, is_verified, is_suspended
)
SELECT
  u.id,
  COALESCE(NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''), 'SKILLNEST Administrator'),
  lower(u.email),
  COALESCE(u.raw_user_meta_data->>'college', 'Government Polytechnic, Mumbai (Autonomous)'),
  COALESCE(u.raw_user_meta_data->>'department', 'Administration'),
  COALESCE(u.raw_user_meta_data->>'semester', ''),
  'client',
  TRUE,
  TRUE,
  FALSE
FROM auth.users u
WHERE lower(u.email) = 'skillnestsssm@gmail.com'
ON CONFLICT (id) DO UPDATE SET
  is_admin = TRUE,
  is_verified = TRUE,
  is_suspended = FALSE,
  deleted_at = NULL;

