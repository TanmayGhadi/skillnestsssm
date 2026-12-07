-- ============================================================================
-- SKILLNEST — MIGRATION 003: FREELANCER & CLIENT ROLE SUPPORT + BRANDING SYNC
-- Backward-compatible migration for existing Supabase deployments.
-- Run this in Supabase SQL Editor if your database was initialized earlier.
-- ============================================================================

-- 1. Expand role_preference CHECK constraint cleanly (preserving legacy values during transition)
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT c.conname INTO v_conname
  FROM pg_constraint c
  JOIN pg_class t ON c.conrelid = t.oid
  JOIN pg_namespace n ON t.relnamespace = n.oid
  WHERE n.nspname = 'public'
    AND t.relname = 'profiles'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%role_preference%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', v_conname);
  END IF;
END $$;

ALTER TABLE public.profiles
  ALTER COLUMN role_preference SET DEFAULT 'client';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_preference_check
  CHECK (role_preference IN ('client', 'freelancer', 'both', 'seeker', 'consultant'));

-- 2. Safely migrate legacy role values while preserving all IDs, records, and FKs
UPDATE public.profiles SET role_preference = 'freelancer' WHERE role_preference = 'consultant';
UPDATE public.profiles SET role_preference = 'client' WHERE role_preference = 'seeker';

-- 3. Update handle_new_user() trigger to support client/freelancer/both and SKILLNEST Freelancer profiles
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

-- 4. Update self-request and notification trigger messages to Freelancer / Client / Project terms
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
