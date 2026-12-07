/**
 * SKILLNEST (Student Skill & Service Management) — Common UI, Navigation, Security Guards & Helpers
 * Shared across all public, client, freelancer, and admin pages.
 */
(function initCommonModule() {
  function normalizeRole(role) {
    const r = String(role || "client").toLowerCase();
    if (r === "consultant") return "freelancer";
    if (r === "seeker") return "client";
    return r;
  }

  function isFreelancerRole(role) {
    const r = normalizeRole(role);
    return r === "freelancer" || r === "both";
  }

  function formatRoleLabel(role) {
    const r = normalizeRole(role);
    if (r === "freelancer") return "Freelancer";
    if (r === "both") return "Client & Freelancer";
    return "Client";
  }

  function isProfileComplete(profile) {
    return Boolean(
      profile &&
      String(profile.full_name || "").trim().length >= 2 &&
      String(profile.college || "").trim() !== "" &&
      String(profile.department || "").trim() !== "" &&
      String(profile.semester || "").trim() !== ""
    );
  }

  function consumeFlashMessage() {
    try {
      const successMsg = sessionStorage.getItem("sn_flash_success");
      if (successMsg) {
        sessionStorage.removeItem("sn_flash_success");
        setTimeout(() => showToast(successMsg, "success"), 150);
      }
      const infoMsg = sessionStorage.getItem("sn_flash_info");
      if (infoMsg) {
        sessionStorage.removeItem("sn_flash_info");
        setTimeout(() => showToast(infoMsg, "info"), 150);
      }
    } catch {}
  }

  // Forward auth callbacks if Supabase falls back to Site URL (e.g. index.html)
  function redirectAuthCallbackIfNeeded() {
    const path = window.location.pathname.replace(/\\/g, "/");
    if (
      path.endsWith("/verify-email.html") ||
      path.endsWith("/verify-email") ||
      path.endsWith("/reset-password.html") ||
      path.endsWith("/reset-password")
    ) {
      return false;
    }
    const search = window.location.search || "";
    const hash = window.location.hash || "";
    const hasAuthParams =
      /[?&](code|token_hash|error|error_code)=/i.test(search) ||
      /[#&](access_token|error|error_code)=/i.test(hash);

    if (!hasAuthParams) return false;

    const isRecovery = /[?&#]type=recovery/i.test(search + hash);
    const target = pageUrl(isRecovery ? "reset-password.html" : "verify-email.html");
    window.location.replace(`${target}${search}${hash}`);
    return true;
  }
  function isInPagesDir() {
    return window.location.pathname.replace(/\\/g, "/").includes("/pages/");
  }

  function isHttpServed() {
    return window.location.protocol === "http:" || window.location.protocol === "https:";
  }

  function pageUrl(filename) {
    if (isHttpServed()) {
      if (filename === "index.html") return "/index.html";
      if (filename === "admin-login.html") return "/admin/login";
      if (filename === "admin-dashboard.html") return "/admin";
      return `/pages/${filename}`;
    }
    if (filename === "index.html") {
      return isInPagesDir() ? "../index.html" : "index.html";
    }
    return isInPagesDir() ? filename : `pages/${filename}`;
  }

  function getRoleDashboardUrl(profile) {
    if (!profile) return pageUrl("student-dashboard.html");
    if (profile.is_admin) return pageUrl("admin-dashboard.html");
    const role = normalizeRole(profile.role_preference);
    if (role === "freelancer") return pageUrl("consultant-dashboard.html");
    return pageUrl("student-dashboard.html");
  }

  function safeRedirectUrl(rawRedirect) {
    if (!rawRedirect) return "";
    const trimmed = String(rawRedirect).trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.includes("\\")) return "";
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return "";
    if (trimmed.startsWith("/")) return trimmed;
    if (trimmed.startsWith("pages/") || trimmed === "index.html" || trimmed.startsWith("index.html?") || trimmed.startsWith("index.html#")) {
      return isHttpServed() ? `/${trimmed}` : trimmed;
    }
    if (/^[a-zA-Z0-9_-]+\.html(\?.*)?(#.*)?$/.test(trimmed)) {
      return pageUrl(trimmed.split("?")[0].split("#")[0]) + trimmed.slice(trimmed.indexOf(".html") + 5);
    }
    return "";
  }

  function storePendingRedirect(url) {
    const safe = safeRedirectUrl(url);
    if (!safe) return;
    try {
      sessionStorage.setItem("sn_pending_redirect", safe);
      localStorage.setItem("sn_pending_redirect", safe);
    } catch {}
  }

  function consumePendingRedirect() {
    try {
      const val = sessionStorage.getItem("sn_pending_redirect") || localStorage.getItem("sn_pending_redirect") || "";
      sessionStorage.removeItem("sn_pending_redirect");
      localStorage.removeItem("sn_pending_redirect");
      return safeRedirectUrl(val);
    } catch {
      return "";
    }
  }

  function buildLoginRedirectUrl(destinationUrl) {
    const target = safeRedirectUrl(destinationUrl) || destinationUrl;
    if (target) storePendingRedirect(target);
    return target
      ? `${pageUrl("login.html")}?redirect=${encodeURIComponent(target)}`
      : pageUrl("login.html");
  }

  let _cachedAuthState = null;

  async function resolveAuthSessionState(forceRefresh = false) {
    if (!window.SkillnestDB?.isConfigured()) return { session: null, profile: null };
    if (_cachedAuthState && !forceRefresh) return _cachedAuthState;
    const session = await window.SkillnestDB.getSession();
    let profile = null;
    if (session?.user) {
      profile = await window.SkillnestDB.getCurrentProfile();
    }
    _cachedAuthState = { session, profile };
    return _cachedAuthState;
  }

  function bindProtectedActions(rootEl = document) {
    resolveAuthSessionState().catch(() => {});

    rootEl.querySelectorAll("[data-require-auth]").forEach((el) => {
      if (el.dataset.authBound === "1") return;
      el.dataset.authBound = "1";

      el.addEventListener("click", async (e) => {
        if (!window.SkillnestDB?.isConfigured()) return;
        e.preventDefault();

        const mode = el.getAttribute("data-require-auth") || "route";
        const explicitHref = el.getAttribute("href") || el.dataset.authTarget || "";
        let fallbackDest = explicitHref;
        if (mode === "dashboard") fallbackDest = pageUrl("student-dashboard.html");
        else if (mode === "freelancer-register" || mode === "post-service") fallbackDest = pageUrl("consultant-dashboard.html");
        else if (mode === "create-project") fallbackDest = pageUrl("explore-consultants.html");

        try {
          const { session, profile } = await resolveAuthSessionState(false);

          if (!session?.user) {
            window.location.href = buildLoginRedirectUrl(fallbackDest);
            return;
          }

          if (profile && (profile.is_suspended || profile.deleted_at)) {
            showToast("Your account is deactivated or suspended. Contact support.", "error");
            await signOutUser();
            return;
          }

          if (mode === "dashboard") {
            window.location.href = getRoleDashboardUrl(profile);
            return;
          }

          const safeDest = safeRedirectUrl(explicitHref) || explicitHref || getRoleDashboardUrl(profile);
          window.location.href = safeDest;
        } catch {
          window.location.href = buildLoginRedirectUrl(fallbackDest);
        }
      });
    });
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getInitials(name) {
    const parts = String(name || "SN")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "SN";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function avatarHtml(profileOrName, avatarUrl, sizeClass = "w-10 h-10", roundedClass = "rounded-full") {
    const name = typeof profileOrName === "object" ? profileOrName?.full_name : profileOrName;
    const url = typeof profileOrName === "object" ? profileOrName?.avatar_url : avatarUrl;
    const initials = escapeHtml(getInitials(name));

    if (url && url.trim() !== "") {
      return `
        <div class="${sizeClass} ${roundedClass} overflow-hidden bg-primary-container text-on-primary flex items-center justify-center font-bold shrink-0 relative">
          <img src="${escapeHtml(url)}" alt="${escapeHtml(name || "Student")}" class="w-full h-full object-cover" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
          <span style="display:none;" class="w-full h-full items-center justify-center font-label-md text-xs font-bold">${initials}</span>
        </div>
      `;
    }
    return `
      <div class="${sizeClass} ${roundedClass} bg-primary-container text-on-primary flex items-center justify-center font-label-md font-bold shrink-0 select-none">
        ${initials}
      </div>
    `;
  }

  function formatDate(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function formatDateTime(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
    return d.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }

  function timeAgo(dateStr) {
    if (!dateStr) return "";
    const diffMs = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return formatDate(dateStr);
  }

  function statusBadgeHtml(status) {
    const s = String(status || "pending").toLowerCase();
    const map = {
      pending: {
        cls: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
        dot: "bg-tertiary animate-pulse",
        label: "Pending"
      },
      accepted: {
        cls: "bg-secondary-container text-on-secondary-container",
        dot: "bg-primary",
        label: "Accepted"
      },
      completed: {
        cls: "bg-primary-container text-on-primary",
        dot: "bg-primary-fixed",
        label: "Completed"
      },
      rejected: {
        cls: "bg-error-container text-on-error-container",
        dot: "bg-error",
        label: "Declined"
      },
      cancelled: {
        cls: "bg-surface-container-high text-on-surface-variant",
        dot: "bg-outline",
        label: "Cancelled"
      }
    };
    const cfg = map[s] || map.pending;
    return `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full ${cfg.cls} font-label-sm text-label-sm font-semibold">
        <span class="w-2 h-2 rounded-full ${cfg.dot}"></span>
        ${cfg.label}
      </span>
    `;
  }

  // Toast notification system (reuses or injects a floating toast container)
  function showToast(message, variant = "info") {
    let container = document.getElementById("sn-toast-root");
    if (!container) {
      container = document.createElement("div");
      container.id = "sn-toast-root";
      container.className = "fixed bottom-5 right-5 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100%-2.5rem)] pointer-events-none";
      document.body.appendChild(container);
    }

    const styles = {
      success: { bg: "bg-primary text-on-primary", icon: "check_circle" },
      error: { bg: "bg-error text-on-error", icon: "error" },
      warning: { bg: "bg-tertiary text-on-tertiary", icon: "warning" },
      info: { bg: "bg-inverse-surface text-inverse-on-surface", icon: "info" }
    };
    const cfg = styles[variant] || styles.info;

    const toast = document.createElement("div");
    toast.className = `sn-toast pointer-events-auto ${cfg.bg} px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 sn-fade-in`;
    toast.innerHTML = `
      <span class="material-symbols-outlined text-[20px] shrink-0">${cfg.icon}</span>
      <span class="font-body-sm text-body-sm font-medium flex-1">${escapeHtml(message)}</span>
      <button type="button" class="opacity-75 hover:opacity-100 shrink-0" aria-label="Dismiss notification">
        <span class="material-symbols-outlined text-[18px]">close</span>
      </button>
    `;
    toast.querySelector("button").addEventListener("click", () => toast.remove());
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(8px)";
      setTimeout(() => toast.remove(), 260);
    }, 4200);
  }

  // Confirmation modal (Promise<boolean>)
  function confirmAction({ title, message, confirmText = "Confirm", cancelText = "Cancel", danger = false }) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "fixed inset-0 z-[110] bg-[#173F35]/45 backdrop-blur-sm flex items-center justify-center p-4";
      overlay.innerHTML = `
        <div class="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 flex flex-col gap-4 sn-fade-in">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl ${danger ? "bg-error-container text-error" : "bg-secondary-container text-primary"} flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-[22px]">${danger ? "warning" : "help"}</span>
            </div>
            <div>
              <h3 class="font-headline-sm text-headline-sm font-bold text-on-surface">${escapeHtml(title)}</h3>
              <p class="font-body-sm text-body-sm text-on-surface-variant mt-1 leading-relaxed">${escapeHtml(message)}</p>
            </div>
          </div>
          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" data-action="cancel" class="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-semibold transition-colors">${escapeHtml(cancelText)}</button>
            <button type="button" data-action="confirm" class="px-4 py-2 rounded-lg ${danger ? "bg-error hover:bg-on-error-container text-on-error" : "bg-primary hover:bg-primary-container text-on-primary"} font-label-md text-label-md font-semibold transition-colors shadow-sm">${escapeHtml(confirmText)}</button>
          </div>
        </div>
      `;

      const close = (result) => {
        overlay.remove();
        resolve(result);
      };

      overlay.querySelector('[data-action="cancel"]').addEventListener("click", () => close(false));
      overlay.querySelector('[data-action="confirm"]').addEventListener("click", () => close(true));
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) close(false);
      });
      document.body.appendChild(overlay);
    });
  }

  // Convert raw backend/database/auth errors into clean SKILLNEST product messages
  function friendlyError(err, fallback = "Something went wrong. Please try again.") {
    const raw = String(err?.message || err || "").trim();
    const msg = raw.toLowerCase();
    if (!raw) return fallback;
    if (msg.includes("email not confirmed") || msg.includes("email_not_confirmed")) {
      return "Please verify your email using the verification link sent to your inbox before signing in.";
    }
    if (msg.includes("invalid login credentials")) {
      return "Invalid email or password. Please check your credentials and try again.";
    }
    if (msg.includes("already confirmed") || msg.includes("already verified")) {
      return "This email address is already verified. You can sign in directly.";
    }
    if (msg.includes("user already registered") || msg.includes("already been registered")) {
      return "An account with this email already exists. Please sign in or request a verification email.";
    }
    if (msg.includes("token has expired") || msg.includes("otp_expired") || msg.includes("expired")) {
      return "This verification link has expired. Please request a new verification email.";
    }
    if (msg.includes("code verifier") || msg.includes("pkce")) {
      return "Verification link was opened in a different browser or expired. Please sign in or request a new verification email.";
    }
    if (msg.includes("invalid") && (msg.includes("otp") || msg.includes("token") || msg.includes("grant"))) {
      return "This verification link is invalid or has already been used. Please sign in or request a new link.";
    }
    if (msg.includes("rate limit") || msg.includes("security purposes") || msg.includes("too many requests") || msg.includes("over_email_send_rate_limit")) {
      return "Please wait a moment before requesting another verification email.";
    }
    if (msg.includes("password should be at least") || msg.includes("weak_password")) {
      return "Password must be at least 8 characters long.";
    }
    if (msg.includes("row-level security") || msg.includes("permission denied") || msg.includes("not authorized")) {
      return "You don't have permission to perform this action.";
    }
    if (msg.includes("duplicate key") || msg.includes("already exists") || msg.includes("unique constraint")) {
      return "This record already exists.";
    }
    if (msg.includes("yourself")) {
      return "You cannot submit a service request to yourself.";
    }
    if (msg.includes("network") || msg.includes("failed to fetch")) {
      return "Unable to connect right now. Please check your internet connection and try again.";
    }
    if (msg.includes("supabase") || msg.includes("postgres") || msg.includes("sql") || msg.includes("jwt")) {
      return fallback;
    }
    return raw;
  }

  // Log developer hint silently without exposing backend details in public UI
  function showConfigNoticeIfNeeded() {
    if (window.SkillnestDB?.isConfigured()) return;
    console.info("[SKILLNEST] Service configuration pending: set URL and public key in js/config.js.");
  }

  // Mobile sidebar drawer wiring for dashboard & admin pages
  function initSidebarToggle() {
    const sidebar = document.querySelector("aside");
    const toggleBtn = document.getElementById("mobile-menu-btn");
    if (!sidebar || !toggleBtn) return;

    let backdrop = document.getElementById("sn-sidebar-backdrop");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "sn-sidebar-backdrop";
      backdrop.className = "sn-sidebar-backdrop lg:hidden";
      document.body.appendChild(backdrop);
    }

    const open = () => {
      sidebar.classList.add("sn-sidebar-open");
      backdrop.classList.add("sn-backdrop-open");
    };
    const close = () => {
      sidebar.classList.remove("sn-sidebar-open");
      backdrop.classList.remove("sn-backdrop-open");
    };

    toggleBtn.addEventListener("click", () => {
      if (sidebar.classList.contains("sn-sidebar-open")) close();
      else open();
    });
    backdrop.addEventListener("click", close);
    sidebar.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        if (window.innerWidth < 1024) close();
      });
    });
  }

  // Public header mobile menu toggle
  function initPublicNav() {
    if (redirectAuthCallbackIfNeeded()) return;
    consumeFlashMessage();

    const btn = document.getElementById("public-mobile-menu-btn");
    const menu = document.getElementById("public-mobile-menu");
    if (!btn || !menu) return;
    btn.addEventListener("click", () => {
      menu.classList.toggle("hidden");
    });
  }

  // Hydrate Dashboard Header & Sidebar with authenticated user's real info & unread notifications
  async function initDashboardShell(options = {}) {
    const { requireAuthentication = true, requireAdminRole = false } = options;

    if (redirectAuthCallbackIfNeeded()) return null;
    consumeFlashMessage();
    showConfigNoticeIfNeeded();
    initSidebarToggle();

    // Wire header search bar (press Enter or '/')
    const headerSearch = document.getElementById("header-global-search");
    if (headerSearch) {
      document.addEventListener("keydown", (e) => {
        if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
          e.preventDefault();
          headerSearch.focus();
        }
      });
      headerSearch.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && headerSearch.value.trim()) {
          window.location.href = `${pageUrl("explore-consultants.html")}?q=${encodeURIComponent(headerSearch.value.trim())}`;
        }
      });
    }

    // Wire notification bell button
    const notifBtn = document.getElementById("header-notifications-btn");
    if (notifBtn) {
      notifBtn.addEventListener("click", () => {
        window.location.href = pageUrl("notifications.html");
      });
    }

    // Wire mode switcher buttons in dashboard header
    const studentModeBtn = document.getElementById("mode-btn-student");
    const consultantModeBtn = document.getElementById("mode-btn-consultant");
    if (studentModeBtn) {
      studentModeBtn.addEventListener("click", () => {
        window.location.href = pageUrl("student-dashboard.html");
      });
    }
    if (consultantModeBtn) {
      consultantModeBtn.addEventListener("click", () => {
        window.location.href = pageUrl("consultant-dashboard.html");
      });
    }

    // Wire user menu dropdown & logout
    const userMenuBtn = document.getElementById("header-user-menu-btn");
    const userDropdown = document.getElementById("header-user-dropdown");
    if (userMenuBtn && userDropdown) {
      userMenuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        userDropdown.classList.toggle("hidden");
      });
      document.addEventListener("click", () => userDropdown.classList.add("hidden"));
    }

    document.querySelectorAll("[data-action='logout']").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.preventDefault();
        await signOutUser();
      });
    });

    // Bind auth state changes so expired/signed-out sessions immediately protect private pages
    const client = window.SkillnestDB.getClient();
    const authLoginUrl = requireAdminRole ? pageUrl("admin-login.html") : pageUrl("login.html");

    if (client && requireAuthentication) {
      client.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") {
          _cachedAuthState = null;
          window.SkillnestDB.clearProfileCache();
          window.location.href = authLoginUrl;
        }
      });
    }

    // If configuration is not set yet, redirect protected pages to login or show guest state cleanly
    if (!window.SkillnestDB.isConfigured()) {
      if (requireAuthentication) {
        updateShellUserUI(null);
      }
      return null;
    }

    const session = await window.SkillnestDB.getSession();
    if (!session) {
      if (requireAuthentication) {
        const next = encodeURIComponent(window.location.pathname + window.location.search);
        storePendingRedirect(window.location.pathname + window.location.search);
        window.location.href = `${authLoginUrl}?redirect=${next}`;
        return null;
      }
      updateShellUserUI(null);
      return null;
    }

    const profile = await window.SkillnestDB.getCurrentProfile(true);
    if (!profile) {
      if (requireAuthentication) {
        window.location.href = authLoginUrl;
      }
      return null;
    }

    if (profile.is_suspended || profile.deleted_at) {
      showToast("Your account is currently suspended or deactivated. Contact SKILLNEST Admin.", "error");
      await signOutUser();
      return null;
    }

    if (requireAdminRole && !profile.is_admin) {
      showToast("Access denied: Administrator privileges required.", "error");
      window.location.href = `${pageUrl("admin-login.html")}?denied=1`;
      return null;
    }

    updateShellUserUI(profile);
    renderMobileBottomNav(profile, requireAdminRole);
    await refreshShellBadges(profile);

    // Update live connection status indicator in footer
    const statusDot = document.getElementById("footer-db-status");
    if (statusDot) {
      statusDot.textContent = "SKILLNEST Marketplace Live";
    }

    return profile;
  }

  // Reusable role-aware mobile bottom navigation bar (< 1024px)
  function renderMobileBottomNav(profile, isAdminConsole = false) {
    if (!document.querySelector("aside.sn-sidebar") && !isAdminConsole) return;
    if (document.getElementById("sn-mobile-bottom-nav")) return;

    const cleanPath = window.location.pathname.replace(/\\/g, "/");
    const isConsultantView = cleanPath.endsWith("/consultant-dashboard.html") || cleanPath.endsWith("/freelancer-dashboard");
    const isAdminView = isAdminConsole || cleanPath.endsWith("/admin-dashboard.html") || cleanPath === "/admin" || cleanPath === "/admin/";

    let items = [];
    if (isAdminView) {
      items = [
        { section: "overview", icon: "space_dashboard", label: "Overview" },
        { section: "users", icon: "group", label: "Users" },
        { section: "freelancers", icon: "work", label: "Talent" },
        { section: "boosts", icon: "bolt", label: "Boosts" },
        { section: "projects", icon: "assignment", label: "Projects" }
      ];
    } else if (isConsultantView) {
      items = [
        { href: pageUrl("consultant-dashboard.html"), icon: "work", label: "Workspace", active: true },
        { href: pageUrl("explore-consultants.html"), icon: "manage_search", label: "Directory" },
        { href: pageUrl("student-dashboard.html"), icon: "person_search", label: "Client View" },
        { href: pageUrl("notifications.html"), icon: "notifications", label: "Alerts" },
        { href: pageUrl("profile-settings.html"), icon: "settings", label: "Settings" }
      ];
    } else {
      items = [
        { href: pageUrl("student-dashboard.html"), icon: "dashboard", label: "Home", active: cleanPath.endsWith("/student-dashboard.html") || cleanPath.endsWith("/dashboard") || cleanPath.endsWith("/client-dashboard") },
        { href: pageUrl("explore-consultants.html"), icon: "search", label: "Explore", active: cleanPath.endsWith("/explore-consultants.html") || cleanPath.endsWith("/explore") || cleanPath.endsWith("/find-freelancers") },
        { href: pageUrl("my-requests.html"), icon: "mark_email_unread", label: "Requests", active: cleanPath.endsWith("/my-requests.html") || cleanPath.endsWith("/my-requests") || cleanPath.endsWith("/my-projects") },
        { href: pageUrl("notifications.html"), icon: "notifications", label: "Alerts", active: cleanPath.endsWith("/notifications.html") || cleanPath.endsWith("/notifications") },
        { href: pageUrl("profile-settings.html"), icon: "settings", label: "Settings", active: cleanPath.endsWith("/profile-settings.html") || cleanPath.endsWith("/settings") || cleanPath.endsWith("/profile") }
      ];
    }

    const nav = document.createElement("nav");
    nav.id = "sn-mobile-bottom-nav";
    nav.setAttribute("aria-label", "Mobile quick navigation");
    nav.className = `sn-mobile-bottom-nav lg:hidden${isAdminView ? " sn-bottom-nav-dark" : ""}`;

    nav.innerHTML = items
      .map((item) => {
        if (item.section) {
          return `
            <button type="button" data-mobile-admin-sec="${item.section}" class="sn-mobile-bottom-nav-item${item.section === "overview" ? " is-active" : ""}">
              <span class="material-symbols-outlined text-[20px]">${item.icon}</span>
              <span>${item.label}</span>
            </button>
          `;
        }
        return `
          <a href="${item.href}" class="sn-mobile-bottom-nav-item${item.active ? " is-active" : ""}">
            <span class="material-symbols-outlined text-[20px]">${item.icon}</span>
            <span>${item.label}</span>
          </a>
        `;
      })
      .join("");

    document.body.classList.add("sn-has-bottom-nav");
    document.body.appendChild(nav);

    if (isAdminView) {
      nav.querySelectorAll("[data-mobile-admin-sec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const sec = btn.getAttribute("data-mobile-admin-sec");
          nav.querySelectorAll(".sn-mobile-bottom-nav-item").forEach((el) => el.classList.remove("is-active"));
          btn.classList.add("is-active");
          document.querySelector(`[data-admin-section="${sec}"]`)?.click();
        });
      });
    }
  }

  function updateShellUserUI(profile) {
    const nameEl = document.getElementById("header-user-name");
    const metaEl = document.getElementById("header-user-meta");
    const avatarWrap = document.getElementById("header-user-avatar");
    const adminNavLink = document.getElementById("nav-admin-console");

    if (!profile) {
      if (nameEl) nameEl.textContent = "Guest";
      if (metaEl) metaEl.textContent = "Sign In Required";
      if (adminNavLink) adminNavLink.classList.add("hidden");
      return;
    }

    if (nameEl) nameEl.textContent = profile.full_name;
    if (metaEl) {
      const dept = profile.department || "Student";
      const sem = profile.semester ? ` • ${profile.semester}` : "";
      metaEl.textContent = `${dept}${sem}`;
    }
    if (avatarWrap) {
      avatarWrap.innerHTML = avatarHtml(profile, profile.avatar_url, "w-8 h-8", "rounded-full");
    }

    // Only show Admin Console link to real admins
    if (adminNavLink) {
      if (profile.is_admin) {
        adminNavLink.classList.remove("hidden");
      } else {
        adminNavLink.classList.add("hidden");
      }
    }
  }

  async function refreshShellBadges(profile) {
    const client = window.SkillnestDB.getClient();
    if (!client || !profile) return;

    try {
      // Unread notifications count
      const { count: unreadCount } = await client
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("user_id", profile.id)
        .eq("is_read", false);

      const badge = document.getElementById("header-notif-badge");
      if (badge) {
        if (unreadCount && unreadCount > 0) {
          badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
          badge.classList.remove("hidden");
        } else {
          badge.classList.add("hidden");
        }
      }

      // Pending outgoing requests badge in sidebar
      const { count: pendingReqCount } = await client
        .from("consultation_requests")
        .select("*", { count: "exact", head: true })
        .eq("student_id", profile.id)
        .eq("status", "pending");

      const reqBadge = document.getElementById("sidebar-pending-badge");
      if (reqBadge) {
        if (pendingReqCount && pendingReqCount > 0) {
          reqBadge.textContent = `${pendingReqCount} Pending`;
          reqBadge.classList.remove("hidden");
        } else {
          reqBadge.classList.add("hidden");
        }
      }
    } catch (err) {
      console.warn("Could not refresh badges:", err.message);
    }
  }

  async function signOutUser() {
    const client = window.SkillnestDB.getClient();
    if (client) {
      await client.auth.signOut();
    }
    _cachedAuthState = null;
    window.SkillnestDB.clearProfileCache();
    try {
      sessionStorage.removeItem("sn_pending_otp_email");
      sessionStorage.removeItem("sn_pending_reg_data");
      sessionStorage.removeItem("sn_pending_verify_email");
      sessionStorage.removeItem("sn_flash_success");
      sessionStorage.removeItem("sn_flash_info");
      sessionStorage.removeItem("sn_pending_redirect");
      localStorage.removeItem("sn_pending_redirect");
    } catch {}
    window.location.href = pageUrl("index.html");
  }

  window.SkillnestUI = {
    pageUrl,
    getRoleDashboardUrl,
    safeRedirectUrl,
    storePendingRedirect,
    consumePendingRedirect,
    buildLoginRedirectUrl,
    resolveAuthSessionState,
    bindProtectedActions,
    escapeHtml,
    friendlyError,
    getInitials,
    avatarHtml,
    formatDate,
    formatDateTime,
    timeAgo,
    statusBadgeHtml,
    normalizeRole,
    isFreelancerRole,
    formatRoleLabel,
    isProfileComplete,
    redirectAuthCallbackIfNeeded,
    consumeFlashMessage,
    showToast,
    confirmAction,
    showConfigNoticeIfNeeded,
    initPublicNav,
    initDashboardShell,
    refreshShellBadges,
    signOutUser
  };
})();

