-- ============================================================================
-- SKILLNEST — ROW LEVEL SECURITY (RLS) & STORAGE POLICIES
-- Run this file SECOND (after schema.sql) in the Supabase SQL Editor.
-- ============================================================================

-- Enable RLS on all application tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultant_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultant_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. PROFILES & PUBLIC_PROFILES POLICIES
-- ----------------------------------------------------------------------------
-- Private profile table (includes email, roll_number, is_admin, is_suspended): strictly self or admin
DROP POLICY IF EXISTS "profiles_select_public" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

-- Public-safe peer directory projection (no email/roll_number/admin flags)
DROP POLICY IF EXISTS "public_profiles_select" ON public.public_profiles;
CREATE POLICY "public_profiles_select"
  ON public.public_profiles FOR SELECT
  USING (
    is_active_account = TRUE
    OR auth.uid() = id
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "profiles_insert_self" ON public.profiles;
CREATE POLICY "profiles_insert_self"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id AND is_admin = FALSE);

DROP POLICY IF EXISTS "profiles_update_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 2. SKILLS POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "skills_select_all" ON public.skills;
CREATE POLICY "skills_select_all"
  ON public.skills FOR SELECT
  USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "skills_admin_insert" ON public.skills;
CREATE POLICY "skills_admin_insert"
  ON public.skills FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "skills_admin_update" ON public.skills;
CREATE POLICY "skills_admin_update"
  ON public.skills FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "skills_admin_delete" ON public.skills;
CREATE POLICY "skills_admin_delete"
  ON public.skills FOR DELETE
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. CONSULTANT PROFILES POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "consultant_profiles_select" ON public.consultant_profiles;
CREATE POLICY "consultant_profiles_select"
  ON public.consultant_profiles FOR SELECT
  USING (
    is_active = TRUE
    OR auth.uid() = user_id
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "consultant_profiles_insert_self" ON public.consultant_profiles;
CREATE POLICY "consultant_profiles_insert_self"
  ON public.consultant_profiles FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND approval_status IN ('pending', 'revision')
  );

DROP POLICY IF EXISTS "consultant_profiles_update_self_or_admin" ON public.consultant_profiles;
CREATE POLICY "consultant_profiles_update_self_or_admin"
  ON public.consultant_profiles FOR UPDATE
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      auth.uid() = user_id
      AND approval_status = (SELECT cp.approval_status FROM public.consultant_profiles cp WHERE cp.id = consultant_profiles.id)
    )
  );

-- ----------------------------------------------------------------------------
-- 4. CONSULTANT SKILLS POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "consultant_skills_select_all" ON public.consultant_skills;
CREATE POLICY "consultant_skills_select_all"
  ON public.consultant_skills FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "consultant_skills_manage_owner" ON public.consultant_skills;
CREATE POLICY "consultant_skills_manage_owner"
  ON public.consultant_skills FOR ALL
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultant_profiles cp
      WHERE cp.id = consultant_skills.consultant_id AND cp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultant_profiles cp
      WHERE cp.id = consultant_skills.consultant_id AND cp.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 5. CONSULTATION REQUESTS POLICIES
-- ----------------------------------------------------------------------------
-- Only the requesting student, the assigned consultant, or an admin can read a request
DROP POLICY IF EXISTS "requests_select_participants_or_admin" ON public.consultation_requests;
CREATE POLICY "requests_select_participants_or_admin"
  ON public.consultation_requests FOR SELECT
  USING (
    auth.uid() = student_id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultant_profiles cp
      WHERE cp.id = consultation_requests.consultant_id AND cp.user_id = auth.uid()
    )
  );

-- Students can create requests only for themselves (and only when platform is not paused)
DROP POLICY IF EXISTS "requests_insert_student" ON public.consultation_requests;
CREATE POLICY "requests_insert_student"
  ON public.consultation_requests FOR INSERT
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'pending'
    AND is_flagged = FALSE
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_suspended = TRUE
    )
  );

-- Participants or admins can update requests (trigger enforces valid status transitions & permissions)
DROP POLICY IF EXISTS "requests_update_participants_or_admin" ON public.consultation_requests;
CREATE POLICY "requests_update_participants_or_admin"
  ON public.consultation_requests FOR UPDATE
  USING (
    auth.uid() = student_id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultant_profiles cp
      WHERE cp.id = consultation_requests.consultant_id AND cp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = student_id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultant_profiles cp
      WHERE cp.id = consultation_requests.consultant_id AND cp.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 6. CONSULTATIONS POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "consultations_select_participants_or_admin" ON public.consultations;
CREATE POLICY "consultations_select_participants_or_admin"
  ON public.consultations FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultation_requests cr
      LEFT JOIN public.consultant_profiles cp ON cp.id = cr.consultant_id
      WHERE cr.id = consultations.request_id
        AND (cr.student_id = auth.uid() OR cp.user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "consultations_update_consultant_or_admin" ON public.consultations;
CREATE POLICY "consultations_update_consultant_or_admin"
  ON public.consultations FOR UPDATE
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultation_requests cr
      JOIN public.consultant_profiles cp ON cp.id = cr.consultant_id
      WHERE cr.id = consultations.request_id AND cp.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 7. REVIEWS POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "reviews_select_public_or_participant" ON public.reviews;
CREATE POLICY "reviews_select_public_or_participant"
  ON public.reviews FOR SELECT
  USING (
    is_public = TRUE
    OR auth.uid() = student_id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.consultant_profiles cp
      WHERE cp.id = reviews.consultant_id AND cp.user_id = auth.uid()
    )
  );

-- Only the student who attended the COMPLETED consultation can submit a review
DROP POLICY IF EXISTS "reviews_insert_eligible_student" ON public.reviews;
CREATE POLICY "reviews_insert_eligible_student"
  ON public.reviews FOR INSERT
  WITH CHECK (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      JOIN public.consultation_requests cr ON cr.id = c.request_id
      WHERE c.id = reviews.consultation_id
        AND c.completion_status = 'completed'
        AND cr.student_id = auth.uid()
        AND cr.consultant_id = reviews.consultant_id
    )
  );

DROP POLICY IF EXISTS "reviews_admin_delete" ON public.reviews;
CREATE POLICY "reviews_admin_delete"
  ON public.reviews FOR DELETE
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 8. NOTIFICATIONS POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own"
  ON public.notifications FOR DELETE
  USING (auth.uid() = user_id OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 9. PLATFORM SETTINGS POLICIES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "platform_settings_select_all" ON public.platform_settings;
CREATE POLICY "platform_settings_select_all"
  ON public.platform_settings FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "platform_settings_admin_write" ON public.platform_settings;
CREATE POLICY "platform_settings_admin_write"
  ON public.platform_settings FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 10. SUPABASE STORAGE BUCKETS & POLICIES
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', TRUE, 5242880, ARRAY['image/png','image/jpeg','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = 5242880, allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp','image/gif'];

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('attachments', 'attachments', FALSE, 15728640)
ON CONFLICT (id) DO UPDATE SET file_size_limit = 15728640;

-- Avatars: anyone can view, authenticated users can upload/update in their own folder (<user_id>/*)
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars_user_upload" ON storage.objects;
CREATE POLICY "avatars_user_upload"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_user_update" ON storage.objects;
CREATE POLICY "avatars_user_update"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_user_delete" ON storage.objects;
CREATE POLICY "avatars_user_delete"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Attachments: private bucket — only uploader, assigned consultant, or admin can read
DROP POLICY IF EXISTS "attachments_user_upload" ON storage.objects;
CREATE POLICY "attachments_user_upload"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'attachments'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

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

-- ----------------------------------------------------------------------------
-- 12. FREELANCER BOOSTS, AUDIT LOGS & ADMIN MODERATION POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.freelancer_boosts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS "Admins read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins read audit logs"
  ON public.admin_audit_logs FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins insert audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins insert audit logs"
  ON public.admin_audit_logs FOR INSERT
  WITH CHECK (public.is_admin());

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


