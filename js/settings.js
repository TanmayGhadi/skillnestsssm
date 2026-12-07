/**
 * SKILLNEST — Profile & Settings Module
 * Allows members to update marketplace profile info, upload avatar securely,
 * switch Client/Freelancer role, and update account password.
 */
(function initSettingsModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let currentProfile = null;

  async function initSettingsPage() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("complete") === "1" || !ui().isProfileComplete(currentProfile)) {
      document.getElementById("profile-complete-banner")?.classList.remove("hidden");
    }

    populateProfileForm();
    wireAvatarUpload();
    wireProfileForm();
    wireAccountSecurity();
  }

  function populateProfileForm() {
    document.getElementById("prof-full-name").value = currentProfile.full_name || "";
    document.getElementById("prof-email").value = currentProfile.email || "";
    document.getElementById("prof-college").value = currentProfile.college || "";
    document.getElementById("prof-department").value = currentProfile.department || "";
    document.getElementById("prof-semester").value = currentProfile.semester || "";
    document.getElementById("prof-roll").value = currentProfile.roll_number || "";
    document.getElementById("prof-role").value = ui().normalizeRole(currentProfile.role_preference || "client");
    document.getElementById("prof-bio").value = currentProfile.bio || "";

    const avatarBox = document.getElementById("settings-avatar-preview");
    if (avatarBox) {
      avatarBox.innerHTML = ui().avatarHtml(currentProfile, currentProfile.avatar_url, "w-20 h-20", "rounded-2xl shadow-sm");
    }
    const honorBadge = document.getElementById("settings-honor-points");
    if (honorBadge) honorBadge.textContent = `${currentProfile.honor_points || 0} Reputation Points`;

    const consultantCard = document.getElementById("settings-consultant-status");
    if (consultantCard) {
      if (currentProfile.consultant_profile) {
        consultantCard.innerHTML = `
          <span class="px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-sm font-semibold">Freelancer Profile Active</span>
          <a href="/pages/consultant-dashboard.html" class="text-primary font-label-md font-semibold hover:underline">Open Freelancer Dashboard →</a>
        `;
      } else {
        consultantCard.innerHTML = `
          <span class="text-body-sm text-on-surface-variant">You are currently registered as a Client only.</span>
          <a href="/pages/consultant-dashboard.html" class="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-sm font-semibold hover:bg-primary">Become a Freelancer</a>
        `;
      }
    }
  }

  function wireAvatarUpload() {
    const fileInput = document.getElementById("avatar-file-input");
    const uploadBtn = document.getElementById("upload-avatar-btn");
    if (!fileInput || !uploadBtn) return;

    uploadBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        ui().showToast("Avatar image must be under 5MB.", "warning");
        return;
      }

      uploadBtn.disabled = true;
      uploadBtn.textContent = "Uploading...";
      try {
        const uploaded = await db().uploadToStorage("avatars", file, currentProfile.id);
        const client = db().getClient();
        const { error } = await client
          .from("profiles")
          .update({ avatar_url: uploaded.url })
          .eq("id", currentProfile.id);

        if (error) throw error;
        currentProfile.avatar_url = uploaded.url;
        populateProfileForm();
        ui().showToast("Profile photo updated!", "success");
      } catch (err) {
        ui().showToast(ui().friendlyError(err, "Avatar upload failed."), "error");
      } finally {
        uploadBtn.disabled = false;
        uploadBtn.textContent = "Change Photo";
      }
    });
  }

  function wireProfileForm() {
    const form = document.getElementById("profile-settings-form");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const full_name = document.getElementById("prof-full-name").value.trim();
      const college = document.getElementById("prof-college").value;
      const department = document.getElementById("prof-department").value;
      const semester = document.getElementById("prof-semester").value;
      const roll_number = document.getElementById("prof-roll").value.trim();
      const role_preference = document.getElementById("prof-role").value;
      const bio = document.getElementById("prof-bio").value.trim();

      const btn = form.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Saving...";

      try {
        const client = db().getClient();
        const payload = {
          full_name,
          college,
          department,
          semester,
          roll_number,
          role_preference,
          bio
        };
        let { error } = await client.from("profiles").update(payload).eq("id", currentProfile.id);

        // Graceful fallback if DB check constraint hasn't been migrated to 'client'/'freelancer' yet
        if (error && (error.code === "23514" || String(error.message || "").includes("role_preference"))) {
          const fallbackRole = role_preference === "freelancer" ? "consultant" : role_preference === "client" ? "seeker" : role_preference;
          const retry = await client.from("profiles").update({ ...payload, role_preference: fallbackRole }).eq("id", currentProfile.id);
          error = retry.error;
        }
        if (error) throw error;

        if ((role_preference === "freelancer" || role_preference === "both") && !currentProfile.consultant_profile) {
          await client.from("consultant_profiles").insert({
            user_id: currentProfile.id,
            headline: `${department || "GPM"} Student Freelancer`,
            introduction: bio || "Available for freelance student projects, software development, and client collaboration.",
            is_active: true,
            approval_status: "pending"
          });
        }

        currentProfile = await db().getCurrentProfile(true);
        populateProfileForm();
        document.getElementById("profile-complete-banner")?.classList.add("hidden");
        ui().showToast("Marketplace profile saved!", "success");

        const urlParams = new URLSearchParams(window.location.search);
        const pendingTarget = ui().safeRedirectUrl(urlParams.get("redirect")) || ui().consumePendingRedirect();
        if (pendingTarget && ui().isProfileComplete(currentProfile)) {
          setTimeout(() => {
            window.location.href = pendingTarget;
          }, 700);
        }
      } catch (err) {
        ui().showToast(ui().friendlyError(err, "Failed to save profile."), "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Save Profile Changes";
      }
    });
  }

  function wireAccountSecurity() {
    const emailLabel = document.getElementById("settings-security-email");
    if (emailLabel && currentProfile?.email) {
      emailLabel.textContent = `Verified account email: ${currentProfile.email}`;
    }

    const form = document.getElementById("change-password-form");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const p1 = document.getElementById("settings-new-pwd").value;
        const p2 = document.getElementById("settings-confirm-pwd").value;
        if (p1.length < 8) {
          ui().showToast("Password must be at least 8 characters.", "warning");
          return;
        }
        if (p1 !== p2) {
          ui().showToast("Passwords do not match.", "warning");
          return;
        }

        const btn = form.querySelector("button[type='submit']");
        btn.disabled = true;
        try {
          const client = db().getClient();
          const { error } = await client.auth.updateUser({ password: p1 });
          if (error) throw error;
          form.reset();
          ui().showToast("Password updated successfully!", "success");
        } catch (err) {
          ui().showToast(ui().friendlyError(err, "Unable to update password."), "error");
        } finally {
          btn.disabled = false;
        }
      });
    }

    const signOutBtn = document.getElementById("settings-signout-btn");
    if (signOutBtn) {
      signOutBtn.addEventListener("click", () => ui().signOutUser());
    }
  }

  window.SkillnestSettings = { initSettingsPage };
})();
