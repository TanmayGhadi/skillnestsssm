/**
 * SKILLNEST — Client Dashboard, My Project Requests, Project History & Freelancer Review Modal
 */
(function initStudentModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let currentProfile = null;
  let allRequests = [];
  let activeFilter = "all";
  let feedbackTarget = null; // { consultationId, requestId, consultantId, consultantName, consultantMeta, topic, date }
  let selectedRating = 5;
  let selectedTags = new Set(["Practical Code Walkthrough"]);

  // ---------------- STUDENT DASHBOARD ----------------
  async function initStudentDashboard() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) {
      renderZeroDashboard();
      return;
    }

    // Personalize welcome banner
    const welcomeName = document.getElementById("student-welcome-name");
    const welcomeMeta = document.getElementById("student-welcome-meta");
    const welcomeAvatar = document.getElementById("student-welcome-avatar");
    if (welcomeName) {
      const firstName = currentProfile.full_name.split(" ")[0];
      welcomeName.textContent = `Welcome back, ${firstName}!`;
    }
    if (welcomeMeta) {
      const dept = currentProfile.department || "Student";
      const sem = currentProfile.semester || "Active Term";
      const college = currentProfile.college ? ` • ${currentProfile.college}` : "";
      welcomeMeta.textContent = `${dept} • ${sem}${college}`;
    }
    if (welcomeAvatar) {
      welcomeAvatar.innerHTML = ui().avatarHtml(currentProfile, currentProfile.avatar_url, "w-16 h-16", "rounded-full");
    }

    initFeedbackModalEvents();
    await loadDashboardData();
  }

  function renderZeroDashboard() {
    ["kpi-total-requests", "kpi-pending-requests", "kpi-accepted-requests", "kpi-completed-sessions"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = "0";
    });
    const tbody = document.getElementById("recent-requests-tbody");
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-10 text-center text-on-surface-variant">
            No project requests yet. <a href="/pages/explore-consultants.html" class="text-primary font-semibold hover:underline">Find freelancers</a> to start your first project.
          </td>
        </tr>
      `;
    }
  }

  async function loadDashboardData() {
    const client = db().getClient();
    if (!client || !currentProfile) return;

    try {
      const { data: requests, error } = await client
        .from("consultation_requests")
        .select(`
          *,
          consultant_profiles (
            id, headline, user_id,
            public_profiles!fk_consultant_public_profile (id, full_name, department, semester, avatar_url)
          ),
          consultations (
            id, completion_status, completed_at,
            reviews (id, rating, feedback)
          )
        `)
        .eq("student_id", currentProfile.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      allRequests = requests || [];

      // Compute real KPIs
      const total = allRequests.length;
      const pending = allRequests.filter((r) => r.status === "pending").length;
      const accepted = allRequests.filter((r) => r.status === "accepted").length;
      const completed = allRequests.filter((r) => r.status === "completed").length;

      setText("kpi-total-requests", total);
      setText("kpi-pending-requests", pending);
      setText("kpi-accepted-requests", accepted);
      setText("kpi-completed-sessions", completed);

      const nextAccepted = allRequests.find((r) => r.status === "accepted");
      setText(
        "kpi-accepted-sub",
        nextAccepted ? `Next: ${ui().formatDate(nextAccepted.preferred_date)}, ${nextAccepted.preferred_time}` : "No upcoming sessions scheduled"
      );
      setText("kpi-total-sub", total === 0 ? "Start by requesting a peer session" : `${total} total inquiry${total === 1 ? "" : "ies"} submitted`);

      renderDashboardFilterTabs();
      renderRecentRequestsTable();
      await loadRecommendedConsultants(client);
    } catch (err) {
      ui().showToast(ui().friendlyError(err, "Unable to load dashboard data."), "error");
    }
  }

  function renderDashboardFilterTabs() {
    const allCount = allRequests.length;
    const upcomingCount = allRequests.filter((r) => r.status === "pending" || r.status === "accepted").length;
    const completedCount = allRequests.filter((r) => r.status === "completed").length;

    setText("tab-count-all", allCount);
    setText("tab-count-upcoming", upcomingCount);
    setText("tab-count-completed", completedCount);

    document.querySelectorAll("[data-req-filter]").forEach((btn) => {
      btn.onclick = () => {
        activeFilter = btn.getAttribute("data-req-filter");
        document.querySelectorAll("[data-req-filter]").forEach((b) => {
          b.className = "px-3 py-1 rounded-full text-on-surface-variant hover:bg-surface-container font-label-sm text-label-sm transition-colors";
        });
        btn.className = "px-3 py-1 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold";
        renderRecentRequestsTable();
      };
    });
  }

  function renderRecentRequestsTable() {
    const tbody = document.getElementById("recent-requests-tbody");
    if (!tbody) return;

    let filtered = allRequests;
    if (activeFilter === "upcoming") {
      filtered = allRequests.filter((r) => r.status === "pending" || r.status === "accepted");
    } else if (activeFilter === "completed") {
      filtered = allRequests.filter((r) => r.status === "completed");
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-10 text-center text-on-surface-variant">
            <div class="flex flex-col items-center gap-2">
              <span class="material-symbols-outlined text-3xl text-outline">inbox</span>
              <span>No project requests in this view yet.</span>
              <a href="/pages/explore-consultants.html" class="mt-1 px-4 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-sm font-semibold">Find a Freelancer</a>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered
      .slice(0, 8)
      .map((req) => renderRequestTableRow(req))
      .join("");
  }

  function renderRequestTableRow(req) {
    const cp = req.consultant_profiles || {};
    const cProfile = cp.public_profiles || cp.profiles || {};
    const consultation = Array.isArray(req.consultations) ? req.consultations[0] : req.consultations;
    const review = consultation?.reviews ? (Array.isArray(consultation.reviews) ? consultation.reviews[0] : consultation.reviews) : null;

    let actionBtn = `<button type="button" onclick="window.SkillnestStudent.openRequestDetail('${req.id}')" class="px-3.5 py-1.5 rounded-lg bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold hover:bg-surface-container-high transition-colors">View Details</button>`;

    if (req.status === "completed" && consultation && !review) {
      actionBtn = `<button type="button" onclick="window.SkillnestStudent.openFeedbackForRequest('${req.id}')" class="px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary transition-colors">Review Freelancer</button>`;
    } else if (req.status === "completed" && review) {
      actionBtn = `<span class="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-container-low text-primary font-label-sm font-semibold"><span class="material-symbols-outlined text-sm text-[#D9A85B]" style="font-variation-settings:'FILL' 1;">star</span>${review.rating}.0 Reviewed</span>`;
    } else if (req.status === "pending") {
      actionBtn = `
        <div class="inline-flex items-center gap-1.5">
          <button type="button" onclick="window.SkillnestStudent.openRequestDetail('${req.id}')" class="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface font-label-sm font-semibold hover:bg-surface-container-high">Details</button>
          <button type="button" onclick="window.SkillnestStudent.cancelRequest('${req.id}')" class="px-3 py-1.5 rounded-lg bg-error-container/60 text-error font-label-sm font-semibold hover:bg-error-container">Cancel</button>
        </div>
      `;
    }

    return `
      <tr class="hover:bg-surface-container-low/60 transition-colors border-b border-surface-container/60 last:border-0">
        <td class="py-4 px-4">
          <div class="flex items-center gap-3">
            ${ui().avatarHtml(cProfile, cProfile.avatar_url, "w-10 h-10", "rounded-full")}
            <div class="flex flex-col">
              <a href="/pages/consultant-profile.html?id=${encodeURIComponent(cp.id || "")}" class="font-label-md text-label-md text-on-surface font-bold hover:text-primary">${ui().escapeHtml(cProfile.full_name || "Freelancer")}</a>
              <span class="font-body-sm text-body-sm text-on-surface-variant">${ui().escapeHtml(cProfile.department || "")}${cProfile.semester ? `, ${ui().escapeHtml(cProfile.semester)}` : ""}</span>
            </div>
          </div>
        </td>
        <td class="py-4 px-4">
          <span class="inline-flex items-center px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm">
            ${ui().escapeHtml(req.title)}
          </span>
        </td>
        <td class="py-4 px-4 font-body-md text-body-md text-on-surface">${ui().formatDate(req.created_at)}</td>
        <td class="py-4 px-4">
          <div class="flex items-center gap-1.5 text-on-surface font-semibold">
            <span class="material-symbols-outlined text-sm text-primary">calendar_today</span>
            <span>${ui().formatDate(req.preferred_date)}, ${ui().escapeHtml(req.preferred_time)}</span>
          </div>
        </td>
        <td class="py-4 px-4">${ui().statusBadgeHtml(req.status)}</td>
        <td class="py-4 px-4 text-right">${actionBtn}</td>
      </tr>
    `;
  }

  async function loadRecommendedConsultants(client) {
    const grid = document.getElementById("recommended-consultants-grid");
    if (!grid) return;

    const { data: consultants, error } = await client
      .from("consultant_profiles")
      .select(`
        id, user_id, headline, availability_text, approval_status,
        public_profiles!fk_consultant_public_profile!inner (id, full_name, department, semester, avatar_url, is_active_account),
        consultant_skills (skills(skill_name))
      `)
      .eq("is_active", true)
      .eq("public_profiles.is_active_account", true)
      .neq("user_id", currentProfile.id)
      .limit(6);

    if (error || !consultants || consultants.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full bg-surface-container-lowest rounded-2xl p-space-lg text-center text-on-surface-variant shadow-sm">
          No student freelancers available yet. Check back soon or browse the freelancer directory.
        </div>
      `;
      return;
    }

    // Prioritize same department
    const sorted = [...consultants].sort((a, b) => {
      const ap = a.public_profiles || a.profiles || {};
      const bp = b.public_profiles || b.profiles || {};
      const aMatch = ap.department === currentProfile.department ? 1 : 0;
      const bMatch = bp.department === currentProfile.department ? 1 : 0;
      return bMatch - aMatch;
    }).slice(0, 3);

    const cIds = sorted.map((c) => c.id);
    const { data: reviews } = await client.from("reviews").select("consultant_id, rating").in("consultant_id", cIds);
    const ratingMap = {};
    (reviews || []).forEach((r) => {
      if (!ratingMap[r.consultant_id]) ratingMap[r.consultant_id] = { sum: 0, count: 0 };
      ratingMap[r.consultant_id].sum += r.rating;
      ratingMap[r.consultant_id].count += 1;
    });

    grid.innerHTML = sorted
      .map((c) => {
        const p = c.public_profiles || c.profiles || {};
        const stats = ratingMap[c.id] || { sum: 0, count: 0 };
        const avg = stats.count > 0 ? (stats.sum / stats.count).toFixed(1) : "New";
        const skills = (c.consultant_skills || []).map((cs) => cs.skills?.skill_name).filter(Boolean);

        return `
          <div class="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm flex flex-col justify-between hover:shadow-md hover:-translate-y-0.5 transition-all">
            <div class="flex flex-col gap-space-md">
              <div class="flex items-start justify-between">
                <div class="flex items-center gap-3">
                  ${ui().avatarHtml(p, p.avatar_url, "w-12 h-12", "rounded-full")}
                  <div class="flex flex-col">
                    <div class="flex items-center gap-1">
                      <span class="font-label-md text-label-md text-on-surface font-bold">${ui().escapeHtml(p.full_name)}</span>
                      ${c.approval_status === "approved" ? `<span class="material-symbols-outlined text-primary text-sm" title="Verified Campus Mentor">verified</span>` : ""}
                    </div>
                    <span class="font-body-sm text-body-sm text-on-surface-variant">${ui().escapeHtml(p.semester || "")} ${ui().escapeHtml(p.department || "")}</span>
                  </div>
                </div>
                <div class="flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold">
                  <span class="material-symbols-outlined text-sm text-tertiary-container" style="font-variation-settings:'FILL' 1;">star</span>
                  <span>${avg}</span>
                  <span class="text-on-surface-variant font-normal">(${stats.count})</span>
                </div>
              </div>
              <div class="flex flex-col gap-1.5">
                <span class="font-label-sm text-label-sm text-primary font-semibold uppercase tracking-wider">${ui().escapeHtml(c.headline || "Student Freelancer")}</span>
                <div class="flex flex-wrap gap-1.5">
                  ${skills.length > 0
                    ? skills.slice(0, 3).map((s, idx) => `<span class="px-2.5 py-1 rounded-full ${idx === 0 ? "bg-secondary-container text-on-secondary-container font-medium" : "bg-surface-container text-on-surface"} font-label-sm text-label-sm">${ui().escapeHtml(s)}</span>`).join("")
                    : `<span class="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm">Freelance Services</span>`
                  }
                </div>
              </div>
              <div class="flex items-center gap-2 pt-space-xs text-on-surface-variant font-body-sm text-body-sm">
                <span class="w-2 h-2 rounded-full bg-primary"></span>
                <span>${ui().escapeHtml(c.availability_text || "Available")}</span>
              </div>
            </div>
            <div class="mt-space-lg pt-space-md flex items-center gap-space-sm">
              <a href="/pages/consultant-profile.html?id=${encodeURIComponent(c.id)}" class="flex-1 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-label-md text-label-md font-semibold transition-colors text-center">
                Freelancer Profile
              </a>
              <a href="/pages/consultation-request.html?consultant=${encodeURIComponent(c.id)}" class="flex-1 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md font-semibold transition-colors text-center">
                Hire
              </a>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ---------------- MY REQUESTS PAGE ----------------
  async function initMyRequestsPage() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) return;

    initFeedbackModalEvents();
    await loadMyRequests();

    const searchInput = document.getElementById("my-requests-search");
    if (searchInput) {
      searchInput.addEventListener("input", renderMyRequestsList);
    }

    document.querySelectorAll("[data-status-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.getAttribute("data-status-tab");
        document.querySelectorAll("[data-status-tab]").forEach((b) => {
          b.className = "px-3.5 py-2 rounded-lg text-on-surface-variant hover:bg-surface-container font-label-md text-label-md font-semibold whitespace-nowrap";
        });
        btn.className = "px-3.5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md text-label-md font-semibold whitespace-nowrap";
        renderMyRequestsList();
      });
    });
  }

  async function loadMyRequests() {
    const client = db().getClient();
    if (!client || !currentProfile) return;
    const { data, error } = await client
      .from("consultation_requests")
      .select(`
        *,
        consultant_profiles (
          id, headline, user_id,
          public_profiles!fk_consultant_public_profile (id, full_name, department, semester, avatar_url)
        ),
        consultations (
          id, completion_status, completed_at, session_notes,
          reviews (id, rating, feedback)
        )
      `)
      .eq("student_id", currentProfile.id)
      .order("created_at", { ascending: false });

    if (error) {
      ui().showToast(ui().friendlyError(error, "Unable to load your consultation requests."), "error");
      return;
    }
    allRequests = data || [];
    renderMyRequestsList();

    const params = new URLSearchParams(window.location.search);
    const openId = params.get("id");
    if (openId) openRequestDetail(openId);
  }

  function renderMyRequestsList() {
    const container = document.getElementById("my-requests-list");
    if (!container) return;

    const query = (document.getElementById("my-requests-search")?.value || "").trim().toLowerCase();
    const filtered = allRequests.filter((r) => {
      const matchesStatus = activeFilter === "all" || r.status === activeFilter;
      const cProf = r.consultant_profiles?.public_profiles || r.consultant_profiles?.profiles || {};
      const cName = cProf.full_name || "";
      const matchesQuery =
        !query ||
        r.title.toLowerCase().includes(query) ||
        r.topic.toLowerCase().includes(query) ||
        cName.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="bg-surface-container-lowest rounded-2xl p-space-xl text-center flex flex-col items-center gap-3 shadow-sm">
          <span class="material-symbols-outlined text-4xl text-outline">mark_email_unread</span>
          <h3 class="font-headline-sm font-bold text-on-surface">No Project Requests Found</h3>
          <p class="font-body-sm text-on-surface-variant max-w-md">You have no requests matching this filter. Browse available student freelancers to start a project.</p>
          <a href="/pages/explore-consultants.html" class="px-5 py-2.5 rounded-xl bg-primary-container text-on-primary font-label-md font-semibold hover:bg-primary transition-colors">Find Freelancers</a>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered
      .map((req) => {
        const cp = req.consultant_profiles || {};
        const cProf = cp.public_profiles || cp.profiles || {};
        const consultation = Array.isArray(req.consultations) ? req.consultations[0] : req.consultations;
        const review = consultation?.reviews ? (Array.isArray(consultation.reviews) ? consultation.reviews[0] : consultation.reviews) : null;

        return `
          <article class="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
            <div class="flex flex-wrap items-start justify-between gap-space-sm">
              <div class="flex items-center gap-3">
                ${ui().avatarHtml(cProf, cProf.avatar_url, "w-12 h-12", "rounded-xl")}
                <div>
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3 class="font-headline-sm text-headline-sm font-bold text-on-surface">${ui().escapeHtml(req.title)}</h3>
                    ${ui().statusBadgeHtml(req.status)}
                  </div>
                  <p class="font-body-sm text-body-sm text-on-surface-variant">
                    Freelancer: <a href="/pages/consultant-profile.html?id=${encodeURIComponent(cp.id || "")}" class="text-primary font-semibold hover:underline">${ui().escapeHtml(cProf.full_name || "Freelancer")}</a>
                    • ${ui().escapeHtml(req.topic)}
                  </p>
                </div>
              </div>
              <span class="font-label-sm text-outline">Submitted ${ui().formatDate(req.created_at)}</span>
            </div>

            <div class="bg-surface-container-low rounded-xl p-space-md flex flex-col gap-2">
              <div class="flex flex-wrap items-center gap-4 font-label-sm text-on-surface">
                <span class="flex items-center gap-1.5"><span class="material-symbols-outlined text-primary text-base">calendar_today</span>${ui().formatDate(req.preferred_date)} • ${ui().escapeHtml(req.preferred_time)}</span>
                <span class="flex items-center gap-1.5"><span class="material-symbols-outlined text-primary text-base">${req.mode === "online" ? "videocam" : "local_library"}</span>${req.mode === "online" ? "Remote / Online" : "On-Campus Meet"}</span>
                ${req.alternate_slot ? `<span class="text-tertiary font-semibold">Suggested Alternate: ${ui().escapeHtml(req.alternate_slot)}</span>` : ""}
              </div>
              <p class="font-body-sm text-body-sm text-on-surface-variant">${ui().escapeHtml(req.description)}</p>
              ${req.status_note ? `<p class="font-body-sm text-body-sm text-primary bg-surface-container-lowest p-2.5 rounded-lg"><strong>Freelancer Note:</strong> ${ui().escapeHtml(req.status_note)}</p>` : ""}
              ${req.meeting_link && req.status === "accepted" ? `<p class="font-body-sm text-primary font-semibold">Project Sync Link: <a href="${ui().escapeHtml(req.meeting_link)}" target="_blank" rel="noopener noreferrer" class="underline">${ui().escapeHtml(req.meeting_link)}</a></p>` : ""}
            </div>

            <div class="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onclick="window.SkillnestStudent.openRequestDetail('${req.id}')" class="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-semibold transition-colors">
                View Project Details
              </button>
              ${req.status === "pending" ? `
                <button type="button" onclick="window.SkillnestStudent.cancelRequest('${req.id}')" class="px-4 py-2 rounded-lg bg-error-container text-on-error-container hover:bg-error hover:text-on-error font-label-md text-label-md font-semibold transition-colors">
                  Cancel Request
                </button>` : ""}
              ${req.status === "completed" && consultation && !review ? `
                <button type="button" onclick="window.SkillnestStudent.openFeedbackForRequest('${req.id}')" class="px-4 py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-md text-label-md font-semibold transition-colors flex items-center gap-1.5">
                  <span class="material-symbols-outlined text-base">rate_review</span>
                  Review Freelancer
                </button>` : ""}
            </div>
          </article>
        `;
      })
      .join("");
  }

  // ---------------- CONSULTATION HISTORY PAGE ----------------
  async function initHistoryPage() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) return;

    initFeedbackModalEvents();
    const client = db().getClient();
    if (!client) return;

    const { data, error } = await client
      .from("consultation_requests")
      .select(`
        *,
        consultant_profiles (
          id, headline, user_id,
          public_profiles!fk_consultant_public_profile (id, full_name, department, semester, avatar_url)
        ),
        consultations (
          id, completion_status, completed_at, session_notes, duration_minutes,
          reviews (id, rating, feedback, created_at)
        )
      `)
      .eq("student_id", currentProfile.id)
      .in("status", ["completed", "rejected", "cancelled"])
      .order("updated_at", { ascending: false });

    if (error) {
      ui().showToast(ui().friendlyError(error, "Unable to load consultation history."), "error");
      return;
    }

    allRequests = data || [];
    renderHistoryList();

    const params = new URLSearchParams(window.location.search);
    const reviewReqId = params.get("review");
    if (reviewReqId) {
      openFeedbackForRequest(reviewReqId);
    }
  }

  function renderHistoryList() {
    const container = document.getElementById("history-list");
    if (!container) return;

    if (allRequests.length === 0) {
      container.innerHTML = `
        <div class="bg-surface-container-lowest rounded-2xl p-space-xl text-center flex flex-col items-center gap-3 shadow-sm">
          <span class="material-symbols-outlined text-4xl text-outline">history</span>
          <h3 class="font-headline-sm font-bold text-on-surface">No Project History Yet</h3>
          <p class="font-body-sm text-on-surface-variant max-w-md">Once your freelance projects are completed or closed, they will appear here with delivery summaries and reviews.</p>
          <a href="/pages/explore-consultants.html" class="px-5 py-2.5 rounded-xl bg-primary-container text-on-primary font-label-md font-semibold">Find Freelancers</a>
        </div>
      `;
      return;
    }

    container.innerHTML = allRequests
      .map((req) => {
        const cp = req.consultant_profiles || {};
        const cProf = cp.public_profiles || cp.profiles || {};
        const consultation = Array.isArray(req.consultations) ? req.consultations[0] : req.consultations;
        const review = consultation?.reviews ? (Array.isArray(consultation.reviews) ? consultation.reviews[0] : consultation.reviews) : null;

        return `
          <div class="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                ${ui().avatarHtml(cProf, cProf.avatar_url, "w-12 h-12", "rounded-full")}
                <div>
                  <h3 class="font-headline-sm font-bold text-on-surface">${ui().escapeHtml(req.title)}</h3>
                  <p class="font-body-sm text-on-surface-variant">Freelancer: <strong>${ui().escapeHtml(cProf.full_name || "Freelancer")}</strong> • ${ui().escapeHtml(req.topic)}</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                ${ui().statusBadgeHtml(req.status)}
                <span class="font-label-sm text-outline">${ui().formatDate(consultation?.completed_at || req.updated_at)}</span>
              </div>
            </div>
            ${consultation?.session_notes ? `<div class="p-3 rounded-lg bg-surface-container-low font-body-sm text-on-surface-variant"><strong>Delivery Summary:</strong> ${ui().escapeHtml(consultation.session_notes)}</div>` : ""}
            ${review ? `
              <div class="p-3 rounded-lg bg-secondary-container/40 flex flex-col gap-1">
                <div class="flex items-center gap-1 text-[#D9A85B]">
                  ${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}
                  <span class="text-on-surface font-label-sm font-bold ml-1">${review.rating}.0 / 5.0</span>
                </div>
                <p class="font-body-sm text-on-surface italic">“${ui().escapeHtml(review.feedback)}”</p>
              </div>
            ` : req.status === "completed" && consultation ? `
              <div class="flex justify-end">
                <button type="button" onclick="window.SkillnestStudent.openFeedbackForRequest('${req.id}')" class="px-4 py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-md font-semibold flex items-center gap-1.5">
                  <span class="material-symbols-outlined text-base">star</span>
                  Review Freelancer
                </button>
              </div>
            ` : ""}
          </div>
        `;
      })
      .join("");
  }

  // ---------------- REQUEST DETAIL MODAL & ACTIONS ----------------
  async function openRequestDetail(requestId) {
    const req = allRequests.find((r) => r.id === requestId);
    if (!req) return;
    const cp = req.consultant_profiles || {};
    const cProf = cp.public_profiles || cp.profiles || {};
    const consultation = Array.isArray(req.consultations) ? req.consultations[0] : req.consultations;
    const review = consultation?.reviews ? (Array.isArray(consultation.reviews) ? consultation.reviews[0] : consultation.reviews) : null;

    let attachHtml = "";
    if (req.attachment_url) {
      const signed = await db().getSignedAttachmentUrl(req.attachment_url);
      attachHtml = `
        <div class="p-3 rounded-lg bg-surface-container-low flex items-center justify-between">
          <span class="font-label-sm font-semibold text-on-surface flex items-center gap-1.5"><span class="material-symbols-outlined text-primary text-base">attachment</span>${ui().escapeHtml(req.attachment_name || "Attachment")}</span>
          ${signed ? `<a href="${ui().escapeHtml(signed)}" target="_blank" rel="noopener noreferrer" class="text-primary font-label-sm font-bold hover:underline">Download</a>` : ""}
        </div>
      `;
    }

    const overlay = document.createElement("div");
    overlay.className = "fixed inset-0 z-[95] bg-[#173F35]/40 backdrop-blur-sm flex items-center justify-center p-4";
    overlay.innerHTML = `
      <div class="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl overflow-hidden flex flex-col sn-fade-in">
        <div class="bg-surface-container-low px-6 py-4 flex items-center justify-between border-b border-surface-variant">
          <div>
            <h3 class="font-headline-sm font-bold text-on-surface">Project Request Details</h3>
            <p class="font-body-sm text-on-surface-variant">${ui().escapeHtml(req.topic)}</p>
          </div>
          <button type="button" data-close class="p-1.5 rounded-full text-outline hover:text-on-surface hover:bg-surface-container"><span class="material-symbols-outlined">close</span></button>
        </div>
        <div class="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-3">
              ${ui().avatarHtml(cProf, cProf.avatar_url, "w-11 h-11", "rounded-full")}
              <div>
                <p class="font-label-md font-bold text-on-surface">${ui().escapeHtml(cProf.full_name || "Freelancer")}</p>
                <p class="font-body-sm text-on-surface-variant">${ui().escapeHtml(cProf.department || "")} ${ui().escapeHtml(cProf.semester || "")}</p>
              </div>
            </div>
            ${ui().statusBadgeHtml(req.status)}
          </div>
          <div>
            <span class="font-label-sm uppercase text-outline">Project Title</span>
            <p class="font-label-md font-bold text-on-surface mt-0.5">${ui().escapeHtml(req.title)}</p>
          </div>
          <div>
            <span class="font-label-sm uppercase text-outline">Project Brief</span>
            <p class="font-body-sm text-on-surface-variant mt-0.5 leading-relaxed">${ui().escapeHtml(req.description)}</p>
          </div>
          <div class="grid grid-cols-2 gap-3 p-3 rounded-xl bg-surface-container-low font-body-sm">
            <div><span class="text-outline block text-[11px]">Kickoff Schedule</span><strong>${ui().formatDate(req.preferred_date)} • ${ui().escapeHtml(req.preferred_time)}</strong></div>
            <div><span class="text-outline block text-[11px]">Mode</span><strong>${req.mode === "online" ? "Remote / Online" : "On-Campus Meet"}</strong></div>
          </div>
          ${req.status_note ? `<div class="p-3 rounded-lg bg-surface-container text-body-sm"><strong>Freelancer Note:</strong> ${ui().escapeHtml(req.status_note)}</div>` : ""}
          ${req.alternate_slot ? `<div class="p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-body-sm"><strong>Alternate Slot Suggested:</strong> ${ui().escapeHtml(req.alternate_slot)}</div>` : ""}
          ${attachHtml}
        </div>
        <div class="px-6 py-4 bg-surface-container-low border-t border-surface-variant flex justify-end gap-2">
          ${req.status === "completed" && consultation && !review ? `<button type="button" data-rate class="px-4 py-2 rounded-lg bg-primary text-on-primary font-label-md font-semibold">Review Freelancer</button>` : ""}
          <button type="button" data-close class="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md font-semibold">Close</button>
        </div>
      </div>
    `;

    overlay.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => overlay.remove()));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
    const rateBtn = overlay.querySelector("[data-rate]");
    if (rateBtn) {
      rateBtn.addEventListener("click", () => {
        overlay.remove();
        openFeedbackForRequest(req.id);
      });
    }
    document.body.appendChild(overlay);
  }

  async function cancelRequest(requestId) {
    const ok = await ui().confirmAction({
      title: "Cancel Project Request?",
      message: "Are you sure you want to cancel this pending request? The freelancer will be notified.",
      confirmText: "Yes, Cancel Request",
      danger: true
    });
    if (!ok) return;

    const client = db().getClient();
    const { error } = await client
      .from("consultation_requests")
      .update({ status: "cancelled" })
      .eq("id", requestId)
      .eq("student_id", currentProfile.id);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Unable to cancel this request."), "error");
      return;
    }
    ui().showToast("Consultation request cancelled.", "info");
    if (document.getElementById("recent-requests-tbody")) await loadDashboardData();
    if (document.getElementById("my-requests-list")) await loadMyRequests();
  }

  // ---------------- FEEDBACK & RATING MODAL ----------------
  function initFeedbackModalEvents() {
    const modal = document.getElementById("feedback-modal");
    if (!modal) return;

    modal.querySelectorAll("[data-close-feedback]").forEach((btn) => {
      btn.addEventListener("click", closeFeedbackModal);
    });

    // Star buttons
    modal.querySelectorAll("[data-star-value]").forEach((starBtn) => {
      starBtn.addEventListener("click", () => {
        selectedRating = Number(starBtn.getAttribute("data-star-value"));
        updateStarVisuals();
      });
    });

    // Tag chips
    modal.querySelectorAll("[data-feedback-tag]").forEach((tagBtn) => {
      tagBtn.addEventListener("click", () => {
        const tag = tagBtn.getAttribute("data-feedback-tag");
        if (selectedTags.has(tag)) {
          selectedTags.delete(tag);
          tagBtn.className = "px-3 py-1 rounded-full bg-surface-container-low text-on-surface text-xs font-medium hover:bg-surface-container border border-surface-variant transition-colors flex items-center gap-1.5";
        } else {
          selectedTags.add(tag);
          tagBtn.className = "px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-medium border border-secondary-container transition-colors flex items-center gap-1.5";
        }
      });
    });

    const textarea = document.getElementById("consultant-review-text");
    const counter = document.getElementById("feedback-char-count");
    if (textarea && counter) {
      textarea.addEventListener("input", () => {
        counter.textContent = `${textarea.value.length} / 500 characters`;
      });
    }

    const submitBtn = document.getElementById("submit-feedback-btn");
    if (submitBtn) {
      submitBtn.addEventListener("click", submitFeedback);
    }
  }

  function updateStarVisuals() {
    const labels = {
      1: "1.0 - Needs Improvement",
      2: "2.0 - Below Expectations",
      3: "3.0 - Good Delivery",
      4: "4.0 - Great Collaboration",
      5: "5.0 - Exceptional Delivery"
    };
    const labelEl = document.getElementById("feedback-rating-label");
    if (labelEl) labelEl.textContent = labels[selectedRating] || labels[5];

    document.querySelectorAll("[data-star-value]").forEach((btn) => {
      const val = Number(btn.getAttribute("data-star-value"));
      const icon = btn.querySelector(".material-symbols-outlined");
      if (val <= selectedRating) {
        icon.classList.add("text-[#D9A85B]");
        icon.classList.remove("text-outline-variant");
        icon.style.fontVariationSettings = "'FILL' 1";
      } else {
        icon.classList.remove("text-[#D9A85B]");
        icon.classList.add("text-outline-variant");
        icon.style.fontVariationSettings = "'FILL' 0";
      }
    });
  }

  function openFeedbackForRequest(requestId) {
    const req = allRequests.find((r) => r.id === requestId);
    if (!req) return;
    const consultation = Array.isArray(req.consultations) ? req.consultations[0] : req.consultations;
    if (!consultation || consultation.completion_status !== "completed") {
      ui().showToast("Reviews can only be submitted after the project is marked completed.", "warning");
      return;
    }

    const cp = req.consultant_profiles || {};
    const cProf = cp.public_profiles || cp.profiles || {};
    feedbackTarget = {
      consultationId: consultation.id,
      requestId: req.id,
      consultantId: cp.id,
      consultantName: cProf.full_name || "Freelancer",
      consultantMeta: `${cProf.semester || ""} ${cProf.department || ""}`.trim(),
      avatarUrl: cProf.avatar_url || "",
      topic: req.title,
      date: ui().formatDate(consultation.completed_at || req.preferred_date)
    };

    const modal = document.getElementById("feedback-modal");
    if (!modal) return;

    setText("feedback-modal-title", `Review ${feedbackTarget.consultantName}`);
    setText("feedback-modal-subtitle", `Project: ${feedbackTarget.topic} • ${feedbackTarget.date}`);
    setText("feedback-consultant-name", feedbackTarget.consultantName);
    setText("feedback-consultant-meta", feedbackTarget.consultantMeta || "Student Freelancer");
    const avatarBox = document.getElementById("feedback-consultant-avatar");
    if (avatarBox) avatarBox.innerHTML = ui().avatarHtml(feedbackTarget.consultantName, feedbackTarget.avatarUrl, "w-12 h-12", "rounded-full");

    selectedRating = 5;
    updateStarVisuals();
    const textarea = document.getElementById("consultant-review-text");
    if (textarea) textarea.value = "";
    setText("feedback-char-count", "0 / 500 characters");

    modal.classList.remove("hidden");
  }

  function closeFeedbackModal() {
    const modal = document.getElementById("feedback-modal");
    if (modal) modal.classList.add("hidden");
    feedbackTarget = null;
  }

  async function submitFeedback() {
    if (!feedbackTarget || !currentProfile) return;
    const textarea = document.getElementById("consultant-review-text");
    const feedback = (textarea?.value || "").trim();
    if (feedback.length < 5) {
      ui().showToast("Please write a brief testimonial (at least 5 characters).", "warning");
      return;
    }

    const isPublic = document.getElementById("feedback-public-checkbox")?.checked ?? true;
    const depth = Number(document.getElementById("dim-depth")?.value || 5);
    const approach = Number(document.getElementById("dim-approach")?.value || 5);
    const punctuality = Number(document.getElementById("dim-punctuality")?.value || 5);

    const btn = document.getElementById("submit-feedback-btn");
    btn.disabled = true;
    btn.textContent = "Submitting...";

    try {
      const client = db().getClient();
      const { error } = await client.from("reviews").insert({
        consultation_id: feedbackTarget.consultationId,
        student_id: currentProfile.id,
        consultant_id: feedbackTarget.consultantId,
        rating: selectedRating,
        conceptual_depth: depth,
        approachability: approach,
        punctuality: punctuality,
        tags: Array.from(selectedTags),
        feedback,
        is_public: isPublic
      });
      if (error) throw error;

      ui().showToast("Thank you! Your freelancer review has been published (+15 Reputation Points).", "success");
      closeFeedbackModal();
      if (document.getElementById("recent-requests-tbody")) await loadDashboardData();
      if (document.getElementById("my-requests-list")) await loadMyRequests();
      if (document.getElementById("history-list")) location.reload();
    } catch (err) {
      ui().showToast(ui().friendlyError(err, "Unable to submit review right now."), "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span class="material-symbols-outlined text-base">verified</span>Submit Review`;
    }
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  window.SkillnestStudent = {
    initStudentDashboard,
    initMyRequestsPage,
    initHistoryPage,
    openRequestDetail,
    openFeedbackForRequest,
    cancelRequest
  };
})();

