/**
 * SKILLNEST (Student Skill & Service Management) — Admin Management Console
 * Complete live PostgreSQL / Supabase administration across users, freelancers,
 * clients, services, projects, categories, reviews, boosts, moderation, notifications,
 * analytics, settings, and admin security.
 */
(function initAdminModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let currentAdmin = null;
  let currentSection = "overview";
  let globalSearchQuery = "";
  let schemaNeeds004Migration = false;

  const state = {
    profiles: [],
    consultants: [],
    consultantSkills: [],
    skills: [],
    requests: [],
    consultations: [],
    reviews: [],
    boosts: [],
    auditLogs: [],
    notifications: [],
    settings: {
      emergency_pause: { enabled: false, reason: "" },
      require_faculty_cosign: { enabled: false },
      archive_snippets: { enabled: true },
      featured_limit: { limit: 6 }
    }
  };

  const SECTION_META = {
    overview: { title: "Overview", subtitle: "Real-time SKILLNEST marketplace metrics, activity charts & quick controls" },
    analytics: { title: "Analytics", subtitle: "Live growth trends, category demand, completion rates & CSV reporting" },
    users: { title: "Users Directory", subtitle: "Inspect accounts, edit permitted user fields, suspend/reactivate or archive" },
    freelancers: { title: "Freelancers Management", subtitle: "Approve student freelancers, edit profiles, feature or grant boosts" },
    clients: { title: "Clients Management", subtitle: "Track client hiring activity, project briefs & account standing" },
    boosts: { title: "Featured & Boosted Users", subtitle: "Promote freelancers with timed boosts & featured marketplace visibility" },
    services: { title: "Services Moderation", subtitle: "Inspect, feature, flag or remove published freelancer service listings" },
    projects: { title: "Projects Oversight", subtitle: "Audit client-freelancer requests, statuses, flags & marketplace visibility" },
    categories: { title: "Service Categories & Skills", subtitle: "Create, edit, activate or remove marketplace skill categories" },
    reviews: { title: "Reviews Moderation", subtitle: "Review submitted ratings, investigate reports & remove policy violations" },
    moderation: { title: "Reports & Audit Logs", subtitle: "Moderation queue for flagged activity & immutable admin action timeline" },
    notifications: { title: "Platform Notifications", subtitle: "Send official SKILLNEST announcements to members or inspect alerts" },
    settings: { title: "Platform Settings", subtitle: "Marketplace governance controls, featured limits & system policies" },
    profile: { title: "Admin Profile & Security", subtitle: "Manage administrator session details and change your account password" }
  };

  function isBoostLive(c) {
    if (!c || !c.is_boosted) return false;
    const now = Date.now();
    if (c.boost_starts_at && new Date(c.boost_starts_at).getTime() > now) return false;
    if (c.boost_expires_at && new Date(c.boost_expires_at).getTime() <= now) return false;
    return true;
  }

  function formatBoostRemaining(expiresAt) {
    if (!expiresAt) return "No Expiry";
    const diff = new Date(expiresAt).getTime() - Date.now();
    if (diff <= 0) return "Expired";
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(hours / 24);
    if (days >= 1) return `${days}d ${hours % 24}h left`;
    const mins = Math.max(1, Math.floor((diff % 3600000) / 60000));
    return `${hours}h ${mins}m left`;
  }

  function isMissingSchemaError(err) {
    const code = String(err?.code || "");
    const msg = String(err?.message || "").toLowerCase();
    return (
      code === "42703" ||
      code === "42P01" ||
      code === "PGRST204" ||
      code === "PGRST205" ||
      msg.includes("does not exist") ||
      msg.includes("could not find")
    );
  }

  async function initAdminPage() {
    currentAdmin = await ui().initDashboardShell({
      requireAuthentication: true,
      requireAdminRole: true
    });
    if (!currentAdmin) return;

    bindShellControls();
    await loadAllAdminData();
    renderCurrentSection();
  }

  function bindShellControls() {
    document.querySelectorAll("[data-admin-section]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        switchSection(link.getAttribute("data-admin-section"));
        // Close mobile drawer if open
        document.querySelector("aside")?.classList.remove("sn-sidebar-open");
        document.getElementById("sn-sidebar-backdrop")?.classList.remove("sn-backdrop-open");
      });
    });

    document.querySelectorAll("[data-jump-section]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSection(btn.getAttribute("data-jump-section"));
        document.getElementById("header-user-dropdown")?.classList.add("hidden");
      });
    });

    const refreshBtn = document.getElementById("admin-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        const icon = refreshBtn.querySelector(".material-symbols-outlined");
        icon?.classList.add("animate-spin");
        await loadAllAdminData();
        renderCurrentSection();
        icon?.classList.remove("animate-spin");
        ui().showToast("Live marketplace data refreshed.", "success");
      });
    }

    const searchInput = document.getElementById("admin-global-search");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        globalSearchQuery = searchInput.value.trim().toLowerCase();
        renderCurrentSection();
      });
    }

    const modalRoot = document.getElementById("admin-modal-root");
    if (modalRoot) {
      modalRoot.addEventListener("click", (e) => {
        if (e.target === modalRoot) closeModal();
      });
    }
  }

  function switchSection(section) {
    if (!SECTION_META[section]) section = "overview";
    currentSection = section;

    document.querySelectorAll("[data-admin-section]").forEach((el) => {
      const active = el.getAttribute("data-admin-section") === section;
      el.className = active
        ? "admin-nav-link flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white shadow-sm transition-colors"
        : "admin-nav-link flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors";
    });

    const titleEl = document.getElementById("admin-page-title");
    const subEl = document.getElementById("admin-page-subtitle");
    if (titleEl) titleEl.textContent = SECTION_META[section].title;
    if (subEl) subEl.textContent = SECTION_META[section].subtitle;

    renderCurrentSection();
  }

  async function loadAllAdminData() {
    const client = db().getClient();
    if (!client) return;
    schemaNeeds004Migration = false;

    try {
      const [
        profRes,
        consRes,
        skillsRes,
        reqRes,
        sessionRes,
        revRes,
        settRes,
        consSkillsRes,
        boostsRes,
        logsRes,
        notifRes
      ] = await Promise.all([
        client.from("profiles").select("*").order("created_at", { ascending: false }),
        client.from("consultant_profiles").select("*, profiles!consultant_profiles_user_id_fkey(id, full_name, email, department, semester, college, avatar_url, is_suspended, is_verified, deleted_at)").order("created_at", { ascending: false }),
        client.from("skills").select("*").order("category").order("skill_name"),
        client.from("consultation_requests").select("*").order("created_at", { ascending: false }),
        client.from("consultations").select("*").order("created_at", { ascending: false }),
        client.from("reviews").select("*").order("created_at", { ascending: false }),
        client.from("platform_settings").select("*"),
        client.from("consultant_skills").select("*, skills(skill_name, category), consultant_profiles(id, user_id, headline, is_active, approval_status)").order("created_at", { ascending: false }),
        client.from("freelancer_boosts").select("*").order("created_at", { ascending: false }).limit(100),
        client.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(120),
        client.from("notifications").select("*").order("created_at", { ascending: false }).limit(80)
      ]);

      state.profiles = profRes.data || [];
      state.skills = skillsRes.data || [];
      state.requests = reqRes.data || [];
      state.consultations = sessionRes.data || [];
      state.reviews = revRes.data || [];
      state.consultantSkills = consSkillsRes.data || [];
      state.notifications = notifRes.data || [];

      if (consRes.error && isMissingSchemaError(consRes.error)) {
        schemaNeeds004Migration = true;
        const fallback = await client.from("consultant_profiles").select("*").order("created_at", { ascending: false });
        state.consultants = fallback.data || [];
      } else if (consRes.error) {
        // Fallback join without explicit FK name if needed
        const fallback = await client.from("consultant_profiles").select("*").order("created_at", { ascending: false });
        state.consultants = fallback.data || [];
      } else {
        state.consultants = consRes.data || [];
      }

      // Attach profile lookup to consultants & enrich counts
      const profileById = {};
      state.profiles.forEach((p) => { profileById[p.id] = p; });
      state.consultants = state.consultants.map((c) => ({
        ...c,
        profile: c.profiles || profileById[c.user_id] || {}
      }));

      if (boostsRes.error && isMissingSchemaError(boostsRes.error)) {
        schemaNeeds004Migration = true;
        state.boosts = [];
      } else {
        state.boosts = boostsRes.data || [];
      }

      if (logsRes.error && isMissingSchemaError(logsRes.error)) {
        schemaNeeds004Migration = true;
        state.auditLogs = [];
      } else {
        state.auditLogs = logsRes.data || [];
      }

      (settRes.data || []).forEach((row) => {
        if (row.key) state.settings[row.key] = row.value;
      });

      updateSidebarBadges();
    } catch (err) {
      ui().showToast(ui().friendlyError(err, "Unable to load full admin data."), "error");
    }
  }

  function updateSidebarBadges() {
    const activeUsers = state.profiles.filter((p) => !p.deleted_at).length;
    const pendingApprovals = state.consultants.filter((c) => c.approval_status === "pending").length;
    const flaggedProjects = state.requests.filter((r) => r.is_flagged).length;
    const liveBoosts = state.consultants.filter((c) => isBoostLive(c) || c.is_featured).length;

    const uBadge = document.getElementById("badge-users-count");
    if (uBadge) uBadge.textContent = String(activeUsers);

    const pBadge = document.getElementById("badge-pending-approvals");
    if (pBadge) {
      pBadge.textContent = String(pendingApprovals);
      pBadge.classList.toggle("hidden", pendingApprovals === 0);
    }

    const fBadge = document.getElementById("badge-flagged-projects");
    if (fBadge) {
      fBadge.textContent = String(flaggedProjects);
      fBadge.classList.toggle("hidden", flaggedProjects === 0);
    }

    const bBadge = document.getElementById("badge-boosts-count");
    if (bBadge) bBadge.textContent = String(liveBoosts);
  }

  async function logAudit(action, targetType, targetId, details = {}) {
    const client = db().getClient();
    if (!client || !currentAdmin) return;
    try {
      await client.from("admin_audit_logs").insert({
        admin_id: currentAdmin.id,
        admin_email: currentAdmin.email || "",
        action,
        target_type: targetType,
        target_id: String(targetId || ""),
        details
      });
    } catch {
      // Silently ignore if migration 004 audit table isn't created yet
    }
  }

  function openModal(htmlContent) {
    const root = document.getElementById("admin-modal-root");
    const card = document.getElementById("admin-modal-card");
    if (!root || !card) return;
    card.innerHTML = htmlContent;
    root.classList.remove("hidden");
    card.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", closeModal);
    });
  }

  function closeModal() {
    document.getElementById("admin-modal-root")?.classList.add("hidden");
  }

  function getProfileMap() {
    const map = {};
    state.profiles.forEach((p) => { map[p.id] = p; });
    return map;
  }

  function getConsultantMap() {
    const map = {};
    state.consultants.forEach((c) => { map[c.id] = c; });
    return map;
  }

  function filterByGlobalSearch(text) {
    if (!globalSearchQuery) return true;
    return String(text || "").toLowerCase().includes(globalSearchQuery);
  }

  function migrationBannerHtml() {
    if (!schemaNeeds004Migration) return "";
    return `
      <div class="rounded-2xl bg-amber-50 border border-amber-200 px-5 py-3.5 flex items-start gap-3 text-amber-900 text-xs">
        <span class="material-symbols-outlined text-amber-600 text-[20px] shrink-0 mt-0.5">warning</span>
        <div>
          <p class="font-bold">Migration 004 Recommended for Full Boost &amp; Audit History</p>
          <p class="text-amber-800 mt-0.5">Run <code class="bg-amber-100 px-1.5 py-0.5 rounded font-mono">database/migrations/004_admin_boosts_moderation.sql</code> in Supabase SQL Editor to enable timed freelancer boosts, service moderation statuses, and admin audit logs.</p>
        </div>
      </div>
    `;
  }

  function renderCurrentSection() {
    const root = document.getElementById("admin-main-content");
    if (!root) return;

    const handlers = {
      overview: renderOverview,
      analytics: renderAnalytics,
      users: renderUsers,
      freelancers: renderFreelancers,
      clients: renderClients,
      boosts: renderBoosts,
      services: renderServices,
      projects: renderProjects,
      categories: renderCategories,
      reviews: renderReviews,
      moderation: renderModeration,
      notifications: renderNotifications,
      settings: renderSettings,
      profile: renderAdminProfile
    };

    const fn = handlers[currentSection] || renderOverview;
    fn(root);
  }

  // ---------------- 1. OVERVIEW (KPIs + CHARTS + RECENT LISTS) ----------------
  function buildMonthlyActivitySeries() {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleString("en-US", { month: "short" });
      months.push({ key, label, users: 0, projects: 0 });
    }
    const monthMap = {};
    months.forEach((m) => { monthMap[m.key] = m; });

    state.profiles.forEach((p) => {
      const key = String(p.created_at || "").slice(0, 7);
      if (monthMap[key]) monthMap[key].users += 1;
    });
    state.requests.forEach((r) => {
      const key = String(r.created_at || "").slice(0, 7);
      if (monthMap[key]) monthMap[key].projects += 1;
    });
    return months;
  }

  function renderOverview(root) {
    const activeProfiles = state.profiles.filter((p) => !p.deleted_at);
    const totalUsers = activeProfiles.length;
    const freelancersCount = state.consultants.length;
    const clientsCount = activeProfiles.filter((p) => {
      const r = ui().normalizeRole(p.role_preference);
      return r === "client" || r === "both";
    }).length;
    const servicesCount = state.consultantSkills.filter((s) => s.moderation_status !== "removed").length;
    const totalProjects = state.requests.length;
    const activeProjects = state.requests.filter((r) => r.status === "pending" || r.status === "accepted").length;
    const pendingApprovals = state.consultants.filter((c) => c.approval_status === "pending").length;
    const liveBoosted = state.consultants.filter((c) => isBoostLive(c)).length;

    const kpis = [
      { label: "Total Users", value: totalUsers, icon: "group", color: "bg-blue-50 text-blue-600", jump: "users" },
      { label: "Freelancers", value: freelancersCount, icon: "work", color: "bg-indigo-50 text-indigo-600", jump: "freelancers" },
      { label: "Clients", value: clientsCount, icon: "person_search", color: "bg-cyan-50 text-cyan-700", jump: "clients" },
      { label: "Published Services", value: servicesCount, icon: "design_services", color: "bg-emerald-50 text-emerald-600", jump: "services" },
      { label: "Total Projects", value: totalProjects, icon: "assignment", color: "bg-slate-100 text-slate-700", jump: "projects" },
      { label: "Active Projects", value: activeProjects, icon: "pending_actions", color: "bg-violet-50 text-violet-600", jump: "projects" },
      { label: "Pending Approvals", value: pendingApprovals, icon: "verified_user", color: "bg-amber-50 text-amber-600", jump: "freelancers" },
      { label: "Boosted Freelancers", value: liveBoosted, icon: "bolt", color: "bg-orange-50 text-orange-600", jump: "boosts" }
    ];

    const series = buildMonthlyActivitySeries();
    const maxVal = Math.max(1, ...series.map((s) => Math.max(s.users, s.projects)));

    // Role distribution
    const roleCounts = { Client: 0, Freelancer: 0, Both: 0, Admin: 0 };
    activeProfiles.forEach((p) => {
      if (p.is_admin) roleCounts.Admin += 1;
      const r = ui().normalizeRole(p.role_preference);
      if (r === "freelancer") roleCounts.Freelancer += 1;
      else if (r === "both") roleCounts.Both += 1;
      else roleCounts.Client += 1;
    });

    // Status breakdown
    const reqCounts = { pending: 0, accepted: 0, completed: 0, rejected: 0, cancelled: 0 };
    state.requests.forEach((r) => {
      if (reqCounts[r.status] !== undefined) reqCounts[r.status] += 1;
    });

    const profileMap = getProfileMap();
    const consMap = getConsultantMap();

    root.innerHTML = `
      ${migrationBannerHtml()}

      <!-- 8 KPI Cards -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        ${kpis.map((k) => `
          <button type="button" data-kpi-jump="${k.jump}" class="text-left bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-blue-300 hover:shadow-md transition-all group">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-500">${k.label}</span>
              <div class="w-9 h-9 rounded-xl ${k.color} flex items-center justify-center">
                <span class="material-symbols-outlined text-[19px]">${k.icon}</span>
              </div>
            </div>
            <div class="mt-2 flex items-baseline justify-between">
              <span class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">${k.value}</span>
              <span class="text-[11px] font-semibold text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity">Open →</span>
            </div>
          </button>
        `).join("")}
      </div>

      <!-- Charts Row -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h3 class="text-base font-bold text-slate-900">Marketplace Growth (Last 6 Months)</h3>
              <p class="text-xs text-slate-500">Live user registrations vs project briefs submitted</p>
            </div>
            <div class="flex items-center gap-4 text-xs font-medium">
              <span class="inline-flex items-center gap-1.5 text-slate-700"><span class="w-2.5 h-2.5 rounded-sm bg-blue-600"></span>Registrations</span>
              <span class="inline-flex items-center gap-1.5 text-slate-700"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span>Projects</span>
            </div>
          </div>
          <div class="grid grid-cols-6 gap-3 h-48 items-end pt-4 border-b border-slate-100 pb-2">
            ${series.map((m) => {
              const uPct = Math.round((m.users / maxVal) * 100);
              const pPct = Math.round((m.projects / maxVal) * 100);
              return `
                <div class="flex flex-col items-center h-full justify-end gap-2">
                  <div class="w-full flex items-end justify-center gap-1.5 h-36">
                    <div class="w-4 sm:w-5 rounded-t-md bg-blue-600 transition-all" style="height:${Math.max(4, uPct)}%" title="${m.users} users"></div>
                    <div class="w-4 sm:w-5 rounded-t-md bg-emerald-500 transition-all" style="height:${Math.max(4, pPct)}%" title="${m.projects} projects"></div>
                  </div>
                  <div class="text-center">
                    <div class="text-[11px] font-semibold text-slate-700">${m.label}</div>
                    <div class="text-[10px] text-slate-400">${m.users}u / ${m.projects}p</div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between">
          <div>
            <h3 class="text-base font-bold text-slate-900">Roles &amp; Project Health</h3>
            <p class="text-xs text-slate-500 mt-0.5">Live account and project breakdown</p>
            <div class="mt-4 space-y-2.5">
              ${Object.entries(roleCounts).map(([label, cnt]) => {
                const pct = totalUsers > 0 ? Math.round((cnt / totalUsers) * 100) : 0;
                return `
                  <div>
                    <div class="flex justify-between text-xs font-medium mb-1">
                      <span class="text-slate-700">${label}</span>
                      <span class="text-slate-900 font-bold">${cnt} (${pct}%)</span>
                    </div>
                    <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div class="h-full rounded-full bg-blue-600" style="width:${pct}%"></div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
          <div class="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
            <div class="p-2 rounded-xl bg-amber-50">
              <div class="text-sm font-bold text-amber-700">${reqCounts.pending}</div>
              <div class="text-[10px] font-medium text-amber-800">Pending</div>
            </div>
            <div class="p-2 rounded-xl bg-blue-50">
              <div class="text-sm font-bold text-blue-700">${reqCounts.accepted}</div>
              <div class="text-[10px] font-medium text-blue-800">Active</div>
            </div>
            <div class="p-2 rounded-xl bg-emerald-50">
              <div class="text-sm font-bold text-emerald-700">${reqCounts.completed}</div>
              <div class="text-[10px] font-medium text-emerald-800">Completed</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Recent Activity Tables -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="bg-white rounded-2xl border border-slate-200 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="text-base font-bold text-slate-900">Recent Registrations</h3>
            <button type="button" data-kpi-jump="users" class="text-xs font-semibold text-blue-600 hover:underline">Manage All →</button>
          </div>
          <div class="divide-y divide-slate-100">
            ${activeProfiles.slice(0, 5).map((u) => `
              <div class="py-3 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  ${ui().avatarHtml(u, u.avatar_url, "w-9 h-9", "rounded-full")}
                  <div class="min-w-0">
                    <p class="text-sm font-semibold text-slate-900 truncate">${ui().escapeHtml(u.full_name)}</p>
                    <p class="text-xs text-slate-500 truncate">${ui().escapeHtml(u.email)} • ${ui().formatRoleLabel(u.role_preference)}</p>
                  </div>
                </div>
                <span class="text-[11px] font-medium text-slate-400 shrink-0">${ui().timeAgo(u.created_at)}</span>
              </div>
            `).join("") || `<p class="text-xs text-slate-500 py-4">No registered users found.</p>`}
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="text-base font-bold text-slate-900">Recent Projects</h3>
            <button type="button" data-kpi-jump="projects" class="text-xs font-semibold text-blue-600 hover:underline">Audit Projects →</button>
          </div>
          <div class="divide-y divide-slate-100">
            ${state.requests.slice(0, 5).map((r) => {
              const clientName = profileMap[r.student_id]?.full_name || "Client";
              const consName = consMap[r.consultant_id]?.profile?.full_name || "Freelancer";
              return `
                <div class="py-3 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold text-slate-900 truncate">${ui().escapeHtml(r.title)}</p>
                    <p class="text-xs text-slate-500 truncate">${ui().escapeHtml(clientName)} → ${ui().escapeHtml(consName)}</p>
                  </div>
                  <div class="shrink-0">${ui().statusBadgeHtml(r.status)}</div>
                </div>
              `;
            }).join("") || `<p class="text-xs text-slate-500 py-4">No projects created yet.</p>`}
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-kpi-jump]").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.getAttribute("data-kpi-jump")));
    });
  }

  // ---------------- 2. USERS MANAGEMENT ----------------
  function renderUsers(root, forceRoleFilter = "") {
    const roleFilterVal = forceRoleFilter || document.getElementById("users-role-filter")?.value || "";
    const statusFilterVal = document.getElementById("users-status-filter")?.value || "active_or_suspended";

    const rows = state.profiles.filter((u) => {
      if (!filterByGlobalSearch(`${u.full_name} ${u.email} ${u.id} ${u.department}`)) return false;
      const r = ui().normalizeRole(u.role_preference);
      if (roleFilterVal && roleFilterVal !== "admin" && r !== roleFilterVal && !(roleFilterVal === "client" && r === "both") && !(roleFilterVal === "freelancer" && r === "both")) return false;
      if (roleFilterVal === "admin" && !u.is_admin) return false;
      if (statusFilterVal === "active" && (u.is_suspended || u.deleted_at)) return false;
      if (statusFilterVal === "suspended" && !u.is_suspended) return false;
      if (statusFilterVal === "deleted" && !u.deleted_at) return false;
      if (statusFilterVal === "active_or_suspended" && u.deleted_at) return false;
      return true;
    });

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <select id="users-role-filter" class="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 outline-none">
            <option value="">All Roles</option>
            <option value="client" ${roleFilterVal === "client" ? "selected" : ""}>Clients</option>
            <option value="freelancer" ${roleFilterVal === "freelancer" ? "selected" : ""}>Freelancers</option>
            <option value="both" ${roleFilterVal === "both" ? "selected" : ""}>Client &amp; Freelancer</option>
            <option value="admin" ${roleFilterVal === "admin" ? "selected" : ""}>Administrators</option>
          </select>
          <select id="users-status-filter" class="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 outline-none">
            <option value="active_or_suspended" ${statusFilterVal === "active_or_suspended" ? "selected" : ""}>Active &amp; Suspended</option>
            <option value="active" ${statusFilterVal === "active" ? "selected" : ""}>Active Only</option>
            <option value="suspended" ${statusFilterVal === "suspended" ? "selected" : ""}>Suspended Only</option>
            <option value="deleted" ${statusFilterVal === "deleted" ? "selected" : ""}>Deactivated / Archived</option>
          </select>
        </div>
        <div class="text-xs text-slate-500 font-medium">${rows.length} user${rows.length === 1 ? "" : "s"} shown</div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 sn-table-wrap overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th class="px-5 py-3.5 font-semibold">Member</th>
              <th class="px-5 py-3.5 font-semibold">Department / Sem</th>
              <th class="px-5 py-3.5 font-semibold">Role</th>
              <th class="px-5 py-3.5 font-semibold">Standing</th>
              <th class="px-5 py-3.5 font-semibold">Joined</th>
              <th class="px-5 py-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rows.map((u) => `
              <tr class="hover:bg-slate-50/80 transition-colors">
                <td class="px-5 py-3.5">
                  <div class="flex items-center gap-3">
                    ${ui().avatarHtml(u, u.avatar_url, "w-9 h-9", "rounded-full")}
                    <div>
                      <div class="font-bold text-slate-900 flex items-center gap-1.5">
                        <span>${ui().escapeHtml(u.full_name)}</span>
                        ${u.is_verified ? `<span class="material-symbols-outlined text-blue-600 text-[15px]" title="Verified Account">verified</span>` : ""}
                        ${u.is_admin ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-white font-bold">ADMIN</span>` : ""}
                      </div>
                      <div class="text-slate-500">${ui().escapeHtml(u.email)}</div>
                    </div>
                  </div>
                </td>
                <td class="px-5 py-3.5 text-slate-700">${ui().escapeHtml(u.department || "—")}${u.semester ? ` • ${ui().escapeHtml(u.semester)}` : ""}</td>
                <td class="px-5 py-3.5"><span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">${ui().formatRoleLabel(u.role_preference)}</span></td>
                <td class="px-5 py-3.5">
                  ${u.deleted_at
                    ? `<span class="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">Deactivated</span>`
                    : u.is_suspended
                    ? `<span class="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold">Suspended</span>`
                    : `<span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">Active</span>`
                  }
                </td>
                <td class="px-5 py-3.5 text-slate-500">${ui().formatDate(u.created_at)}</td>
                <td class="px-5 py-3.5 text-right whitespace-nowrap space-x-1">
                  <button type="button" data-user-inspect="${u.id}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold">Inspect / Edit</button>
                  ${!u.is_admin ? `
                    <button type="button" data-user-toggle-suspend="${u.id}" class="px-2.5 py-1.5 rounded-lg ${u.is_suspended ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-amber-50 text-amber-800 hover:bg-amber-100"} font-semibold">
                      ${u.is_suspended ? "Reactivate" : "Suspend"}
                    </button>
                    <button type="button" data-user-delete="${u.id}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold">
                      ${u.deleted_at ? "Restore" : "Deactivate"}
                    </button>
                  ` : ""}
                </td>
              </tr>
            `).join("") || `<tr><td colspan="6" class="px-5 py-8 text-center text-slate-500">No matching users found.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    root.querySelector("#users-role-filter")?.addEventListener("change", () => renderUsers(root));
    root.querySelector("#users-status-filter")?.addEventListener("change", () => renderUsers(root));

    root.querySelectorAll("[data-user-inspect]").forEach((btn) => {
      btn.addEventListener("click", () => openUserModal(btn.getAttribute("data-user-inspect")));
    });

    root.querySelectorAll("[data-user-toggle-suspend]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = btn.getAttribute("data-user-toggle-suspend");
        const u = state.profiles.find((p) => p.id === uid);
        if (!u) return;
        const nextSuspend = !u.is_suspended;
        const ok = await ui().confirmAction({
          title: nextSuspend ? "Suspend User Account?" : "Reactivate User Account?",
          message: nextSuspend
            ? `Suspending ${u.full_name} will block sign-in and hide their freelancer services from public search.`
            : `Restore access for ${u.full_name}?`,
          confirmText: nextSuspend ? "Suspend" : "Reactivate",
          danger: nextSuspend
        });
        if (!ok) return;
        await updateProfileAdmin(uid, { is_suspended: nextSuspend }, nextSuspend ? "suspend_user" : "reactivate_user");
      });
    });

    root.querySelectorAll("[data-user-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = btn.getAttribute("data-user-delete");
        const u = state.profiles.find((p) => p.id === uid);
        if (!u) return;
        const restoring = Boolean(u.deleted_at);
        const ok = await ui().confirmAction({
          title: restoring ? "Restore User Account?" : "Deactivate & Archive Account?",
          message: restoring
            ? `Restore ${u.full_name}'s marketplace profile?`
            : `Safe deactivation archives ${u.full_name}, suspends access, and preserves past project & review records cleanly without breaking foreign keys.`,
          confirmText: restoring ? "Restore Account" : "Deactivate Account",
          danger: !restoring
        });
        if (!ok) return;
        await updateProfileAdmin(
          uid,
          restoring ? { deleted_at: null, is_suspended: false } : { deleted_at: new Date().toISOString(), is_suspended: true },
          restoring ? "restore_user" : "deactivate_user"
        );
      });
    });
  }

  async function updateProfileAdmin(userId, payload, auditAction) {
    const client = db().getClient();
    const { error } = await client.from("profiles").update(payload).eq("id", userId);
    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not update user record."), "error");
      return;
    }
    await logAudit(auditAction, "profile", userId, payload);
    ui().showToast("User account updated.", "success");
    await loadAllAdminData();
    renderCurrentSection();
  }

  function openUserModal(userId) {
    const u = state.profiles.find((p) => p.id === userId);
    if (!u) return;
    const cons = state.consultants.find((c) => c.user_id === u.id);
    const createdProjects = state.requests.filter((r) => r.student_id === u.id);
    const receivedProjects = cons ? state.requests.filter((r) => r.consultant_id === cons.id) : [];

    openModal(`
      <div class="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
        <div>
          <h3 class="font-bold text-base">Inspect &amp; Edit User</h3>
          <p class="text-xs text-slate-300">UUID: ${ui().escapeHtml(u.id)}</p>
        </div>
        <button type="button" data-close-modal class="text-slate-300 hover:text-white"><span class="material-symbols-outlined">close</span></button>
      </div>
      <form id="modal-edit-user-form" class="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Full Name</label>
            <input id="mu-name" type="text" required value="${ui().escapeHtml(u.full_name)}" class="w-full border border-slate-200 rounded-xl px-3 py-2" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Email</label>
            <input type="text" disabled value="${ui().escapeHtml(u.email)}" class="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-slate-500" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Department</label>
            <input id="mu-dept" type="text" value="${ui().escapeHtml(u.department || "")}" class="w-full border border-slate-200 rounded-xl px-3 py-2" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Semester</label>
            <input id="mu-sem" type="text" value="${ui().escapeHtml(u.semester || "")}" class="w-full border border-slate-200 rounded-xl px-3 py-2" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Role Preference</label>
            <select id="mu-role" class="w-full border border-slate-200 rounded-xl px-3 py-2">
              <option value="client" ${ui().normalizeRole(u.role_preference) === "client" ? "selected" : ""}>Client</option>
              <option value="freelancer" ${ui().normalizeRole(u.role_preference) === "freelancer" ? "selected" : ""}>Freelancer</option>
              <option value="both" ${ui().normalizeRole(u.role_preference) === "both" ? "selected" : ""}>Both</option>
            </select>
          </div>
          <div class="flex items-center gap-2 pt-5">
            <input id="mu-verified" type="checkbox" ${u.is_verified ? "checked" : ""} class="w-4 h-4 rounded" />
            <label for="mu-verified" class="font-semibold text-slate-700">Verified Marketplace Badge</label>
          </div>
        </div>
        <div class="text-xs">
          <label class="font-semibold text-slate-700 block mb-1">Bio</label>
          <textarea id="mu-bio" rows="2" class="w-full border border-slate-200 rounded-xl px-3 py-2">${ui().escapeHtml(u.bio || "")}</textarea>
        </div>

        <div class="grid grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-center">
          <div><div class="font-bold text-slate-900">${createdProjects.length}</div><div class="text-slate-500">Projects Hired</div></div>
          <div><div class="font-bold text-slate-900">${receivedProjects.length}</div><div class="text-slate-500">Freelance Gigs</div></div>
          <div><div class="font-bold text-slate-900">${u.honor_points || 0}</div><div class="text-slate-500">Reputation Pts</div></div>
        </div>

        <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" data-close-modal class="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">Save Changes</button>
        </div>
      </form>
    `);

    document.getElementById("modal-edit-user-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        full_name: document.getElementById("mu-name").value.trim(),
        department: document.getElementById("mu-dept").value.trim(),
        semester: document.getElementById("mu-sem").value.trim(),
        role_preference: document.getElementById("mu-role").value,
        is_verified: document.getElementById("mu-verified").checked,
        bio: document.getElementById("mu-bio").value.trim()
      };
      closeModal();
      await updateProfileAdmin(u.id, payload, "edit_user_profile");
    });
  }

  // ---------------- 3. FREELANCERS MANAGEMENT ----------------
  function renderFreelancers(root) {
    const statusFilter = document.getElementById("fl-approval-filter")?.value || "all";

    const list = state.consultants.filter((c) => {
      const p = c.profile || {};
      if (!filterByGlobalSearch(`${p.full_name} ${p.email} ${c.headline} ${c.expertise}`)) return false;
      if (statusFilter === "boosted") return isBoostLive(c) || c.is_featured;
      if (statusFilter !== "all" && c.approval_status !== statusFilter) return false;
      return true;
    });

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          ${["all", "pending", "approved", "revision", "rejected", "boosted"].map((tab) => `
            <button type="button" data-fl-tab="${tab}" class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${statusFilter === tab ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}">
              ${tab === "all" ? "All Freelancers" : tab === "boosted" ? "Featured / Boosted" : tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          `).join("")}
        </div>
        <select id="fl-approval-filter" class="hidden"><option value="${statusFilter}" selected>${statusFilter}</option></select>
        <span class="text-xs font-medium text-slate-500">${list.length} freelancer${list.length === 1 ? "" : "s"}</span>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${list.map((c) => {
          const p = c.profile || {};
          const rate = c.availability?.service_rate || "Not specified";
          const cSkills = state.consultantSkills.filter((cs) => cs.consultant_id === c.id).map((cs) => cs.skills?.skill_name).filter(Boolean);
          const cRevs = state.reviews.filter((r) => r.consultant_id === c.id);
          const avg = cRevs.length ? (cRevs.reduce((a, b) => a + b.rating, 0) / cRevs.length).toFixed(1) : "New";
          const boostLive = isBoostLive(c);

          return `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-start justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    ${ui().avatarHtml(p, p.avatar_url, "w-12 h-12", "rounded-xl")}
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 truncate flex items-center gap-1.5">
                        <span>${ui().escapeHtml(p.full_name || "Freelancer")}</span>
                        ${c.approval_status === "approved" ? `<span class="material-symbols-outlined text-blue-600 text-[16px]">verified</span>` : ""}
                      </div>
                      <p class="text-xs text-slate-500 truncate">${ui().escapeHtml(p.department || "")} • ${ui().escapeHtml(rate)}</p>
                    </div>
                  </div>
                  <div class="flex flex-col items-end gap-1 shrink-0">
                    ${ui().statusBadgeHtml(c.approval_status)}
                    ${boostLive ? `<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">⚡ Boosted (${formatBoostRemaining(c.boost_expires_at)})</span>` : ""}
                    ${c.is_featured ? `<span class="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">★ Featured</span>` : ""}
                  </div>
                </div>

                <p class="text-xs font-semibold text-slate-800 mt-3">${ui().escapeHtml(c.headline || "Student Freelancer")}</p>
                <p class="text-xs text-slate-600 mt-1 line-clamp-2">${ui().escapeHtml(c.introduction || "")}</p>
                <div class="flex flex-wrap gap-1.5 mt-3">
                  ${cSkills.slice(0, 5).map((s) => `<span class="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">${ui().escapeHtml(s)}</span>`).join("") || `<span class="text-[11px] text-slate-400">No skills attached yet</span>`}
                </div>
                <div class="mt-3 text-[11px] text-slate-500 flex items-center gap-4">
                  <span>Rating: <strong class="text-slate-800">${avg}</strong> (${cRevs.length})</span>
                  <span>Status: <strong class="text-slate-800">${p.is_suspended ? "Suspended" : c.is_active ? "Active" : "Paused"}</strong></span>
                </div>
              </div>

              <div class="pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                ${c.approval_status !== "approved" ? `<button type="button" data-fl-approve="${c.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Approve</button>` : ""}
                ${c.approval_status === "pending" ? `<button type="button" data-fl-rev="${c.id}" class="px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-semibold">Revision</button>` : ""}
                <button type="button" data-fl-boost="${c.id}" class="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold">⚡ Boost / Feature</button>
                <button type="button" data-fl-edit="${c.id}" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold">Edit</button>
                <button type="button" data-fl-suspend="${c.user_id}" class="px-3 py-1.5 rounded-lg ${p.is_suspended ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"} text-xs font-semibold">
                  ${p.is_suspended ? "Unsuspend" : "Suspend"}
                </button>
              </div>
            </div>
          `;
        }).join("") || `<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">No freelancers match the current filter.</div>`}
      </div>
    `;

    root.querySelectorAll("[data-fl-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sel = root.querySelector("#fl-approval-filter");
        if (sel) sel.value = btn.getAttribute("data-fl-tab");
        renderFreelancers(root);
      });
    });

    root.querySelectorAll("[data-fl-approve]").forEach((btn) => {
      btn.addEventListener("click", () => updateFreelancerApproval(btn.getAttribute("data-fl-approve"), "approved"));
    });
    root.querySelectorAll("[data-fl-rev]").forEach((btn) => {
      btn.addEventListener("click", () => updateFreelancerApproval(btn.getAttribute("data-fl-rev"), "revision"));
    });
    root.querySelectorAll("[data-fl-boost]").forEach((btn) => {
      btn.addEventListener("click", () => openBoostModal(btn.getAttribute("data-fl-boost")));
    });
    root.querySelectorAll("[data-fl-edit]").forEach((btn) => {
      btn.addEventListener("click", () => openEditFreelancerModal(btn.getAttribute("data-fl-edit")));
    });
    root.querySelectorAll("[data-fl-suspend]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = btn.getAttribute("data-fl-suspend");
        const prof = state.profiles.find((p) => p.id === uid);
        if (!prof) return;
        await updateProfileAdmin(uid, { is_suspended: !prof.is_suspended }, prof.is_suspended ? "reactivate_freelancer" : "suspend_freelancer");
      });
    });
  }

  async function updateFreelancerApproval(consultantId, approvalStatus) {
    const client = db().getClient();
    const c = state.consultants.find((x) => x.id === consultantId);
    const { error } = await client.from("consultant_profiles").update({ approval_status: approvalStatus }).eq("id", consultantId);
    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not update freelancer approval."), "error");
      return;
    }
    if (approvalStatus === "approved" && c?.user_id) {
      await client.from("profiles").update({ is_verified: true }).eq("id", c.user_id);
      await client.from("notifications").insert({
        user_id: c.user_id,
        title: "Freelancer Profile Approved!",
        message: "Your SKILLNEST freelancer profile is now approved and highlighted with a verified badge.",
        type: "admin",
        link_url: "consultant-dashboard.html"
      });
    }
    await logAudit(`freelancer_${approvalStatus}`, "consultant_profile", consultantId);
    ui().showToast(`Freelancer marked as ${approvalStatus}.`, "success");
    await loadAllAdminData();
    renderCurrentSection();
  }

  function openEditFreelancerModal(consultantId) {
    const c = state.consultants.find((x) => x.id === consultantId);
    if (!c) return;
    openModal(`
      <div class="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-base">Edit Freelancer Profile — ${ui().escapeHtml(c.profile?.full_name || "")}</h3>
        <button type="button" data-close-modal class="text-slate-300 hover:text-white"><span class="material-symbols-outlined">close</span></button>
      </div>
      <form id="modal-edit-fl-form" class="p-6 space-y-4 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Headline</label>
          <input id="mfl-headline" type="text" value="${ui().escapeHtml(c.headline || "")}" class="w-full border border-slate-200 rounded-xl px-3 py-2" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Introduction / Bio</label>
          <textarea id="mfl-intro" rows="3" class="w-full border border-slate-200 rounded-xl px-3 py-2">${ui().escapeHtml(c.introduction || "")}</textarea>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Approval Status</label>
            <select id="mfl-status" class="w-full border border-slate-200 rounded-xl px-3 py-2">
              ${["pending", "approved", "revision", "rejected"].map((st) => `<option value="${st}" ${c.approval_status === st ? "selected" : ""}>${st}</option>`).join("")}
            </select>
          </div>
          <div class="flex items-center gap-2 pt-5">
            <input id="mfl-active" type="checkbox" ${c.is_active ? "checked" : ""} class="w-4 h-4" />
            <label for="mfl-active" class="font-semibold text-slate-700">Accepting New Projects</label>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" data-close-modal class="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold">Save Freelancer</button>
        </div>
      </form>
    `);

    document.getElementById("modal-edit-fl-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const client = db().getClient();
      const payload = {
        headline: document.getElementById("mfl-headline").value.trim(),
        introduction: document.getElementById("mfl-intro").value.trim(),
        approval_status: document.getElementById("mfl-status").value,
        is_active: document.getElementById("mfl-active").checked
      };
      const { error } = await client.from("consultant_profiles").update(payload).eq("id", c.id);
      if (error) {
        ui().showToast(ui().friendlyError(error, "Unable to update freelancer profile."), "error");
        return;
      }
      await logAudit("edit_freelancer_profile", "consultant_profile", c.id, payload);
      closeModal();
      ui().showToast("Freelancer profile updated.", "success");
      await loadAllAdminData();
      renderCurrentSection();
    });
  }

  // ---------------- 4. CLIENTS MANAGEMENT ----------------
  function renderClients(root) {
    renderUsers(root, "client");
  }

  // ---------------- 5. FEATURED / BOOSTED USERS ----------------
  function renderBoosts(root) {
    const liveBoosted = state.consultants.filter((c) => isBoostLive(c));
    const featured = state.consultants.filter((c) => c.is_featured);
    const expiredOrInactive = state.consultants.filter((c) => c.is_boosted && !isBoostLive(c));

    root.innerHTML = `
      ${migrationBannerHtml()}

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="text-xs font-semibold text-slate-500">Live Active Boosts</div>
          <div class="text-3xl font-bold text-amber-600 mt-1">${liveBoosted.length}</div>
          <p class="text-[11px] text-slate-500 mt-1">Prioritized at the top of Find Freelancers &amp; Homepage</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="text-xs font-semibold text-slate-500">Featured Freelancers</div>
          <div class="text-3xl font-bold text-blue-600 mt-1">${featured.length}</div>
          <p class="text-[11px] text-slate-500 mt-1">Highlighted with Featured badges</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="text-xs font-semibold text-slate-500">Expired Boosts</div>
          <div class="text-3xl font-bold text-slate-700 mt-1">${expiredOrInactive.length}</div>
          <p class="text-[11px] text-slate-500 mt-1">Automatically excluded from live boost placement</p>
        </div>
      </div>

      <!-- Grant Boost Quick Card -->
      <div class="bg-white rounded-2xl border border-slate-200 p-6">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 class="text-base font-bold text-slate-900">Promote or Boost a Freelancer</h3>
            <p class="text-xs text-slate-500">Select a freelancer, set a boost window, and toggle Featured placement</p>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <select id="boost-select-freelancer" class="md:col-span-2 border border-slate-200 rounded-xl px-3 py-2.5 bg-slate-50 font-medium">
            <option value="">Choose a Freelancer...</option>
            ${state.consultants.map((c) => `<option value="${c.id}">${ui().escapeHtml(c.profile?.full_name || "Freelancer")} — ${ui().escapeHtml(c.headline || "Student Freelancer")}</option>`).join("")}
          </select>
          <select id="boost-select-duration" class="border border-slate-200 rounded-xl px-3 py-2.5 bg-slate-50 font-medium">
            <option value="24">Boost: 24 Hours</option>
            <option value="72">Boost: 3 Days</option>
            <option value="168" selected>Boost: 7 Days</option>
            <option value="336">Boost: 14 Days</option>
            <option value="720">Boost: 30 Days</option>
          </select>
          <button id="boost-quick-apply-btn" type="button" class="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold">
            ⚡ Grant Boost + Feature
          </button>
        </div>
      </div>

      <!-- Live & Featured List -->
      <div class="bg-white rounded-2xl border border-slate-200 sn-table-wrap overflow-x-auto">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-900">All Freelancer Promotions &amp; Boost Status</h3>
        </div>
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] uppercase">
            <tr>
              <th class="px-5 py-3">Freelancer</th>
              <th class="px-5 py-3">Status</th>
              <th class="px-5 py-3">Boost Window</th>
              <th class="px-5 py-3">Featured</th>
              <th class="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${state.consultants.map((c) => {
              const p = c.profile || {};
              const live = isBoostLive(c);
              return `
                <tr class="hover:bg-slate-50">
                  <td class="px-5 py-3.5">
                    <div class="font-bold text-slate-900">${ui().escapeHtml(p.full_name || "Freelancer")}</div>
                    <div class="text-slate-500">${ui().escapeHtml(c.headline || "")}</div>
                  </td>
                  <td class="px-5 py-3.5">
                    ${live
                      ? `<span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">⚡ Live (${formatBoostRemaining(c.boost_expires_at)})</span>`
                      : c.is_boosted
                      ? `<span class="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">Expired</span>`
                      : `<span class="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500">Standard</span>`
                    }
                  </td>
                  <td class="px-5 py-3.5 text-slate-600">
                    ${c.boost_expires_at ? `Ends ${ui().formatDateTime(c.boost_expires_at)}` : "—"}
                  </td>
                  <td class="px-5 py-3.5">
                    <button type="button" data-toggle-featured="${c.id}" class="px-2.5 py-1 rounded-lg ${c.is_featured ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"} font-semibold">
                      ${c.is_featured ? "★ Featured" : "Not Featured"}
                    </button>
                  </td>
                  <td class="px-5 py-3.5 text-right space-x-1 whitespace-nowrap">
                    <button type="button" data-open-boost-modal="${c.id}" class="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold">Configure</button>
                    ${c.is_boosted ? `<button type="button" data-remove-boost="${c.id}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold">Remove Boost</button>` : ""}
                  </td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="5" class="px-5 py-8 text-center text-slate-500">No freelancers registered yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    root.querySelector("#boost-quick-apply-btn")?.addEventListener("click", async () => {
      const fid = document.getElementById("boost-select-freelancer").value;
      const hours = Number(document.getElementById("boost-select-duration").value || 168);
      if (!fid) {
        ui().showToast("Please select a freelancer first.", "warning");
        return;
      }
      await applyFreelancerBoost(fid, { is_boosted: true, is_featured: true, hours, note: "Admin quick boost" });
    });

    root.querySelectorAll("[data-toggle-featured]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const fid = btn.getAttribute("data-toggle-featured");
        const c = state.consultants.find((x) => x.id === fid);
        if (!c) return;
        const client = db().getClient();
        const { error } = await client.from("consultant_profiles").update({ is_featured: !c.is_featured }).eq("id", fid);
        if (error) {
          ui().showToast(ui().friendlyError(error, "Run Migration 004 in SQL Editor to enable Featured flags."), "error");
          return;
        }
        await logAudit(c.is_featured ? "unfeature_freelancer" : "feature_freelancer", "consultant_profile", fid);
        ui().showToast(c.is_featured ? "Removed Featured status." : "Freelancer marked as Featured!", "success");
        await loadAllAdminData();
        renderCurrentSection();
      });
    });

    root.querySelectorAll("[data-open-boost-modal]").forEach((btn) => {
      btn.addEventListener("click", () => openBoostModal(btn.getAttribute("data-open-boost-modal")));
    });

    root.querySelectorAll("[data-remove-boost]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const fid = btn.getAttribute("data-remove-boost");
        await applyFreelancerBoost(fid, { is_boosted: false, is_featured: false, hours: 0, note: "Boost removed by admin" });
      });
    });
  }

  function openBoostModal(consultantId) {
    const c = state.consultants.find((x) => x.id === consultantId);
    if (!c) return;
    openModal(`
      <div class="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
        <h3 class="font-bold text-base">Configure Boost &amp; Featured Placement</h3>
        <button type="button" data-close-modal class="text-slate-300 hover:text-white"><span class="material-symbols-outlined">close</span></button>
      </div>
      <form id="modal-boost-form" class="p-6 space-y-4 text-xs">
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div class="font-bold text-slate-900">${ui().escapeHtml(c.profile?.full_name || "Freelancer")}</div>
          <div class="text-slate-500">${ui().escapeHtml(c.headline || "")}</div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <label class="flex items-center gap-2 font-semibold text-slate-800">
            <input id="mb-boosted" type="checkbox" ${isBoostLive(c) ? "checked" : "checked"} class="w-4 h-4" />
            <span>Enable Timed Boost</span>
          </label>
          <label class="flex items-center gap-2 font-semibold text-slate-800">
            <input id="mb-featured" type="checkbox" ${c.is_featured ? "checked" : "checked"} class="w-4 h-4" />
            <span>Mark as Featured</span>
          </label>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Boost Duration</label>
          <select id="mb-duration" class="w-full border border-slate-200 rounded-xl px-3 py-2">
            <option value="24">24 Hours</option>
            <option value="72">3 Days</option>
            <option value="168" selected>7 Days</option>
            <option value="336">14 Days</option>
            <option value="720">30 Days</option>
          </select>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">Promotion Note (internal)</label>
          <input id="mb-note" type="text" value="${ui().escapeHtml(c.boost_note || "")}" placeholder="e.g., Top rated Web Developer spotlight" class="w-full border border-slate-200 rounded-xl px-3 py-2" />
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" data-close-modal class="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold">Apply Promotion</button>
        </div>
      </form>
    `);

    document.getElementById("modal-boost-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      closeModal();
      await applyFreelancerBoost(consultantId, {
        is_boosted: document.getElementById("mb-boosted").checked,
        is_featured: document.getElementById("mb-featured").checked,
        hours: Number(document.getElementById("mb-duration").value || 168),
        note: document.getElementById("mb-note").value.trim()
      });
    });
  }

  async function applyFreelancerBoost(consultantId, opts) {
    const client = db().getClient();
    const now = new Date();
    const expiresAt = opts.is_boosted && opts.hours > 0
      ? new Date(now.getTime() + opts.hours * 3600000).toISOString()
      : null;

    const { error } = await client
      .from("consultant_profiles")
      .update({
        is_boosted: Boolean(opts.is_boosted),
        is_featured: Boolean(opts.is_featured),
        boost_starts_at: opts.is_boosted ? now.toISOString() : null,
        boost_expires_at: expiresAt,
        boost_note: opts.note || ""
      })
      .eq("id", consultantId);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Run Migration 004 in Supabase SQL Editor to enable boost fields."), "error");
      return;
    }

    try {
      await client.from("freelancer_boosts").insert({
        consultant_id: consultantId,
        granted_by: currentAdmin.id,
        boost_type: opts.is_boosted ? "boost" : "featured",
        starts_at: now.toISOString(),
        expires_at: expiresAt,
        is_active: Boolean(opts.is_boosted || opts.is_featured),
        note: opts.note || ""
      });
    } catch {}

    await logAudit(opts.is_boosted ? "grant_boost" : "update_boost_featured", "consultant_profile", consultantId, opts);
    ui().showToast(opts.is_boosted ? "Freelancer boosted in marketplace!" : "Boost status updated.", "success");
    await loadAllAdminData();
    renderCurrentSection();
  }

  // ---------------- 6. SERVICES MODERATION ----------------
  function renderServices(root) {
    const profileMap = getProfileMap();
    const list = state.consultantSkills.filter((cs) => {
      const fName = profileMap[cs.consultant_profiles?.user_id]?.full_name || "";
      return filterByGlobalSearch(`${cs.skills?.skill_name} ${cs.skills?.category} ${fName} ${cs.proficiency_level}`);
    });

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-slate-900">Published Freelancer Service Offerings</h3>
          <p class="text-xs text-slate-500">Moderate skill-service listings, highlight featured offerings, or remove violating items</p>
        </div>
        <span class="text-xs font-semibold text-slate-500">${list.length} listings</span>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 sn-table-wrap overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th class="px-5 py-3">Service / Skill</th>
              <th class="px-5 py-3">Category</th>
              <th class="px-5 py-3">Freelancer</th>
              <th class="px-5 py-3">Level</th>
              <th class="px-5 py-3">Moderation</th>
              <th class="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${list.map((cs) => {
              const fName = profileMap[cs.consultant_profiles?.user_id]?.full_name || "Freelancer";
              const st = cs.moderation_status || "approved";
              return `
                <tr class="hover:bg-slate-50">
                  <td class="px-5 py-3.5 font-bold text-slate-900">
                    ${ui().escapeHtml(cs.skills?.skill_name || "Skill")}
                    ${cs.is_featured ? `<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">★ Featured</span>` : ""}
                  </td>
                  <td class="px-5 py-3.5 text-slate-600">${ui().escapeHtml(cs.skills?.category || "—")}</td>
                  <td class="px-5 py-3.5 text-slate-700 font-medium">${ui().escapeHtml(fName)}</td>
                  <td class="px-5 py-3.5">${ui().escapeHtml(cs.proficiency_level || "Advanced")}</td>
                  <td class="px-5 py-3.5">${ui().statusBadgeHtml(st === "approved" ? "approved" : st === "flagged" ? "rejected" : "pending")}</td>
                  <td class="px-5 py-3.5 text-right space-x-1 whitespace-nowrap">
                    <button type="button" data-svc-feature="${cs.id}" class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold">${cs.is_featured ? "Unfeature" : "Feature"}</button>
                    <button type="button" data-svc-flag="${cs.id}" class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold">${st === "flagged" ? "Approve" : "Flag"}</button>
                    <button type="button" data-svc-delete="${cs.id}" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold">Remove</button>
                  </td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="6" class="px-5 py-8 text-center text-slate-500">No service offerings published yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    root.querySelectorAll("[data-svc-feature]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-svc-feature");
        const item = state.consultantSkills.find((x) => x.id === id);
        if (!item) return;
        const { error } = await db().getClient().from("consultant_skills").update({ is_featured: !item.is_featured }).eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error, "Run Migration 004 for service featuring."), "error");
        await logAudit("toggle_service_feature", "consultant_skill", id);
        await loadAllAdminData();
        renderCurrentSection();
      });
    });

    root.querySelectorAll("[data-svc-flag]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-svc-flag");
        const item = state.consultantSkills.find((x) => x.id === id);
        if (!item) return;
        const next = item.moderation_status === "flagged" ? "approved" : "flagged";
        const { error } = await db().getClient().from("consultant_skills").update({ moderation_status: next }).eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error, "Run Migration 004 for service moderation."), "error");
        await logAudit(`service_${next}`, "consultant_skill", id);
        await loadAllAdminData();
        renderCurrentSection();
      });
    });

    root.querySelectorAll("[data-svc-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-svc-delete");
        const ok = await ui().confirmAction({
          title: "Remove Service Listing?",
          message: "This removes the service tag from the freelancer's public profile.",
          confirmText: "Remove",
          danger: true
        });
        if (!ok) return;
        const { error } = await db().getClient().from("consultant_skills").delete().eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error, "Could not delete listing."), "error");
        await logAudit("delete_service_listing", "consultant_skill", id);
        ui().showToast("Service listing removed.", "success");
        await loadAllAdminData();
        renderCurrentSection();
      });
    });
  }

  // ---------------- 7. PROJECTS OVERSIGHT ----------------
  function renderProjects(root) {
    const statusFilter = document.getElementById("proj-status-filter")?.value || "all";
    const profileMap = getProfileMap();
    const consMap = getConsultantMap();

    const list = state.requests.filter((r) => {
      const cName = profileMap[r.student_id]?.full_name || "";
      const fName = consMap[r.consultant_id]?.profile?.full_name || "";
      if (!filterByGlobalSearch(`${r.title} ${r.topic} ${cName} ${fName}`)) return false;
      if (statusFilter === "flagged") return r.is_flagged;
      if (statusFilter === "hidden") return r.is_hidden;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      return true;
    });

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <select id="proj-status-filter" class="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium">
          <option value="all" ${statusFilter === "all" ? "selected" : ""}>All Projects</option>
          <option value="pending" ${statusFilter === "pending" ? "selected" : ""}>Pending</option>
          <option value="accepted" ${statusFilter === "accepted" ? "selected" : ""}>Accepted / Ongoing</option>
          <option value="completed" ${statusFilter === "completed" ? "selected" : ""}>Completed</option>
          <option value="flagged" ${statusFilter === "flagged" ? "selected" : ""}>Flagged</option>
          <option value="hidden" ${statusFilter === "hidden" ? "selected" : ""}>Hidden</option>
        </select>
        <span class="text-xs font-medium text-slate-500">${list.length} project${list.length === 1 ? "" : "s"}</span>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 sn-table-wrap overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th class="px-5 py-3">Project Title</th>
              <th class="px-5 py-3">Client → Freelancer</th>
              <th class="px-5 py-3">Schedule</th>
              <th class="px-5 py-3">Status</th>
              <th class="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${list.map((r) => {
              const cName = profileMap[r.student_id]?.full_name || "Client";
              const fName = consMap[r.consultant_id]?.profile?.full_name || "Freelancer";
              return `
                <tr class="hover:bg-slate-50">
                  <td class="px-5 py-3.5">
                    <div class="font-bold text-slate-900">${ui().escapeHtml(r.title)}</div>
                    <div class="text-slate-500 truncate max-w-xs">${ui().escapeHtml(r.topic)}</div>
                    ${r.is_flagged ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">Flagged</span>` : ""}
                    ${r.is_hidden ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">Hidden</span>` : ""}
                  </td>
                  <td class="px-5 py-3.5 text-slate-700">${ui().escapeHtml(cName)} → <span class="font-semibold">${ui().escapeHtml(fName)}</span></td>
                  <td class="px-5 py-3.5 text-slate-500">${ui().formatDate(r.preferred_date)}</td>
                  <td class="px-5 py-3.5">${ui().statusBadgeHtml(r.status)}</td>
                  <td class="px-5 py-3.5 text-right space-x-1 whitespace-nowrap">
                    <button type="button" data-proj-flag="${r.id}" class="px-2.5 py-1 rounded-lg ${r.is_flagged ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"} font-semibold">${r.is_flagged ? "Unflag" : "Flag"}</button>
                    <button type="button" data-proj-hide="${r.id}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold">${r.is_hidden ? "Unhide" : "Hide"}</button>
                  </td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="5" class="px-5 py-8 text-center text-slate-500">No projects found.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    root.querySelector("#proj-status-filter")?.addEventListener("change", () => renderProjects(root));
    root.querySelectorAll("[data-proj-flag]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-proj-flag");
        const r = state.requests.find((x) => x.id === id);
        if (!r) return;
        const { error } = await db().getClient().from("consultation_requests").update({ is_flagged: !r.is_flagged }).eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error), "error");
        await logAudit(r.is_flagged ? "unflag_project" : "flag_project", "consultation_request", id);
        await loadAllAdminData();
        renderCurrentSection();
      });
    });
    root.querySelectorAll("[data-proj-hide]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-proj-hide");
        const r = state.requests.find((x) => x.id === id);
        if (!r) return;
        const { error } = await db().getClient().from("consultation_requests").update({ is_hidden: !r.is_hidden }).eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error, "Run Migration 004 to toggle project visibility."), "error");
        await logAudit(r.is_hidden ? "unhide_project" : "hide_project", "consultation_request", id);
        await loadAllAdminData();
        renderCurrentSection();
      });
    });
  }

  // ---------------- 8. CATEGORIES & SKILLS CRUD ----------------
  function renderCategories(root) {
    const list = state.skills.filter((s) => filterByGlobalSearch(`${s.skill_name} ${s.category} ${s.department}`));

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-6">
        <h3 class="text-base font-bold text-slate-900 mb-3">Add New Service Skill / Category</h3>
        <form id="admin-add-skill-form" class="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
          <input id="sk-name" type="text" required placeholder="Skill Name (e.g., React UI)" class="border border-slate-200 rounded-xl px-3 py-2.5" />
          <input id="sk-cat" type="text" required placeholder="Category (e.g., Web Development)" class="border border-slate-200 rounded-xl px-3 py-2.5" />
          <input id="sk-dept" type="text" placeholder="Department (All Departments)" class="border border-slate-200 rounded-xl px-3 py-2.5" />
          <input id="sk-desc" type="text" placeholder="Short description..." class="border border-slate-200 rounded-xl px-3 py-2.5" />
          <button type="submit" class="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold">+ Add Skill</button>
        </form>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 sn-table-wrap overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th class="px-5 py-3">Skill Name</th>
              <th class="px-5 py-3">Category</th>
              <th class="px-5 py-3">Department</th>
              <th class="px-5 py-3">Active</th>
              <th class="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${list.map((s) => `
              <tr class="hover:bg-slate-50">
                <td class="px-5 py-3 font-bold text-slate-900">${ui().escapeHtml(s.skill_name)}</td>
                <td class="px-5 py-3 text-slate-700">${ui().escapeHtml(s.category)}</td>
                <td class="px-5 py-3 text-slate-500">${ui().escapeHtml(s.department || "All Departments")}</td>
                <td class="px-5 py-3">
                  <button type="button" data-skill-toggle="${s.id}" class="px-2.5 py-0.5 rounded-full font-semibold ${s.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}">
                    ${s.is_active ? "Active" : "Disabled"}
                  </button>
                </td>
                <td class="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                  <button type="button" data-skill-delete="${s.id}" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold">Delete</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    root.querySelector("#admin-add-skill-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await db().getClient().from("skills").insert({
        skill_name: document.getElementById("sk-name").value.trim(),
        category: document.getElementById("sk-cat").value.trim(),
        department: document.getElementById("sk-dept").value.trim() || "All Departments",
        description: document.getElementById("sk-desc").value.trim(),
        is_active: true
      });
      if (error) return ui().showToast(ui().friendlyError(error, "Could not add skill."), "error");
      await logAudit("create_skill", "skill", document.getElementById("sk-name").value.trim());
      ui().showToast("Skill category added!", "success");
      await loadAllAdminData();
      renderCurrentSection();
    });

    root.querySelectorAll("[data-skill-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-skill-toggle");
        const s = state.skills.find((x) => x.id === id);
        if (!s) return;
        const { error } = await db().getClient().from("skills").update({ is_active: !s.is_active }).eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error), "error");
        await logAudit("toggle_skill_active", "skill", id);
        await loadAllAdminData();
        renderCurrentSection();
      });
    });

    root.querySelectorAll("[data-skill-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-skill-delete");
        const ok = await ui().confirmAction({ title: "Delete Skill?", message: "Delete this marketplace skill permanently?", confirmText: "Delete", danger: true });
        if (!ok) return;
        const { error } = await db().getClient().from("skills").delete().eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error), "error");
        await logAudit("delete_skill", "skill", id);
        ui().showToast("Skill removed.", "success");
        await loadAllAdminData();
        renderCurrentSection();
      });
    });
  }

  // ---------------- 9. REVIEWS MODERATION ----------------
  function renderReviews(root) {
    const profileMap = getProfileMap();
    const consMap = getConsultantMap();

    const list = state.reviews.filter((r) => {
      const sName = profileMap[r.student_id]?.full_name || "";
      const fName = consMap[r.consultant_id]?.profile?.full_name || "";
      return filterByGlobalSearch(`${r.feedback} ${sName} ${fName}`);
    });

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-slate-900">Client Reviews Moderation</h3>
          <p class="text-xs text-slate-500">Audit client feedback, flag reported reviews, or remove abusive content</p>
        </div>
        <span class="text-xs font-semibold text-slate-500">${list.length} reviews</span>
      </div>

      <div class="space-y-3">
        ${list.map((r) => {
          const sName = profileMap[r.student_id]?.full_name || "Client";
          const fName = consMap[r.consultant_id]?.profile?.full_name || "Freelancer";
          return `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div class="space-y-1 max-w-2xl">
                <div class="flex flex-wrap items-center gap-2 text-xs">
                  <span class="font-bold text-slate-900">${ui().escapeHtml(sName)} → ${ui().escapeHtml(fName)}</span>
                  <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">★ ${r.rating}/5</span>
                  ${r.is_reported ? `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">Reported</span>` : ""}
                  ${r.is_hidden ? `<span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold">Hidden</span>` : ""}
                  <span class="text-slate-400">${ui().formatDate(r.created_at)}</span>
                </div>
                <p class="text-xs text-slate-700 leading-relaxed">${ui().escapeHtml(r.feedback)}</p>
              </div>
              <div class="flex items-center gap-1.5 text-xs shrink-0">
                <button type="button" data-rev-report="${r.id}" class="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 font-semibold">${r.is_reported ? "Clear Report" : "Flag"}</button>
                <button type="button" data-rev-delete="${r.id}" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold">Delete</button>
              </div>
            </div>
          `;
        }).join("") || `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">No reviews submitted yet.</div>`}
      </div>
    `;

    root.querySelectorAll("[data-rev-report]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-rev-report");
        const r = state.reviews.find((x) => x.id === id);
        if (!r) return;
        const { error } = await db().getClient().from("reviews").update({ is_reported: !r.is_reported }).eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error, "Run Migration 004 to flag reviews."), "error");
        await logAudit(r.is_reported ? "clear_review_report" : "flag_review", "review", id);
        await loadAllAdminData();
        renderCurrentSection();
      });
    });

    root.querySelectorAll("[data-rev-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-rev-delete");
        const ok = await ui().confirmAction({ title: "Delete Violating Review?", message: "This permanently removes the review.", confirmText: "Delete Review", danger: true });
        if (!ok) return;
        const { error } = await db().getClient().from("reviews").delete().eq("id", id);
        if (error) return ui().showToast(ui().friendlyError(error), "error");
        await logAudit("delete_review", "review", id);
        ui().showToast("Review removed.", "success");
        await loadAllAdminData();
        renderCurrentSection();
      });
    });
  }

  // ---------------- 10. REPORTS & AUDIT LOGS ----------------
  function renderModeration(root) {
    const flaggedProjects = state.requests.filter((r) => r.is_flagged);
    const reportedReviews = state.reviews.filter((r) => r.is_reported);

    root.innerHTML = `
      ${migrationBannerHtml()}
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 class="text-sm font-bold text-slate-900 mb-3">Flagged Projects (${flaggedProjects.length})</h3>
          <div class="space-y-2 text-xs">
            ${flaggedProjects.map((r) => `
              <div class="p-3 rounded-xl bg-rose-50/60 border border-rose-100 flex items-center justify-between gap-2">
                <div><div class="font-bold text-slate-900">${ui().escapeHtml(r.title)}</div><div class="text-slate-600">${ui().escapeHtml(r.flag_reason || r.topic)}</div></div>
                <button type="button" data-mod-jump="projects" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold">Inspect</button>
              </div>
            `).join("") || `<p class="text-slate-500">No flagged projects.</p>`}
          </div>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 class="text-sm font-bold text-slate-900 mb-3">Reported Reviews (${reportedReviews.length})</h3>
          <div class="space-y-2 text-xs">
            ${reportedReviews.map((r) => `
              <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center justify-between gap-2">
                <div class="truncate">${ui().escapeHtml(r.feedback)}</div>
                <button type="button" data-mod-jump="reviews" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold shrink-0">Inspect</button>
              </div>
            `).join("") || `<p class="text-slate-500">No reported reviews.</p>`}
          </div>
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 sn-table-wrap overflow-x-auto">
        <div class="px-5 py-4 border-b border-slate-100">
          <h3 class="text-sm font-bold text-slate-900">Admin Audit Log Timeline</h3>
          <p class="text-xs text-slate-500">Protected by admin-only PostgreSQL RLS</p>
        </div>
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
            <tr>
              <th class="px-5 py-3">Timestamp</th>
              <th class="px-5 py-3">Admin</th>
              <th class="px-5 py-3">Action</th>
              <th class="px-5 py-3">Target</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${state.auditLogs.map((l) => `
              <tr>
                <td class="px-5 py-3 text-slate-500 whitespace-nowrap">${ui().formatDateTime(l.created_at)}</td>
                <td class="px-5 py-3 font-medium text-slate-800">${ui().escapeHtml(l.admin_email || "Admin")}</td>
                <td class="px-5 py-3"><span class="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">${ui().escapeHtml(l.action)}</span></td>
                <td class="px-5 py-3 text-slate-500 font-mono">${ui().escapeHtml(l.target_type)}: ${ui().escapeHtml(String(l.target_id || "").slice(0, 12))}</td>
              </tr>
            `).join("") || `<tr><td colspan="4" class="px-5 py-8 text-center text-slate-500">No admin audit entries recorded yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    root.querySelectorAll("[data-mod-jump]").forEach((b) => {
      b.addEventListener("click", () => switchSection(b.getAttribute("data-mod-jump")));
    });
  }

  // ---------------- 11. NOTIFICATIONS CENTER ----------------
  function renderNotifications(root) {
    const activeUsers = state.profiles.filter((p) => !p.deleted_at);
    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-6">
        <h3 class="text-base font-bold text-slate-900 mb-1">Send Official Platform Notification</h3>
        <p class="text-xs text-slate-500 mb-4">Deliver real-time notices to an individual member or broadcast across all active accounts</p>
        <form id="admin-notify-form" class="space-y-3 text-xs max-w-2xl">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="font-semibold text-slate-700 block mb-1">Recipient</label>
              <select id="an-recipient" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 bg-slate-50">
                <option value="__ALL__">All Active SKILLNEST Users (${activeUsers.length})</option>
                ${activeUsers.map((u) => `<option value="${u.id}">${ui().escapeHtml(u.full_name)} (${ui().escapeHtml(u.email)})</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="font-semibold text-slate-700 block mb-1">Title</label>
              <input id="an-title" type="text" required placeholder="Marketplace Announcement" class="w-full border border-slate-200 rounded-xl px-3 py-2.5" />
            </div>
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">Message</label>
            <textarea id="an-msg" rows="3" required placeholder="Write the notification message..." class="w-full border border-slate-200 rounded-xl px-3 py-2.5"></textarea>
          </div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold">Send Notification</button>
        </form>
      </div>
    `;

    root.querySelector("#admin-notify-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const target = document.getElementById("an-recipient").value;
      const title = document.getElementById("an-title").value.trim();
      const message = document.getElementById("an-msg").value.trim();

      const recipients = target === "__ALL__" ? activeUsers.map((u) => u.id) : [target];
      const rows = recipients.map((uid) => ({
        user_id: uid,
        title,
        message,
        type: "admin",
        link_url: "notifications.html"
      }));

      const { error } = await db().getClient().from("notifications").insert(rows);
      if (error) return ui().showToast(ui().friendlyError(error, "Unable to send notifications."), "error");
      await logAudit("send_notification", "notification", target, { count: rows.length, title });
      ui().showToast(`Notification sent to ${rows.length} member${rows.length === 1 ? "" : "s"}.`, "success");
      e.target.reset();
    });
  }

  // ---------------- 12. ANALYTICS & CSV EXPORT ----------------
  function renderAnalytics(root) {
    const completed = state.requests.filter((r) => r.status === "completed").length;
    const total = state.requests.length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Category demand breakdown
    const catCounts = {};
    state.consultantSkills.forEach((cs) => {
      const cat = cs.skills?.category || "Other";
      catCounts[cat] = (catCounts[cat] || 0) + 1;
    });

    const catEntries = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);
    const maxCat = Math.max(1, ...catEntries.map((x) => x[1]));

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">Marketplace Performance &amp; Category Analytics</h3>
          <p class="text-xs text-slate-500">Aggregated directly from SKILLNEST PostgreSQL tables</p>
        </div>
        <button id="export-csv-btn" type="button" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5">
          <span class="material-symbols-outlined text-[16px]">download</span>Export Users CSV
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="text-xs text-slate-500 font-semibold">Project Completion Rate</div>
          <div class="text-3xl font-bold text-emerald-600 mt-1">${completionRate}%</div>
          <p class="text-[11px] text-slate-500 mt-1">${completed} completed of ${total} total requests</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="text-xs text-slate-500 font-semibold">Average Review Rating</div>
          <div class="text-3xl font-bold text-amber-600 mt-1">${state.reviews.length ? (state.reviews.reduce((a, b) => a + b.rating, 0) / state.reviews.length).toFixed(2) : "—"} ★</div>
          <p class="text-[11px] text-slate-500 mt-1">Across ${state.reviews.length} client review${state.reviews.length === 1 ? "" : "s"}</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="text-xs text-slate-500 font-semibold">Approved Freelancers Ratio</div>
          <div class="text-3xl font-bold text-blue-600 mt-1">${state.consultants.length ? Math.round((state.consultants.filter((c) => c.approval_status === "approved").length / state.consultants.length) * 100) : 0}%</div>
          <p class="text-[11px] text-slate-500 mt-1">${state.consultants.filter((c) => c.approval_status === "approved").length} verified freelancers</p>
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 p-6">
        <h3 class="text-sm font-bold text-slate-900 mb-4">Service Listings by Category</h3>
        <div class="space-y-3 text-xs">
          ${catEntries.map(([cat, count]) => `
            <div>
              <div class="flex justify-between font-medium mb-1">
                <span class="text-slate-700">${ui().escapeHtml(cat)}</span>
                <span class="font-bold text-slate-900">${count} listing${count === 1 ? "" : "s"}</span>
              </div>
              <div class="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div class="h-full rounded-full bg-blue-600" style="width:${Math.round((count / maxCat) * 100)}%"></div>
              </div>
            </div>
          `).join("") || `<p class="text-slate-500">No categorized freelancer services yet.</p>`}
        </div>
      </div>
    `;

    root.querySelector("#export-csv-btn")?.addEventListener("click", () => {
      const headers = ["ID", "Full Name", "Email", "Role", "Department", "Semester", "Suspended", "Created At"];
      const csvRows = [headers.join(",")].concat(
        state.profiles.map((p) =>
          [p.id, p.full_name, p.email, p.role_preference, p.department, p.semester, p.is_suspended, p.created_at]
            .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
            .join(",")
        )
      );
      const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `skillnest-users-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // ---------------- 13. SETTINGS & GOVERNANCE ----------------
  function renderSettings(root) {
    const ep = state.settings.emergency_pause?.enabled || false;
    const fc = state.settings.require_faculty_cosign?.enabled || false;
    const ar = state.settings.archive_snippets?.enabled ?? true;
    const flCap = state.settings.featured_limit?.limit || 6;

    root.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-5">
        <div>
          <h3 class="text-base font-bold text-slate-900">Marketplace Governance &amp; System Controls</h3>
          <p class="text-xs text-slate-500">Persisted live in SKILLNEST PostgreSQL settings</p>
        </div>

        <label class="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
          <div>
            <div class="text-sm font-bold text-slate-900">Emergency Marketplace Freeze</div>
            <div class="text-xs text-slate-500 mt-0.5">Temporarily pause new client project requests during exam schedules or maintenance.</div>
          </div>
          <input id="set-emergency" type="checkbox" ${ep ? "checked" : ""} class="w-5 h-5 mt-1" />
        </label>

        <label class="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
          <div>
            <div class="text-sm font-bold text-slate-900">Require Admin Approval Before Highlight</div>
            <div class="text-xs text-slate-500 mt-0.5">Require explicit admin review before showing verified badges on freelancers.</div>
          </div>
          <input id="set-cosign" type="checkbox" ${fc ? "checked" : ""} class="w-5 h-5 mt-1" />
        </label>

        <label class="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
          <div>
            <div class="text-sm font-bold text-slate-900">Archive Project Attachments &amp; Notes</div>
            <div class="text-xs text-slate-500 mt-0.5">Retain completed project files securely for client &amp; freelancer history.</div>
          </div>
          <input id="set-archive" type="checkbox" ${ar ? "checked" : ""} class="w-5 h-5 mt-1" />
        </label>

        <div class="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div>
            <div class="text-sm font-bold text-slate-900">Homepage Featured Freelancers Cap</div>
            <div class="text-xs text-slate-500">Maximum boosted/featured profiles displayed simultaneously</div>
          </div>
          <input id="set-fl-cap" type="number" min="3" max="12" value="${flCap}" class="w-20 border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-center bg-white" />
        </div>

        <button id="save-admin-settings-btn" type="button" class="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
          Save Governance Settings
        </button>
      </div>
    `;

    root.querySelector("#save-admin-settings-btn")?.addEventListener("click", async () => {
      const client = db().getClient();
      const rows = [
        { key: "emergency_pause", value: { enabled: document.getElementById("set-emergency").checked, reason: "" }, updated_by: currentAdmin.id },
        { key: "require_faculty_cosign", value: { enabled: document.getElementById("set-cosign").checked }, updated_by: currentAdmin.id },
        { key: "archive_snippets", value: { enabled: document.getElementById("set-archive").checked }, updated_by: currentAdmin.id },
        { key: "featured_limit", value: { limit: Number(document.getElementById("set-fl-cap").value || 6) }, updated_by: currentAdmin.id }
      ];
      const { error } = await client.from("platform_settings").upsert(rows, { onConflict: "key" });
      if (error) return ui().showToast(ui().friendlyError(error), "error");
      await logAudit("update_platform_settings", "platform_settings", "global");
      ui().showToast("Governance settings updated!", "success");
      await loadAllAdminData();
    });
  }

  // ---------------- 14. ADMIN PROFILE & PASSWORD CHANGE ----------------
  function renderAdminProfile(root) {
    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-4xl">
        <div class="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div class="flex items-center gap-4">
            ${ui().avatarHtml(currentAdmin, currentAdmin.avatar_url, "w-16 h-16", "rounded-2xl")}
            <div>
              <h3 class="text-lg font-bold text-slate-900">${ui().escapeHtml(currentAdmin.full_name)}</h3>
              <p class="text-xs text-slate-500">${ui().escapeHtml(currentAdmin.email)}</p>
              <span class="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold uppercase">
                <span class="material-symbols-outlined text-[12px]">verified_user</span> Administrator
              </span>
            </div>
          </div>
          <div class="pt-3 border-t border-slate-100 text-xs space-y-1.5 text-slate-600">
            <div><strong class="text-slate-900">Account ID:</strong> <span class="font-mono">${ui().escapeHtml(currentAdmin.id)}</span></div>
            <div><strong class="text-slate-900">Department:</strong> ${ui().escapeHtml(currentAdmin.department || "Administration")}</div>
            <div><strong class="text-slate-900">Access Guard:</strong> Dedicated <code class="bg-slate-100 px-1.5 py-0.5 rounded">/admin/login</code> + PostgreSQL <code class="bg-slate-100 px-1.5 py-0.5 rounded">is_admin()</code> RLS</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-6">
          <h3 class="text-base font-bold text-slate-900 mb-1">Change Administrator Password</h3>
          <p class="text-xs text-slate-500 mb-4">Updates your encrypted Supabase Auth credentials immediately</p>
          <form id="admin-change-pwd-form" class="space-y-3 text-xs">
            <div>
              <label class="font-semibold text-slate-700 block mb-1">New Password (min 8 chars)</label>
              <input id="adm-new-pwd" type="password" required minlength="8" autocomplete="new-password" class="w-full border border-slate-200 rounded-xl px-3 py-2.5" />
            </div>
            <div>
              <label class="font-semibold text-slate-700 block mb-1">Confirm New Password</label>
              <input id="adm-confirm-pwd" type="password" required minlength="8" autocomplete="new-password" class="w-full border border-slate-200 rounded-xl px-3 py-2.5" />
            </div>
            <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-blue-700 text-white font-semibold">Update Admin Password</button>
          </form>
        </div>
      </div>
    `;

    root.querySelector("#admin-change-pwd-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const p1 = document.getElementById("adm-new-pwd").value;
      const p2 = document.getElementById("adm-confirm-pwd").value;
      if (p1.length < 8) return ui().showToast("Password must be at least 8 characters.", "error");
      if (p1 !== p2) return ui().showToast("Passwords do not match.", "error");
      const { error } = await db().getClient().auth.updateUser({ password: p1 });
      if (error) return ui().showToast(ui().friendlyError(error), "error");
      await logAudit("admin_password_changed", "profile", currentAdmin.id);
      ui().showToast("Administrator password updated successfully!", "success");
      e.target.reset();
    });
  }

  window.SkillnestAdmin = { initAdminPage };
})();
