-- ============================================================================
-- SKILLNEST — GPM STUDENT SKILL & SERVICE MARKETPLACE
-- PostgreSQL / Supabase Database Schema
-- Run this file FIRST in the Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES TABLE (1-to-1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT NOT NULL UNIQUE,
  college TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  semester TEXT NOT NULL DEFAULT '',
  roll_number TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  role_preference TEXT NOT NULL DEFAULT 'client'
    CHECK (role_preference IN ('client', 'freelancer', 'both', 'seeker', 'consultant')),
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  honor_points INTEGER NOT NULL DEFAULT 0 CHECK (honor_points >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_department ON public.profiles(department);
CREATE INDEX IF NOT EXISTS idx_profiles_semester ON public.profiles(semester);
CREATE INDEX IF NOT EXISTS idx_profiles_role_preference ON public.profiles(role_preference);

-- Public-safe peer directory projection (excludes private email, roll_number, is_admin, is_suspended)
CREATE TABLE IF NOT EXISTS public.public_profiles (
  id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  college TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  semester TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  honor_points INTEGER NOT NULL DEFAULT 0,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_active_account BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_public_profiles_dept ON public.public_profiles(department);
CREATE INDEX IF NOT EXISTS idx_public_profiles_sem ON public.public_profiles(semester);
CREATE INDEX IF NOT EXISTS idx_public_profiles_active ON public.public_profiles(is_active_account);

-- ----------------------------------------------------------------------------
-- 2. SKILLS & CATEGORIES TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  skill_name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  course_code TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT 'All Departments',
  description TEXT NOT NULL DEFAULT '',
  min_requirement TEXT NOT NULL DEFAULT '',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_skills_category ON public.skills(category);
CREATE INDEX IF NOT EXISTS idx_skills_department ON public.skills(department);
CREATE INDEX IF NOT EXISTS idx_skills_active ON public.skills(is_active);

-- ----------------------------------------------------------------------------
-- 3. CONSULTANT PROFILES TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultant_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  headline TEXT NOT NULL DEFAULT '',
  introduction TEXT NOT NULL DEFAULT '',
  expertise TEXT NOT NULL DEFAULT '',
  availability JSONB NOT NULL DEFAULT '{
    "days": ["Monday", "Wednesday", "Friday"],
    "window": "4:00 PM - 7:00 PM",
    "slots": ["4:00 PM - 4:45 PM", "5:00 PM - 5:45 PM", "6:00 PM - 6:45 PM"],
    "modes": ["online", "in-person"],
    "exam_guard": false
  }'::jsonb,
  availability_text TEXT NOT NULL DEFAULT 'Mon, Wed, Fri • 4:00 PM - 7:00 PM',
  cgpa NUMERIC(4,2) CHECK (cgpa IS NULL OR (cgpa >= 0 AND cgpa <= 10)),
  grade_badge TEXT NOT NULL DEFAULT '',
  projects_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
  approval_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected', 'revision')),
  admin_notes TEXT NOT NULL DEFAULT '',
  max_weekly_hours INTEGER NOT NULL DEFAULT 6 CHECK (max_weekly_hours BETWEEN 1 AND 30),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_boosted BOOLEAN NOT NULL DEFAULT FALSE,
  boost_starts_at TIMESTAMPTZ,
  boost_expires_at TIMESTAMPTZ,
  boost_note TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consultant_profiles_user_id ON public.consultant_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_consultant_profiles_active ON public.consultant_profiles(is_active);
CREATE INDEX IF NOT EXISTS idx_consultant_profiles_approval ON public.consultant_profiles(approval_status);

-- ----------------------------------------------------------------------------
-- 4. CONSULTANT SKILLS (Many-to-Many Join)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultant_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consultant_id UUID NOT NULL REFERENCES public.consultant_profiles(id) ON DELETE CASCADE,
  skill_id UUID NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
  proficiency_level TEXT NOT NULL DEFAULT 'Advanced'
    CHECK (proficiency_level IN ('Intermediate', 'Advanced', 'Expert')),
  endorsement_count INTEGER NOT NULL DEFAULT 0 CHECK (endorsement_count >= 0),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  moderation_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (moderation_status IN ('approved', 'pending', 'flagged', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (consultant_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_consultant_skills_consultant ON public.consultant_skills(consultant_id);
CREATE INDEX IF NOT EXISTS idx_consultant_skills_skill ON public.consultant_skills(skill_id);

-- ----------------------------------------------------------------------------
-- 5. CONSULTATION REQUESTS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  consultant_id UUID NOT NULL REFERENCES public.consultant_profiles(id) ON DELETE CASCADE,
  skill_id UUID REFERENCES public.skills(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
  topic TEXT NOT NULL,
  description TEXT NOT NULL CHECK (char_length(trim(description)) >= 10),
  mode TEXT NOT NULL DEFAULT 'online' CHECK (mode IN ('online', 'in-person')),
  preferred_date DATE NOT NULL,
  preferred_time TEXT NOT NULL,
  alternate_slot TEXT NOT NULL DEFAULT '',
  attachment_url TEXT NOT NULL DEFAULT '',
  attachment_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'completed', 'cancelled')),
  status_note TEXT NOT NULL DEFAULT '',
  meeting_link TEXT NOT NULL DEFAULT '',
  is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason TEXT NOT NULL DEFAULT '',
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_requests_student_id ON public.consultation_requests(student_id);
CREATE INDEX IF NOT EXISTS idx_requests_consultant_id ON public.consultation_requests(consultant_id);
CREATE INDEX IF NOT EXISTS idx_requests_status ON public.consultation_requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_created_at ON public.consultation_requests(created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. CONSULTATIONS TABLE (Accepted / Completed Sessions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL UNIQUE REFERENCES public.consultation_requests(id) ON DELETE CASCADE,
  completion_status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (completion_status IN ('scheduled', 'completed', 'no_show', 'cancelled')),
  session_notes TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes > 0),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consultations_request_id ON public.consultations(request_id);
CREATE INDEX IF NOT EXISTS idx_consultations_status ON public.consultations(completion_status);

-- ----------------------------------------------------------------------------
-- 7. REVIEWS TABLE (Student Feedback on Completed Consultations)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consultation_id UUID NOT NULL UNIQUE REFERENCES public.consultations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  consultant_id UUID NOT NULL REFERENCES public.consultant_profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  conceptual_depth INTEGER NOT NULL DEFAULT 5 CHECK (conceptual_depth BETWEEN 1 AND 5),
  approachability INTEGER NOT NULL DEFAULT 5 CHECK (approachability BETWEEN 1 AND 5),
  punctuality INTEGER NOT NULL DEFAULT 5 CHECK (punctuality BETWEEN 1 AND 5),
  tags TEXT[] NOT NULL DEFAULT '{}',
  feedback TEXT NOT NULL CHECK (char_length(trim(feedback)) >= 5),
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  is_reported BOOLEAN NOT NULL DEFAULT FALSE,
  report_reason TEXT NOT NULL DEFAULT '',
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_consultant_id ON public.reviews(consultant_id);
CREATE INDEX IF NOT EXISTS idx_reviews_student_id ON public.reviews(student_id);

-- ----------------------------------------------------------------------------
-- 8. NOTIFICATIONS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info'
    CHECK (type IN ('info', 'request', 'accepted', 'rejected', 'completed', 'review', 'admin')),
  link_url TEXT NOT NULL DEFAULT '',
  related_request_id UUID REFERENCES public.consultation_requests(id) ON DELETE SET NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(user_id, is_read);

-- ----------------------------------------------------------------------------
-- 9. PLATFORM SETTINGS TABLE (Admin Governance Controls)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (key, value)
VALUES
  ('emergency_pause', '{"enabled": false, "reason": ""}'::jsonb),
  ('require_faculty_cosign', '{"enabled": false}'::jsonb),
  ('archive_snippets', '{"enabled": true}'::jsonb),
  ('featured_limit', '{"limit": 6}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 9B. FREELANCER BOOSTS & ADMIN AUDIT LOGS
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 10. HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

-- Check whether the current authenticated user is an administrator
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_admin = TRUE
  );
$$;

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_consultant_profiles_updated_at ON public.consultant_profiles;
CREATE TRIGGER trg_consultant_profiles_updated_at
  BEFORE UPDATE ON public.consultant_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_requests_updated_at ON public.consultation_requests;
CREATE TRIGGER trg_requests_updated_at
  BEFORE UPDATE ON public.consultation_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision profile & optional freelancer profile on auth.users signup
-- Never grants is_admin from client metadata.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_full_name TEXT;
  v_college TEXT;
  v_department TEXT;
  v_semester TEXT;
  v_headline TEXT;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role_preference', 'client');
  IF v_role = 'seeker' THEN v_role := 'client'; END IF;
  IF v_role = 'consultant' THEN v_role := 'freelancer'; END IF;
  IF v_role NOT IN ('client', 'freelancer', 'both', 'seeker', 'consultant') THEN
    v_role := 'client';
  END IF;

  v_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1));
  v_college := COALESCE(NEW.raw_user_meta_data->>'college', '');
  v_department := COALESCE(NEW.raw_user_meta_data->>'department', '');
  v_semester := COALESCE(NEW.raw_user_meta_data->>'semester', '');
  v_headline := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'headline'), ''),
    CASE WHEN v_department <> '' THEN v_department || ' Student Freelancer' ELSE 'Student Freelancer' END
  );

  INSERT INTO public.profiles (
    id, full_name, email, college, department, semester, role_preference, is_admin
  ) VALUES (
    NEW.id, v_full_name, NEW.email, v_college, v_department, v_semester, v_role, FALSE
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_role IN ('freelancer', 'consultant', 'both') THEN
    INSERT INTO public.consultant_profiles (
      user_id, headline, introduction, expertise, is_active, approval_status
    ) VALUES (
      NEW.id,
      v_headline,
      'Available for freelance projects, technical services, and client collaboration on SKILLNEST.',
      v_department,
      TRUE,
      'pending'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Protect privileged profile columns from self-escalation by non-admins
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

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileged_fields();

-- Sync non-sensitive fields from profiles to public_profiles
CREATE OR REPLACE FUNCTION public.sync_public_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.public_profiles (
    id, full_name, college, department, semester, bio, avatar_url, honor_points, is_verified, is_active_account, created_at, updated_at
  ) VALUES (
    NEW.id, NEW.full_name, NEW.college, NEW.department, NEW.semester, NEW.bio, NEW.avatar_url, NEW.honor_points, NEW.is_verified, NOT NEW.is_suspended, NEW.created_at, NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    college = EXCLUDED.college,
    department = EXCLUDED.department,
    semester = EXCLUDED.semester,
    bio = EXCLUDED.bio,
    avatar_url = EXCLUDED.avatar_url,
    honor_points = EXCLUDED.honor_points,
    is_verified = EXCLUDED.is_verified,
    is_active_account = EXCLUDED.is_active_account,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_public_profile ON public.profiles;
CREATE TRIGGER trg_sync_public_profile
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_public_profile();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_consultant_public_profile') THEN
    ALTER TABLE public.consultant_profiles
      ADD CONSTRAINT fk_consultant_public_profile
      FOREIGN KEY (user_id) REFERENCES public.public_profiles(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_requests_student_public_profile') THEN
    ALTER TABLE public.consultation_requests
      ADD CONSTRAINT fk_requests_student_public_profile
      FOREIGN KEY (student_id) REFERENCES public.public_profiles(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_reviews_student_public_profile') THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT fk_reviews_student_public_profile
      FOREIGN KEY (student_id) REFERENCES public.public_profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

-- Prevent students from requesting consultations with themselves
CREATE OR REPLACE FUNCTION public.prevent_self_consultation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consultant_user_id UUID;
BEGIN
  SELECT user_id INTO v_consultant_user_id
  FROM public.consultant_profiles
  WHERE id = NEW.consultant_id;

  IF v_consultant_user_id IS NULL THEN
    RAISE EXCEPTION 'Selected freelancer profile does not exist.';
  END IF;

  IF v_consultant_user_id = NEW.student_id THEN
    RAISE EXCEPTION 'You cannot submit a service request to yourself.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_self_consultation ON public.consultation_requests;
CREATE TRIGGER trg_prevent_self_consultation
  BEFORE INSERT ON public.consultation_requests
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_consultation();

-- Enforce valid consultation_requests status transitions & sync consultations table
CREATE OR REPLACE FUNCTION public.handle_request_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consultant_user_id UUID;
  v_student_name TEXT;
  v_consultant_name TEXT;
BEGIN
  SELECT cp.user_id, p.full_name INTO v_consultant_user_id, v_consultant_name
  FROM public.consultant_profiles cp
  JOIN public.profiles p ON p.id = cp.user_id
  WHERE cp.id = NEW.consultant_id;

  SELECT full_name INTO v_student_name
  FROM public.profiles
  WHERE id = NEW.student_id;

  IF NOT public.is_admin() THEN
    IF NEW.student_id <> OLD.student_id OR NEW.consultant_id <> OLD.consultant_id THEN
      RAISE EXCEPTION 'Cannot reassign project request participants.';
    END IF;
    IF NEW.is_flagged <> OLD.is_flagged OR NEW.flag_reason <> OLD.flag_reason THEN
      RAISE EXCEPTION 'Only administrators can modify moderation flags.';
    END IF;
    IF auth.uid() = OLD.student_id AND auth.uid() <> v_consultant_user_id THEN
      IF NEW.status_note <> OLD.status_note OR NEW.meeting_link <> OLD.meeting_link OR NEW.alternate_slot <> OLD.alternate_slot THEN
        RAISE EXCEPTION 'Clients cannot modify freelancer response fields.';
      END IF;
    END IF;
  END IF;

  IF NEW.status <> OLD.status AND NOT public.is_admin() THEN
    IF OLD.status = 'pending' AND NEW.status NOT IN ('accepted', 'rejected', 'cancelled') THEN
      RAISE EXCEPTION 'Invalid status transition from pending to %', NEW.status;
    ELSIF OLD.status = 'accepted' AND NEW.status NOT IN ('completed', 'cancelled') THEN
      RAISE EXCEPTION 'Invalid status transition from accepted to %', NEW.status;
    ELSIF OLD.status IN ('rejected', 'completed', 'cancelled') THEN
      RAISE EXCEPTION 'Cannot change status once request is %', OLD.status;
    END IF;

    IF NEW.status = 'cancelled' AND auth.uid() <> NEW.student_id AND auth.uid() <> v_consultant_user_id THEN
      RAISE EXCEPTION 'Not authorized to cancel this project request.';
    END IF;
    IF NEW.status IN ('accepted', 'rejected', 'completed') AND auth.uid() <> v_consultant_user_id THEN
      RAISE EXCEPTION 'Only the assigned freelancer can mark this project as %.', NEW.status;
    END IF;
  END IF;

  IF NEW.status <> OLD.status THEN
    IF NEW.status = 'accepted' THEN
      INSERT INTO public.consultations (request_id, completion_status)
      VALUES (NEW.id, 'scheduled')
      ON CONFLICT (request_id) DO UPDATE SET completion_status = 'scheduled';

      INSERT INTO public.notifications (user_id, title, message, type, link_url, related_request_id)
      VALUES (
        NEW.student_id,
        'Project Request Accepted',
        COALESCE(v_consultant_name, 'Your freelancer') || ' accepted your project request for "' || NEW.title || '".',
        'accepted',
        'my-requests.html?id=' || NEW.id::text,
        NEW.id
      );

    ELSIF NEW.status = 'rejected' THEN
      INSERT INTO public.notifications (user_id, title, message, type, link_url, related_request_id)
      VALUES (
        NEW.student_id,
        'Project Request Declined',
        COALESCE(v_consultant_name, 'Freelancer') || ' declined "' || NEW.title || '".' ||
        CASE WHEN NEW.status_note <> '' THEN ' Note: ' || NEW.status_note ELSE '' END,
        'rejected',
        'my-requests.html?id=' || NEW.id::text,
        NEW.id
      );

    ELSIF NEW.status = 'completed' THEN
      INSERT INTO public.consultations (request_id, completion_status, completed_at)
      VALUES (NEW.id, 'completed', NOW())
      ON CONFLICT (request_id) DO UPDATE
        SET completion_status = 'completed', completed_at = COALESCE(public.consultations.completed_at, NOW());

      UPDATE public.profiles SET honor_points = honor_points + 20 WHERE id = v_consultant_user_id;
      UPDATE public.profiles SET honor_points = honor_points + 10 WHERE id = NEW.student_id;

      INSERT INTO public.notifications (user_id, title, message, type, link_url, related_request_id)
      VALUES (
        NEW.student_id,
        'Project Completed — Leave Review',
        'Your project "' || NEW.title || '" with ' || COALESCE(v_consultant_name, 'your freelancer') || ' is marked completed. You can now submit a review!',
        'completed',
        'consultation-history.html?review=' || NEW.id::text,
        NEW.id
      );

    ELSIF NEW.status = 'cancelled' THEN
      UPDATE public.consultations SET completion_status = 'cancelled' WHERE request_id = NEW.id;
      IF auth.uid() = NEW.student_id THEN
        INSERT INTO public.notifications (user_id, title, message, type, link_url, related_request_id)
        VALUES (
          v_consultant_user_id,
          'Project Request Cancelled',
          COALESCE(v_student_name, 'A client') || ' cancelled the project request "' || NEW.title || '".',
          'info',
          'consultant-dashboard.html',
          NEW.id
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_request_status ON public.consultation_requests;
CREATE TRIGGER trg_handle_request_status
  BEFORE UPDATE ON public.consultation_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_request_status_change();

-- Notify consultant when a new consultation request is created
CREATE OR REPLACE FUNCTION public.notify_new_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consultant_user_id UUID;
  v_student_name TEXT;
BEGIN
  SELECT user_id INTO v_consultant_user_id
  FROM public.consultant_profiles
  WHERE id = NEW.consultant_id;

  SELECT full_name INTO v_student_name
  FROM public.profiles
  WHERE id = NEW.student_id;

  IF v_consultant_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, link_url, related_request_id)
    VALUES (
      v_consultant_user_id,
      'New Project Request',
      COALESCE(v_student_name, 'A client') || ' requested your service on "' || NEW.title || '" for ' || NEW.preferred_date::text || ' (' || NEW.preferred_time || ').',
      'request',
      'consultant-dashboard.html?request=' || NEW.id::text,
      NEW.id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_new_request ON public.consultation_requests;
CREATE TRIGGER trg_notify_new_request
  AFTER INSERT ON public.consultation_requests
  FOR EACH ROW EXECUTE FUNCTION public.notify_new_request();

-- Notify consultant when a student submits a review
CREATE OR REPLACE FUNCTION public.notify_new_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consultant_user_id UUID;
  v_student_name TEXT;
BEGIN
  SELECT user_id INTO v_consultant_user_id
  FROM public.consultant_profiles
  WHERE id = NEW.consultant_id;

  SELECT full_name INTO v_student_name
  FROM public.profiles
  WHERE id = NEW.student_id;

  -- Reward student +15 honor points for verified peer review
  UPDATE public.profiles SET honor_points = honor_points + 15 WHERE id = NEW.student_id;

  IF v_consultant_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, link_url)
    VALUES (
      v_consultant_user_id,
      'New Freelancer Review Received (' || NEW.rating || '/5 ★)',
      COALESCE(v_student_name, 'A client') || ' left a ' || NEW.rating || '-star review for your service.',
      'review',
      'consultant-dashboard.html#feedback'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_new_review ON public.reviews;
CREATE TRIGGER trg_notify_new_review
  AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.notify_new_review();

