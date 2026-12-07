/**
 * SKILLNEST (Student Skill & Service Management) — Email Verification & Password Authentication
 * Handles Registration (with email verification link confirmation screen),
 * Email Verification Callbacks (PKCE code, token_hash, implicit hash, edge cases),
 * Password Login, Unverified Resend Flow, and Password Recovery.
 */
(function initAuthModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim());
  }

  function getAbsolutePageUrl(pageFilename) {
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return `${window.location.origin}/pages/${pageFilename}`;
    }
    const cleanPath = window.location.pathname.replace(/\\/g, "/");
    const baseDir = cleanPath.includes("/pages/")
      ? cleanPath.slice(0, cleanPath.indexOf("/pages/") + 1)
      : cleanPath.slice(0, cleanPath.lastIndexOf("/") + 1);
    return `${window.location.origin}${baseDir}pages/${pageFilename}`;
  }

  function showAuthAlert(containerId, message, type = "error") {
    const el = document.getElementById(containerId);
    if (!el) return;
    const isErr = type === "error";
    const isSuccess = type === "success";
    el.className = `p-3.5 rounded-xl flex items-start gap-2.5 text-body-sm font-body-sm mb-3 sn-fade-in ${
      isErr
        ? "bg-error-container text-on-error-container"
        : isSuccess
        ? "bg-secondary-container text-on-secondary-container"
        : "bg-tertiary-fixed text-on-tertiary-fixed"
    }`;
    const icon = isErr ? "error" : isSuccess ? "check_circle" : "info";
    el.innerHTML = `
      <span class="material-symbols-outlined text-[18px] shrink-0 mt-0.5">${icon}</span>
      <span class="flex-1 font-medium">${ui().escapeHtml(message)}</span>
    `;
    el.classList.remove("hidden");
  }

  function clearAuthAlert(containerId) {
    const el = document.getElementById(containerId);
    if (el) el.classList.add("hidden");
  }

  function bindPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-password");
        const input = document.getElementById(targetId);
        if (!input) return;
        const nextType = input.type === "password" ? "text" : "password";
        input.type = nextType;
        const icon = btn.querySelector(".material-symbols-outlined");
        if (icon) icon.textContent = nextType === "password" ? "visibility" : "visibility_off";
      });
    });
  }

  function getRequestedRedirectParam() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = ui().safeRedirectUrl(params.get("redirect"));
    if (fromQuery) return fromQuery;
    return ui().consumePendingRedirect();
  }

  function getRedirectTarget(profile, requestedTab, allowAdminDashboard = false) {
    const safeRedirect = getRequestedRedirectParam();

    if (profile && !ui().isProfileComplete(profile) && !profile.is_admin) {
      return safeRedirect
        ? `${ui().pageUrl("profile-settings.html")}?complete=1&redirect=${encodeURIComponent(safeRedirect)}`
        : `${ui().pageUrl("profile-settings.html")}?complete=1`;
    }

    if (safeRedirect) {
      return safeRedirect;
    }

    const normProfileRole = ui().normalizeRole(profile?.role_preference);
    const normReqTab = requestedTab ? ui().normalizeRole(requestedTab) : "";

    if (allowAdminDashboard && profile?.is_admin) {
      return ui().pageUrl("admin-dashboard.html");
    }
    if (normReqTab === "freelancer" || normProfileRole === "freelancer") {
      return ui().pageUrl("consultant-dashboard.html");
    }
    return ui().pageUrl("student-dashboard.html");
  }

  function mapLegacyRoleFallback(role) {
    if (role === "freelancer") return "consultant";
    if (role === "client") return "seeker";
    return role;
  }

  // Idempotent profile completion after signup/verification (never creates duplicates)
  async function ensureUserProfile(user, extraMeta = {}) {
    const client = db().getClient();
    if (!client || !user) return null;

    const meta = { ...(user.user_metadata || {}), ...(extraMeta || {}) };
    const normalizedRole = ui().normalizeRole(meta.role_preference || "client");
    const dbRole = ["client", "freelancer", "both"].includes(normalizedRole) ? normalizedRole : "client";

    const { data: existingProfile } = await client
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (!existingProfile) {
      const insertRow = {
        id: user.id,
        full_name: meta.full_name || String(user.email || "user").split("@")[0],
        email: String(user.email || "").trim().toLowerCase(),
        college: meta.college || "",
        department: meta.department || "",
        semester: meta.semester || "",
        role_preference: dbRole,
        is_admin: false
      };

      let { error: insErr } = await client.from("profiles").insert(insertRow);
      // Backward compatibility if DB still has legacy CHECK constraint before running 003 migration
      if (insErr && (insErr.code === "23514" || String(insErr.message || "").includes("role_preference"))) {
        const retry = await client.from("profiles").insert({
          ...insertRow,
          role_preference: mapLegacyRoleFallback(dbRole)
        });
        insErr = retry.error;
      }
      if (insErr && insErr.code !== "23505") throw insErr;
    } else if (!existingProfile.college || !existingProfile.department || !existingProfile.semester) {
      const updates = {};
      if (!existingProfile.full_name && meta.full_name) updates.full_name = meta.full_name;
      if (!existingProfile.college && meta.college) updates.college = meta.college;
      if (!existingProfile.department && meta.department) updates.department = meta.department;
      if (!existingProfile.semester && meta.semester) updates.semester = meta.semester;
      if (Object.keys(updates).length > 0) {
        await client.from("profiles").update(updates).eq("id", user.id);
      }
    }

    const effectiveRole = ui().normalizeRole(existingProfile?.role_preference || dbRole);
    if (effectiveRole === "freelancer" || effectiveRole === "both") {
      const { data: existingFp } = await client
        .from("consultant_profiles")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!existingFp) {
        const availJson = {
          days: ["Monday", "Wednesday", "Friday"],
          window: "4:00 PM - 7:00 PM",
          slots: ["4:00 PM - 4:45 PM", "5:00 PM - 5:45 PM", "6:00 PM - 6:45 PM"],
          modes: ["online", "in-person"],
          exam_guard: false
        };
        if (meta.service_rate) availJson.service_rate = String(meta.service_rate).trim();

        await client.from("consultant_profiles").insert({
          user_id: user.id,
          headline: meta.headline || `${meta.department || "GPM"} Student Freelancer`,
          introduction: meta.introduction || "Available for student freelance projects, web/software gigs, and technical services.",
          expertise: meta.department || "",
          availability: availJson,
          is_active: true,
          approval_status: "pending"
        });
      }
    }

    return await db().getCurrentProfile(true);
  }

  function startResendCooldown(btn, labelEl, seconds = 45) {
    if (!btn) return;
    let remaining = seconds;
    const render = () => {
      if (remaining > 0) {
        btn.disabled = true;
        btn.classList.add("opacity-60", "cursor-not-allowed");
        if (labelEl) labelEl.textContent = `Resend available in ${remaining}s`;
      } else {
        btn.disabled = false;
        btn.classList.remove("opacity-60", "cursor-not-allowed");
        if (labelEl) labelEl.textContent = "Didn't receive the email? Check spam or resend below.";
      }
    };
    render();
    const timer = setInterval(() => {
      remaining -= 1;
      render();
      if (remaining <= 0) clearInterval(timer);
    }, 1000);
    return timer;
  }

  // ---------------- REGISTRATION PAGE (EMAIL + PASSWORD + VERIFICATION LINK) ----------------
  function initRegisterPage() {
    ui().showConfigNoticeIfNeeded();
    bindPasswordToggles();

    let selectedRole = "client";
    let registeredEmail = "";
    let cooldownHandle = null;

    const form = document.getElementById("registration-form");
    const formStep = document.getElementById("register-form-step");
    const verifyStep = document.getElementById("register-verify-step");
    const emailDisplay = document.getElementById("regVerifyEmailDisplay");
    const resendBtn = document.getElementById("regResendEmailBtn");
    const resendCooldownText = document.getElementById("regResendCooldownText");
    const changeEmailBtn = document.getElementById("regChangeEmailBtn");
    const freelancerExtras = document.getElementById("reg-freelancer-extras");

    const params = new URLSearchParams(window.location.search);
    const rawRedirect = ui().safeRedirectUrl(params.get("redirect"));
    if (rawRedirect) {
      ui().storePendingRedirect(rawRedirect);
      const backSignInLink = document.querySelector('a[href="login.html"], a[href="/pages/login.html"]');
      if (backSignInLink) {
        backSignInLink.href = `${ui().pageUrl("login.html")}?redirect=${encodeURIComponent(rawRedirect)}`;
      }
    }
    const roleParam = ui().normalizeRole(params.get("role"));
    if (["client", "freelancer", "both"].includes(roleParam)) {
      selectedRole = roleParam;
    }

    // Redirect if already authenticated & verified
    (async () => {
      if (!db().isConfigured()) return;
      const session = await db().getSession();
      if (session?.user && (session.user.email_confirmed_at || session.user.confirmed_at)) {
        const profile = await db().getCurrentProfile(true);
        if (profile && !profile.is_suspended && !profile.deleted_at) {
          window.location.href = getRedirectTarget(profile, profile.role_preference);
        }
      }
    })();

    if (typeof window.selectRole === "function" || roleParam) {
      setTimeout(() => window.selectRole && window.selectRole(selectedRole), 0);
    }

    window.selectRole = function selectRole(roleId) {
      const normalized = ui().normalizeRole(roleId);
      selectedRole = ["client", "freelancer", "both"].includes(normalized) ? normalized : "client";

      ["client", "freelancer", "both"].forEach((id) => {
        const el = document.getElementById("role-" + id);
        if (!el) return;
        const radio = el.querySelector(".role-radio");
        if (id === selectedRole) {
          el.classList.add("bg-surface-container-low", "ring-2", "ring-primary");
          el.classList.remove("bg-surface");
          radio?.classList.remove("bg-surface-variant", "text-transparent");
          radio?.classList.add("bg-primary", "text-on-primary");
        } else {
          el.classList.remove("bg-surface-container-low", "ring-2", "ring-primary");
          el.classList.add("bg-surface");
          radio?.classList.add("bg-surface-variant", "text-transparent");
          radio?.classList.remove("bg-primary", "text-on-primary");
        }
      });

      if (freelancerExtras) {
        const showExtras = selectedRole === "freelancer" || selectedRole === "both";
        freelancerExtras.classList.toggle("hidden", !showExtras);
      }
    };

    function showVerificationSentScreen(email) {
      registeredEmail = email;
      try {
        sessionStorage.setItem("sn_pending_verify_email", email);
      } catch {}

      formStep?.classList.add("hidden");
      verifyStep?.classList.remove("hidden");
      if (emailDisplay) emailDisplay.textContent = email;

      if (cooldownHandle) clearInterval(cooldownHandle);
      cooldownHandle = startResendCooldown(resendBtn, resendCooldownText, 45);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    if (changeEmailBtn) {
      changeEmailBtn.addEventListener("click", () => {
        if (cooldownHandle) clearInterval(cooldownHandle);
        verifyStep?.classList.add("hidden");
        formStep?.classList.remove("hidden");
        clearAuthAlert("registerAlert");
        document.getElementById("collegeEmail")?.focus();
      });
    }

    if (resendBtn) {
      resendBtn.addEventListener("click", async () => {
        if (!registeredEmail || resendBtn.disabled) return;
        clearAuthAlert("registerAlert");
        const originalText = resendBtn.innerHTML;
        resendBtn.disabled = true;
        resendBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[18px]">sync</span><span>Sending link...</span>`;

        try {
          const client = db().getClient();
          const { error } = await client.auth.resend({
            type: "signup",
            email: registeredEmail,
            options: {
              emailRedirectTo: getAbsolutePageUrl("verify-email.html")
            }
          });
          if (error) throw error;
          showAuthAlert("registerAlert", `A fresh verification link has been sent to ${registeredEmail}.`, "success");
          if (cooldownHandle) clearInterval(cooldownHandle);
          cooldownHandle = startResendCooldown(resendBtn, resendCooldownText, 45);
        } catch (err) {
          showAuthAlert("registerAlert", ui().friendlyError(err, "Unable to resend verification email right now."), "error");
        } finally {
          resendBtn.innerHTML = originalText;
        }
      });
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("registerAlert");

        const fullName = document.getElementById("fullName").value.trim();
        const email = document.getElementById("collegeEmail").value.trim().toLowerCase();
        const password = document.getElementById("regPassword").value;
        const confirmPassword = document.getElementById("regConfirmPassword").value;
        const college = document.getElementById("institute").value;
        const department = document.getElementById("department").value;
        const semester = document.getElementById("semester").value;
        const headline = (document.getElementById("regHeadline")?.value || "").trim();
        const serviceRate = (document.getElementById("regServiceRate")?.value || "").trim();

        if (fullName.length < 2) {
          showAuthAlert("registerAlert", "Please enter your full name (at least 2 characters).", "error");
          return;
        }
        if (!isValidEmail(email)) {
          showAuthAlert("registerAlert", "Please enter a valid college or personal email address.", "error");
          return;
        }
        if (!password || password.length < 8) {
          showAuthAlert("registerAlert", "Please choose a password of at least 8 characters.", "error");
          return;
        }
        if (password !== confirmPassword) {
          showAuthAlert("registerAlert", "Passwords do not match. Please re-enter carefully.", "error");
          return;
        }
        if (!college || !department || !semester) {
          showAuthAlert("registerAlert", "Please select your institute, department, and semester.", "error");
          return;
        }
        if (!db().isConfigured()) {
          showAuthAlert("registerAlert", "Registration service is currently unavailable.", "error");
          return;
        }

        const submitBtn = form.querySelector('button[type="submit"]');
        const originalHtml = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[20px]">sync</span><span>Creating account...</span>`;

        const userMeta = {
          full_name: fullName,
          college,
          department,
          semester,
          role_preference: selectedRole,
          headline,
          service_rate: serviceRate
        };

        try {
          const client = db().getClient();
          const verifyUrl = rawRedirect
            ? `${getAbsolutePageUrl("verify-email.html")}?redirect=${encodeURIComponent(rawRedirect)}`
            : getAbsolutePageUrl("verify-email.html");

          let { data, error } = await client.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: verifyUrl,
              data: userMeta
            }
          });

          // If DB still enforces pre-003 constraint during trigger insert, fallback cleanly
          if (error && String(error.message || "").toLowerCase().includes("database error saving new user")) {
            const legacyMeta = { ...userMeta, role_preference: mapLegacyRoleFallback(selectedRole) };
            const retry = await client.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: verifyUrl, data: legacyMeta }
            });
            data = retry.data;
            error = retry.error;
          }

          if (error) throw error;

          // Detect existing account (empty identities array when email confirmations are enabled)
          if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            showAuthAlert(
              "registerAlert",
              "An account with this email already exists. Please sign in or check your inbox for an earlier verification link.",
              "warning"
            );
            return;
          }

          // If auto-confirm is enabled and session was returned directly
          if (data?.session && data?.user) {
            const profile = await ensureUserProfile(data.user, userMeta);
            try {
              sessionStorage.setItem("sn_flash_success", "Email verified successfully! Welcome to SKILLNEST.");
            } catch {}
            window.location.href = getRedirectTarget(profile, selectedRole);
            return;
          }

          showVerificationSentScreen(email);
        } catch (err) {
          showAuthAlert("registerAlert", ui().friendlyError(err, "Unable to complete registration right now. Please try again."), "error");
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalHtml;
        }
      });
    }
  }

  // ---------------- LOGIN PAGE (EMAIL + PASSWORD + RESEND + FORGOT PASSWORD) ----------------
  function initLoginPage() {
    ui().showConfigNoticeIfNeeded();
    bindPasswordToggles();

    let selectedLoginTab = "client";
    let unverifiedEmail = "";

    const form = document.getElementById("loginForm");
    const emailInput = document.getElementById("campusEmail");
    const passwordInput = document.getElementById("loginPassword");
    const submitBtn = document.getElementById("loginSubmitBtn");
    const unverifiedBox = document.getElementById("unverifiedResendBox");
    const unverifiedResendBtn = document.getElementById("loginResendVerifyBtn");

    const loginStep = document.getElementById("login-form-step");
    const forgotStep = document.getElementById("forgot-password-step");
    const forgotLink = document.getElementById("forgotPasswordLink");
    const backToLoginBtn = document.getElementById("backToLoginBtn");
    const forgotForm = document.getElementById("forgotPasswordForm");

    const params = new URLSearchParams(window.location.search);
    const pendingRedirect = ui().safeRedirectUrl(params.get("redirect"));
    if (pendingRedirect) {
      ui().storePendingRedirect(pendingRedirect);
      const registerLink = document.getElementById("loginRegisterLink") || document.querySelector('a[href="register.html"], a[href="/pages/register.html"]');
      if (registerLink) {
        registerLink.href = `${ui().pageUrl("register.html")}?redirect=${encodeURIComponent(pendingRedirect)}`;
      }
      const notice = document.getElementById("loginRedirectNotice");
      if (notice) notice.classList.remove("hidden");
    }

    // Redirect immediately if already authenticated
    (async () => {
      if (!db().isConfigured()) return;
      const session = await db().getSession();
      if (session?.user && (session.user.email_confirmed_at || session.user.confirmed_at)) {
        const profile = await db().getCurrentProfile(true);
        if (profile && !profile.is_suspended && !profile.deleted_at) {
          window.location.href = getRedirectTarget(profile, selectedLoginTab);
        }
      }
    })();

    window.selectRole = function selectRole(role) {
      const normalized = ui().normalizeRole(role);
      selectedLoginTab = normalized === "freelancer" ? "freelancer" : "client";
      document.querySelectorAll(".role-btn").forEach((btn) => {
        const isMatch = ui().normalizeRole(btn.getAttribute("data-role")) === selectedLoginTab;
        btn.className = isMatch
          ? "role-btn flex-1 py-2 px-2.5 rounded-lg font-label-md text-label-md transition-all duration-200 text-center bg-surface-container-lowest text-primary shadow-sm font-semibold flex items-center justify-center gap-1.5"
          : "role-btn flex-1 py-2 px-2.5 rounded-lg font-label-md text-label-md transition-all duration-200 text-center text-on-surface-variant hover:text-on-surface flex items-center justify-center gap-1.5";
      });

      const messageBox = document.getElementById("roleContextMessage");
      const submitBtnSpan = submitBtn?.querySelector("span");
      if (selectedLoginTab === "freelancer") {
        if (messageBox) {
          messageBox.innerHTML = `<span class="material-symbols-outlined text-primary text-[20px]">work</span><span class="font-body-sm leading-tight">Sign in to manage service listings, client project requests, deliverables, and reviews.</span>`;
        }
        if (submitBtnSpan) submitBtnSpan.textContent = "Sign In as Freelancer";
      } else {
        if (messageBox) {
          messageBox.innerHTML = `<span class="material-symbols-outlined text-primary text-[20px]">person</span><span class="font-body-sm leading-tight">Sign in to discover talented GPM student freelancers, submit project briefs, and track progress.</span>`;
        }
        if (submitBtnSpan) submitBtnSpan.textContent = "Sign In as Client";
      }
    };

    if (forgotLink) {
      forgotLink.addEventListener("click", (e) => {
        e.preventDefault();
        clearAuthAlert("loginAlert");
        unverifiedBox?.classList.add("hidden");
        loginStep?.classList.add("hidden");
        forgotStep?.classList.remove("hidden");
        const forgotEmail = document.getElementById("forgotEmail");
        if (forgotEmail && emailInput?.value) forgotEmail.value = emailInput.value.trim();
      });
    }

    if (backToLoginBtn) {
      backToLoginBtn.addEventListener("click", () => {
        clearAuthAlert("loginAlert");
        forgotStep?.classList.add("hidden");
        loginStep?.classList.remove("hidden");
      });
    }

    if (forgotForm) {
      forgotForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("loginAlert");
        const email = (document.getElementById("forgotEmail")?.value || "").trim().toLowerCase();
        if (!isValidEmail(email)) {
          showAuthAlert("loginAlert", "Please enter a valid registered email address.", "error");
          return;
        }
        if (!db().isConfigured()) {
          showAuthAlert("loginAlert", "Password recovery service is unavailable right now.", "error");
          return;
        }

        const btn = forgotForm.querySelector("button[type='submit']");
        const orig = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[18px]">sync</span><span>Sending reset link...</span>`;
        try {
          const client = db().getClient();
          const { error } = await client.auth.resetPasswordForEmail(email, {
            redirectTo: getAbsolutePageUrl("reset-password.html")
          });
          if (error) throw error;
          showAuthAlert("loginAlert", `If an account exists for ${email}, a password reset link has been sent to your inbox.`, "success");
        } catch (err) {
          showAuthAlert("loginAlert", ui().friendlyError(err, "Unable to send password reset email right now."), "error");
        } finally {
          btn.disabled = false;
          btn.innerHTML = orig;
        }
      });
    }

    if (unverifiedResendBtn) {
      unverifiedResendBtn.addEventListener("click", async () => {
        if (!unverifiedEmail) return;
        const orig = unverifiedResendBtn.innerHTML;
        unverifiedResendBtn.disabled = true;
        unverifiedResendBtn.textContent = "Sending verification email...";
        try {
          const client = db().getClient();
          const { error } = await client.auth.resend({
            type: "signup",
            email: unverifiedEmail,
            options: {
              emailRedirectTo: getAbsolutePageUrl("verify-email.html")
            }
          });
          if (error) throw error;
          showAuthAlert("loginAlert", `Verification link sent to ${unverifiedEmail}. Please check your inbox and spam folder.`, "success");
          unverifiedBox?.classList.add("hidden");
        } catch (err) {
          showAuthAlert("loginAlert", ui().friendlyError(err, "Could not resend verification email right now."), "error");
        } finally {
          unverifiedResendBtn.disabled = false;
          unverifiedResendBtn.innerHTML = orig;
        }
      });
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("loginAlert");
        unverifiedBox?.classList.add("hidden");

        const email = (emailInput?.value || "").trim().toLowerCase();
        const password = passwordInput?.value || "";

        if (!isValidEmail(email)) {
          showAuthAlert("loginAlert", "Please enter a valid email address.", "error");
          return;
        }
        if (!password) {
          showAuthAlert("loginAlert", "Please enter your password.", "error");
          return;
        }
        if (!db().isConfigured()) {
          showAuthAlert("loginAlert", "Authentication service is temporarily unavailable.", "error");
          return;
        }

        const originalHtml = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">sync</span><span>Signing in...</span>`;

        try {
          const client = db().getClient();
          const { data, error } = await client.auth.signInWithPassword({ email, password });

          if (error) {
            const lower = String(error.message || "").toLowerCase();
            if (lower.includes("email not confirmed") || lower.includes("email_not_confirmed")) {
              unverifiedEmail = email;
              const targetSpan = document.getElementById("loginUnverifiedEmail");
              if (targetSpan) targetSpan.textContent = email;
              unverifiedBox?.classList.remove("hidden");
            }
            throw error;
          }

          if (!data?.user) {
            throw new Error("Could not establish an authenticated session.");
          }

          if (!data.user.email_confirmed_at && !data.user.confirmed_at) {
            await client.auth.signOut();
            unverifiedEmail = email;
            const targetSpan = document.getElementById("loginUnverifiedEmail");
            if (targetSpan) targetSpan.textContent = email;
            unverifiedBox?.classList.remove("hidden");
            throw new Error("Email not confirmed");
          }

          const profile = await ensureUserProfile(data.user, data.user.user_metadata || {});
          if (!profile) {
            throw new Error("Unable to load your SKILLNEST profile. Please try again.");
          }
          if (profile.is_suspended || profile.deleted_at) {
            await client.auth.signOut();
            throw new Error("Your account is currently suspended or deactivated. Please contact SKILLNEST support.");
          }

          window.location.href = getRedirectTarget(profile, selectedLoginTab);
        } catch (err) {
          showAuthAlert("loginAlert", ui().friendlyError(err, "Unable to sign in right now. Please check your credentials."), "error");
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalHtml;
        }
      });
    }
  }

  // ---------------- DEDICATED EMAIL VERIFICATION CALLBACK PAGE ----------------
  function initVerifyEmailPage() {
    ui().showConfigNoticeIfNeeded();

    const loadingState = document.getElementById("verify-loading-state");
    const successState = document.getElementById("verify-success-state");
    const errorState = document.getElementById("verify-error-state");
    const errorMessageEl = document.getElementById("verify-error-message");
    const resendForm = document.getElementById("verify-resend-form");
    const resendEmailInput = document.getElementById("verify-resend-email");

    function showPanel(panel) {
      [loadingState, successState, errorState].forEach((el) => el?.classList.add("hidden"));
      panel?.classList.remove("hidden");
    }

    function showVerificationError(msg) {
      showPanel(errorState);
      if (errorMessageEl) errorMessageEl.textContent = msg;
      try {
        const pendingEmail = sessionStorage.getItem("sn_pending_verify_email");
        if (pendingEmail && resendEmailInput && !resendEmailInput.value) {
          resendEmailInput.value = pendingEmail;
        }
      } catch {}
    }

    if (resendForm) {
      resendForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("verifyAlert");
        const email = (resendEmailInput?.value || "").trim().toLowerCase();
        if (!isValidEmail(email)) {
          showAuthAlert("verifyAlert", "Please enter a valid email address to receive a new verification link.", "error");
          return;
        }
        const btn = resendForm.querySelector("button[type='submit']");
        const orig = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[18px]">sync</span><span>Sending link...</span>`;
        try {
          const client = db().getClient();
          const { error } = await client.auth.resend({
            type: "signup",
            email,
            options: { emailRedirectTo: getAbsolutePageUrl("verify-email.html") }
          });
          if (error) throw error;
          showAuthAlert("verifyAlert", `A fresh verification link has been sent to ${email}.`, "success");
        } catch (err) {
          showAuthAlert("verifyAlert", ui().friendlyError(err, "Unable to send verification email right now."), "error");
        } finally {
          btn.disabled = false;
          btn.innerHTML = orig;
        }
      });
    }

    (async function processCallback() {
      if (!db().isConfigured()) {
        showVerificationError("Verification service is unavailable right now. Please try again later.");
        return;
      }

      const client = db().getClient();
      const searchParams = new URLSearchParams(window.location.search);
      const hashRaw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
      const hashParams = new URLSearchParams(hashRaw);

      const errParam = searchParams.get("error") || hashParams.get("error");
      const errCode = searchParams.get("error_code") || hashParams.get("error_code");
      const errDesc = searchParams.get("error_description") || hashParams.get("error_description");

      if (errParam || errCode || errDesc) {
        const friendly = ui().friendlyError(
          { message: `${errCode || ""} ${errDesc || errParam || ""}`.trim() },
          "This verification link is invalid or has expired. Please request a new verification email."
        );
        showVerificationError(friendly);
        return;
      }

      try {
        const code = searchParams.get("code");
        const tokenHash = searchParams.get("token_hash") || hashParams.get("token_hash");
        const tokenType = searchParams.get("type") || hashParams.get("type") || "signup";

        // 1. Handle PKCE code exchange
        if (code) {
          const { error: codeErr } = await client.auth.exchangeCodeForSession(code);
          if (codeErr) {
            // Maybe link was already verified/clicked once & session exists in this browser
            const existingSess = await db().getSession();
            if (!existingSess?.user) throw codeErr;
          }
        }
        // 2. Handle token_hash confirmation links across browsers
        else if (tokenHash) {
          const { error: verifyErr } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: tokenType
          });
          if (verifyErr) {
            const existingSess = await db().getSession();
            if (!existingSess?.user) throw verifyErr;
          }
        }

        const searchParamsForClean = new URLSearchParams(window.location.search);
        const preservedRedirect = searchParamsForClean.get("redirect");
        // Clean URL hash/query params so refresh won't re-submit stale tokens
        if (window.history && window.history.replaceState && (code || tokenHash || hashRaw.includes("access_token"))) {
          const cleanUrl = preservedRedirect
            ? `${window.location.pathname}?redirect=${encodeURIComponent(preservedRedirect)}`
            : window.location.pathname;
          window.history.replaceState({}, document.title, cleanUrl);
        }

        // Wait briefly for detectSessionInUrl hash processing if needed
        let session = await db().getSession();
        if (!session) {
          await new Promise((r) => setTimeout(r, 450));
          session = await db().getSession();
        }

        if (!session?.user) {
          showVerificationError("We couldn't confirm an active verification session. Your link may have expired or already been used—sign in or request a new verification email below.");
          return;
        }

        // Validate confirmed status cleanly via verified user object
        const { data: userRes } = await client.auth.getUser();
        const verifiedUser = userRes?.user || session.user;
        if (!verifiedUser.email_confirmed_at && !verifiedUser.confirmed_at) {
          showVerificationError("Your email address is not marked verified yet. Please click the verification link in your inbox or request a fresh one below.");
          return;
        }

        // Ensure profile + Freelancer profile exist cleanly without duplicates
        const profile = await ensureUserProfile(verifiedUser, verifiedUser.user_metadata || {});
        const destination = getRedirectTarget(profile || {}, "");

        try {
          sessionStorage.removeItem("sn_pending_verify_email");
          sessionStorage.setItem("sn_flash_success", "Email verified successfully! Welcome to SKILLNEST.");
        } catch {}

        showPanel(successState);
        const manualLink = document.getElementById("verify-continue-link");
        if (manualLink) manualLink.href = destination;

        setTimeout(() => {
          window.location.href = destination;
        }, 1200);
      } catch (err) {
        showVerificationError(
          ui().friendlyError(err, "This verification link is invalid or expired. Please request a new verification email or sign in.")
        );
      }
    })();
  }

  // ---------------- PASSWORD RESET PAGE (FORGOT PASSWORD RECOVERY LINK) ----------------
  function initResetPasswordPage() {
    ui().showConfigNoticeIfNeeded();
    bindPasswordToggles();

    const form = document.getElementById("resetPasswordForm");
    const submitBtn = form?.querySelector("button[type='submit']");

    (async () => {
      if (!db().isConfigured()) {
        showAuthAlert("resetAlert", "Password reset is unavailable right now.", "error");
        return;
      }

      const client = db().getClient();
      const searchParams = new URLSearchParams(window.location.search);
      const code = searchParams.get("code");
      const tokenHash = searchParams.get("token_hash");
      const tokenType = searchParams.get("type") || "recovery";

      try {
        if (code) {
          await client.auth.exchangeCodeForSession(code);
        } else if (tokenHash) {
          await client.auth.verifyOtp({ token_hash: tokenHash, type: tokenType });
        }
      } catch (err) {
        showAuthAlert("resetAlert", ui().friendlyError(err, "This password reset link is invalid or has expired."), "error");
      }

      const session = await db().getSession();
      if (!session) {
        showAuthAlert("resetAlert", "Recovery session not found or expired. Please request a new password reset link from the login page.", "warning");
      }
    })();

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("resetAlert");

        const pwd = document.getElementById("newPassword")?.value || "";
        const confirm = document.getElementById("confirmNewPassword")?.value || "";

        if (pwd.length < 8) {
          showAuthAlert("resetAlert", "Password must be at least 8 characters long.", "error");
          return;
        }
        if (pwd !== confirm) {
          showAuthAlert("resetAlert", "Passwords do not match.", "error");
          return;
        }

        const orig = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[18px]">sync</span><span>Updating password...</span>`;

        try {
          const client = db().getClient();
          const { data: updateData, error } = await client.auth.updateUser({ password: pwd });
          if (error) throw error;

          const updatedUser = updateData?.user;
          let targetUrl = ui().pageUrl("login.html");
          if (updatedUser) {
            const prof = await ensureUserProfile(updatedUser, updatedUser.user_metadata || {});
            if (prof && !prof.is_suspended && !prof.deleted_at) {
              targetUrl = prof.is_admin ? ui().pageUrl("admin-dashboard.html") : getRedirectTarget(prof, "");
            }
          }

          try {
            sessionStorage.setItem("sn_flash_success", "Password updated successfully!");
          } catch {}

          showAuthAlert("resetAlert", "Password updated successfully! Redirecting...", "success");
          setTimeout(() => {
            window.location.href = targetUrl;
          }, 1200);
        } catch (err) {
          showAuthAlert("resetAlert", ui().friendlyError(err, "Unable to update password. Please request a fresh recovery link."), "error");
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = orig;
        }
      });
    }
  }

  // ---------------- DEDICATED ADMIN LOGIN PAGE (/admin/login) ----------------
  function initAdminLoginPage() {
    ui().showConfigNoticeIfNeeded();
    bindPasswordToggles();

    const form = document.getElementById("adminLoginForm");
    const emailInput = document.getElementById("adminEmail");
    const passwordInput = document.getElementById("adminPassword");
    const submitBtn = document.getElementById("adminLoginSubmitBtn");
    const loginStep = document.getElementById("admin-login-step");
    const forgotStep = document.getElementById("admin-forgot-step");
    const forgotLink = document.getElementById("adminForgotLink");
    const backBtn = document.getElementById("adminBackToLoginBtn");
    const forgotForm = document.getElementById("adminForgotForm");

    (async () => {
      if (!db().isConfigured()) return;
      const session = await db().getSession();
      if (session?.user) {
        const profile = await db().getCurrentProfile(true);
        if (profile?.is_admin && !profile.is_suspended && !profile.deleted_at) {
          window.location.href = ui().pageUrl("admin-dashboard.html");
          return;
        }
        if (profile && !profile.is_admin) {
          showAuthAlert(
            "adminLoginAlert",
            `Currently signed in as ${profile.email}, which does not have Administrator privileges. Sign in below with an authorized administrator account.`,
            "warning"
          );
        }
      }
    })();

    if (forgotLink) {
      forgotLink.addEventListener("click", (e) => {
        e.preventDefault();
        clearAuthAlert("adminLoginAlert");
        loginStep?.classList.add("hidden");
        forgotStep?.classList.remove("hidden");
        const forgotEmail = document.getElementById("adminForgotEmail");
        if (forgotEmail && emailInput?.value) forgotEmail.value = emailInput.value.trim();
      });
    }

    if (backBtn) {
      backBtn.addEventListener("click", () => {
        clearAuthAlert("adminLoginAlert");
        forgotStep?.classList.add("hidden");
        loginStep?.classList.remove("hidden");
      });
    }

    if (forgotForm) {
      forgotForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("adminLoginAlert");
        const email = (document.getElementById("adminForgotEmail")?.value || "").trim().toLowerCase();
        if (!isValidEmail(email)) {
          showAuthAlert("adminLoginAlert", "Please enter a valid administrator email address.", "error");
          return;
        }
        const btn = forgotForm.querySelector("button[type='submit']");
        const orig = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[18px]">sync</span><span>Sending reset link...</span>`;
        try {
          const client = db().getClient();
          const { error } = await client.auth.resetPasswordForEmail(email, {
            redirectTo: getAbsolutePageUrl("reset-password.html")
          });
          if (error) throw error;
          showAuthAlert("adminLoginAlert", `If ${email} is registered as an admin, a recovery link has been sent.`, "success");
        } catch (err) {
          showAuthAlert("adminLoginAlert", ui().friendlyError(err, "Unable to send password recovery email."), "error");
        } finally {
          btn.disabled = false;
          btn.innerHTML = orig;
        }
      });
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAuthAlert("adminLoginAlert");

        const email = (emailInput?.value || "").trim().toLowerCase();
        const password = passwordInput?.value || "";

        if (!isValidEmail(email)) {
          showAuthAlert("adminLoginAlert", "Please enter a valid administrator email address.", "error");
          return;
        }
        if (!password) {
          showAuthAlert("adminLoginAlert", "Please enter your password.", "error");
          return;
        }
        if (!db().isConfigured()) {
          showAuthAlert("adminLoginAlert", "Authentication service is temporarily unavailable.", "error");
          return;
        }

        const origHtml = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">sync</span><span>Verifying administrator access...</span>`;

        try {
          const client = db().getClient();
          const { data, error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          if (!data?.user) throw new Error("Unable to establish an administrator session.");

          const profile = await ensureUserProfile(data.user, data.user.user_metadata || {});
          if (!profile || !profile.is_admin || profile.is_suspended || profile.deleted_at) {
            await client.auth.signOut();
            db().clearProfileCache();
            showAuthAlert(
              "adminLoginAlert",
              "Access denied: This account does not have SKILLNEST Administrator privileges.",
              "error"
            );
            return;
          }

          try {
            sessionStorage.setItem("sn_flash_success", `Welcome back, ${profile.full_name}. Admin Console unlocked.`);
          } catch {}
          window.location.href = ui().pageUrl("admin-dashboard.html");
        } catch (err) {
          showAuthAlert("adminLoginAlert", ui().friendlyError(err, "Invalid administrator credentials."), "error");
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = origHtml;
        }
      });
    }
  }

  window.SkillnestAuth = {
    initLoginPage,
    initAdminLoginPage,
    initRegisterPage,
    initVerifyEmailPage,
    initResetPasswordPage
  };
})();
