-- ============================================================================
-- SKILLNEST — MIGRATION 002: PASSWORDLESS OTP & STRICT RLS HARDENING
-- Safe, idempotent migration to add public_profiles (preventing private
-- email/roll_number exposure), tighten profiles/requests/storage RLS,
-- and support seamless OTP registration profile completion.
-- ============================================================================

-- 1. Create public_profiles table for non-sensitive peer discovery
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

-- Backfill any existing profiles into public_profiles
INSERT INTO public.public_profiles (
  id, full_name, college, department, semester, bio, avatar_url, honor_points, is_verified, is_active_account, created_at, updated_at
)
SELECT
  id, full_name, college, department, semester, bio, avatar_url, honor_points, is_verified, NOT is_suspended, created_at, updated_at
FROM public.profiles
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
  updated_at = EXCLUDED.updated_at;

-- Auto-sync trigger from profiles -> public_profiles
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

-- Add FK on consultant_profiles, consultation_requests, reviews to public_profiles for clean PostgREST joins
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_consultant_public_profile'
  ) THEN
    ALTER TABLE public.consultant_profiles
      ADD CONSTRAINT fk_consultant_public_profile
      FOREIGN KEY (user_id) REFERENCES public.public_profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_requests_student_public_profile'
  ) THEN
    ALTER TABLE public.consultation_requests
      ADD CONSTRAINT fk_requests_student_public_profile
      FOREIGN KEY (student_id) REFERENCES public.public_profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_reviews_student_public_profile'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT fk_reviews_student_public_profile
      FOREIGN KEY (student_id) REFERENCES public.public_profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 2. Harden handle_request_status_change() against field tampering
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
    -- Prevent tampering with ownership or admin-only integrity flags
    IF NEW.student_id <> OLD.student_id OR NEW.consultant_id <> OLD.consultant_id THEN
      RAISE EXCEPTION 'Cannot reassign consultation request participants.';
    END IF;
    IF NEW.is_flagged <> OLD.is_flagged OR NEW.flag_reason <> OLD.flag_reason THEN
      RAISE EXCEPTION 'Only administrators can modify integrity flags.';
    END IF;
    -- Students cannot alter consultant-only response fields
    IF auth.uid() = OLD.student_id AND auth.uid() <> v_consultant_user_id THEN
      IF NEW.status_note <> OLD.status_note OR NEW.meeting_link <> OLD.meeting_link OR NEW.alternate_slot <> OLD.alternate_slot THEN
        RAISE EXCEPTION 'Students cannot modify consultant response fields.';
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
      RAISE EXCEPTION 'Not authorized to cancel this request.';
    END IF;
    IF NEW.status IN ('accepted', 'rejected', 'completed') AND auth.uid() <> v_consultant_user_id THEN
      RAISE EXCEPTION 'Only the assigned consultant can mark this request as %.', NEW.status;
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
        'Consultation Request Accepted',
        COALESCE(v_consultant_name, 'Your consultant') || ' accepted your consultation for "' || NEW.title || '".',
        'accepted',
        'my-requests.html?id=' || NEW.id::text,
        NEW.id
      );

    ELSIF NEW.status = 'rejected' THEN
      INSERT INTO public.notifications (user_id, title, message, type, link_url, related_request_id)
      VALUES (
        NEW.student_id,
        'Consultation Request Declined',
        COALESCE(v_consultant_name, 'Consultant') || ' declined "' || NEW.title || '".' ||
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
        'Consultation Completed — Share Feedback',
        'Your session "' || NEW.title || '" with ' || COALESCE(v_consultant_name, 'your consultant') || ' is marked completed. You can now submit feedback!',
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
          'Consultation Request Cancelled',
          COALESCE(v_student_name, 'A student') || ' cancelled the request "' || NEW.title || '".',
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

-- 3. Tighten RLS on profiles & public_profiles & storage.objects
ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_public" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "public_profiles_select" ON public.public_profiles;
CREATE POLICY "public_profiles_select"
  ON public.public_profiles FOR SELECT
  USING (
    is_active_account = TRUE
    OR auth.uid() = id
    OR public.is_admin()
  );

-- Restrict attachments bucket to uploader, assigned consultant, or admin
DROP POLICY IF EXISTS "attachments_authenticated_read" ON storage.objects;
DROP POLICY IF EXISTS "attachments_authorized_read" ON storage.objects;
CREATE POLICY "attachments_authorized_read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'attachments'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.consultation_requests cr
        JOIN public.consultant_profiles cp ON cp.id = cr.consultant_id
        WHERE cr.attachment_url = storage.objects.name
          AND (cr.student_id = auth.uid() OR cp.user_id = auth.uid())
      )
    )
  );

-- Update storage bucket file size limits
UPDATE storage.buckets SET file_size_limit = 5242880, allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp','image/gif'] WHERE id = 'avatars';
UPDATE storage.buckets SET file_size_limit = 15728640 WHERE id = 'attachments';
