/**
 * SKILLNEST — Find Student Freelancers Module
 * Real-time search, category/department/semester/active filtering, sorting, and pagination.
 */
(function initExploreModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let allConsultants = [];
  let filteredConsultants = [];
  let currentPage = 1;
  const pageSize = 6;

  function isBoostActive(c) {
    if (!c || !c.is_boosted) return false;
    const now = Date.now();
    if (c.boost_starts_at && new Date(c.boost_starts_at).getTime() > now) return false;
    if (c.boost_expires_at && new Date(c.boost_expires_at).getTime() <= now) return false;
    return true;
  }

  async function initExplorePage() {
    const profile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!profile) return;

    // Read query params (?q=..., ?category=...)
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get("q") || "";
    const catParam = params.get("category") || "";

    const searchInput = document.getElementById("searchInput");
    const categorySelect = document.getElementById("filterCategory");
    const deptSelect = document.getElementById("filterDepartment");
    const semSelect = document.getElementById("filterSemester");
    const activeOnlyCheck = document.getElementById("filterActiveOnly");
    const sortSelect = document.getElementById("sortConsultants");

    if (searchInput && qParam) searchInput.value = qParam;

    await loadSkillsIntoFilter(categorySelect, catParam);
    await fetchConsultants();

    // Event bindings
    [searchInput, categorySelect, deptSelect, semSelect, activeOnlyCheck, sortSelect].forEach((el) => {
      if (!el) return;
      const evt = el.tagName === "INPUT" && el.type === "text" ? "input" : "change";
      el.addEventListener(evt, () => {
        currentPage = 1;
        applyFiltersAndRender();
      });
    });

    const clearBtn = document.getElementById("clearFiltersBtn");
    const resetEmptyBtn = document.getElementById("resetFromEmptyBtn");
    const clearAll = () => {
      if (searchInput) searchInput.value = "";
      if (categorySelect) categorySelect.value = "";
      if (deptSelect) deptSelect.value = "";
      if (semSelect) semSelect.value = "";
      if (activeOnlyCheck) activeOnlyCheck.checked = true;
      currentPage = 1;
      applyFiltersAndRender();
    };
    if (clearBtn) clearBtn.addEventListener("click", clearAll);
    if (resetEmptyBtn) resetEmptyBtn.addEventListener("click", clearAll);
  }

  async function loadSkillsIntoFilter(selectEl, defaultCategory) {
    if (!selectEl) return;
    if (!db().isConfigured()) return;

    const client = db().getClient();
    const { data: skills } = await client
      .from("skills")
      .select("category")
      .eq("is_active", true)
      .order("category");

    const categories = [...new Set((skills || []).map((s) => s.category))];
    selectEl.innerHTML = `<option value="">All Categories</option>` +
      categories.map((cat) => `<option value="${ui().escapeHtml(cat)}">${ui().escapeHtml(cat)}</option>`).join("");

    if (defaultCategory) {
      selectEl.value = defaultCategory;
    }
  }

  async function fetchConsultants() {
    const grid = document.getElementById("consultantGrid");
    if (!db().isConfigured()) {
      allConsultants = [];
      applyFiltersAndRender();
      return;
    }

    try {
      const client = db().getClient();
      let queryRes = await client
        .from("consultant_profiles")
        .select(`
          id, user_id, headline, introduction, expertise, availability, availability_text, approval_status, is_active, is_featured, is_boosted, boost_starts_at, boost_expires_at, created_at,
          public_profiles!fk_consultant_public_profile!inner (id, full_name, college, department, semester, avatar_url, is_active_account),
          consultant_skills (
            skills (id, skill_name, category)
          )
        `)
        .eq("public_profiles.is_active_account", true)
        .neq("approval_status", "rejected");

      if (queryRes.error) {
        queryRes = await client
          .from("consultant_profiles")
          .select(`
            id, user_id, headline, introduction, expertise, availability, availability_text, approval_status, is_active, created_at,
            public_profiles!fk_consultant_public_profile!inner (id, full_name, college, department, semester, avatar_url, is_active_account),
            consultant_skills (
              skills (id, skill_name, category)
            )
          `)
          .eq("public_profiles.is_active_account", true)
          .neq("approval_status", "rejected");
      }

      const { data: consultants, error } = queryRes;

      if (error) throw error;

      const list = consultants || [];
      // Fetch ratings & completed counts
      const cIds = list.map((c) => c.id);
      let ratingMap = {};
      let completedMap = {};

      if (cIds.length > 0) {
        const [{ data: reviews }, { data: completedReqs }] = await Promise.all([
          client.from("reviews").select("consultant_id, rating").in("consultant_id", cIds),
          client.from("consultation_requests").select("consultant_id").eq("status", "completed").in("consultant_id", cIds)
        ]);

        (reviews || []).forEach((r) => {
          if (!ratingMap[r.consultant_id]) ratingMap[r.consultant_id] = { sum: 0, count: 0 };
          ratingMap[r.consultant_id].sum += r.rating;
          ratingMap[r.consultant_id].count += 1;
        });

        (completedReqs || []).forEach((cr) => {
          completedMap[cr.consultant_id] = (completedMap[cr.consultant_id] || 0) + 1;
        });
      }

      allConsultants = list.map((c) => {
        const p = c.public_profiles || c.profiles || {};
        c.profiles = p;
        const stats = ratingMap[c.id] || { sum: 0, count: 0 };
        return {
          ...c,
          avgRating: stats.count > 0 ? stats.sum / stats.count : 0,
          reviewCount: stats.count,
          completedSessions: completedMap[c.id] || 0,
          skillNames: (c.consultant_skills || []).map((cs) => cs.skills?.skill_name).filter(Boolean),
          categories: [...new Set((c.consultant_skills || []).map((cs) => cs.skills?.category).filter(Boolean))]
        };
      });

      updateHeroStats();
      applyFiltersAndRender();
    } catch (err) {
      ui().showToast(ui().friendlyError(err, "Unable to load freelancers right now."), "error");
      if (grid) grid.innerHTML = "";
    }
  }

  function updateHeroStats() {
    const activeCount = allConsultants.filter((c) => c.is_active).length;
    const totalReviews = allConsultants.reduce((acc, c) => acc + c.reviewCount, 0);
    const weightedSum = allConsultants.reduce((acc, c) => acc + c.avgRating * c.reviewCount, 0);
    const avgAll = totalReviews > 0 ? (weightedSum / totalReviews).toFixed(2) : "—";
    const totalCompleted = allConsultants.reduce((acc, c) => acc + c.completedSessions, 0);

    const elActive = document.getElementById("stat-available-now");
    const elCompleted = document.getElementById("stat-completed-total");
    const elRating = document.getElementById("stat-avg-rating");
    if (elActive) elActive.textContent = String(activeCount);
    if (elCompleted) elCompleted.textContent = String(totalCompleted);
    if (elRating) elRating.textContent = String(avgAll);
  }

  function applyFiltersAndRender() {
    const query = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
    const category = document.getElementById("filterCategory")?.value || "";
    const dept = document.getElementById("filterDepartment")?.value || "";
    const sem = document.getElementById("filterSemester")?.value || "";
    const activeOnly = document.getElementById("filterActiveOnly")?.checked ?? true;
    const sortBy = document.getElementById("sortConsultants")?.value || "rating";

    filteredConsultants = allConsultants.filter((c) => {
      const p = c.profiles || {};
      if (activeOnly && !c.is_active) return false;
      if (category && !c.categories.includes(category)) return false;
      if (dept && p.department !== dept) return false;
      if (sem && p.semester !== sem) return false;

      if (query) {
        const haystack = [
          p.full_name,
          p.department,
          c.headline,
          c.introduction,
          c.expertise,
          ...c.skillNames,
          ...c.categories
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    // Sort (actively boosted first, then featured, then selected criteria)
    filteredConsultants.sort((a, b) => {
      const aBoost = isBoostActive(a) ? 2 : a.is_featured ? 1 : 0;
      const bBoost = isBoostActive(b) ? 2 : b.is_featured ? 1 : 0;
      if (bBoost !== aBoost) return bBoost - aBoost;
      if (sortBy === "sessions") return b.completedSessions - a.completedSessions;
      if (sortBy === "semester") {
        const semNum = (s) => parseInt(String(s || "0").replace(/\D/g, ""), 10) || 0;
        return semNum(b.profiles?.semester) - semNum(a.profiles?.semester);
      }
      // Default: highest rating, then verified, then sessions
      if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
      return b.completedSessions - a.completedSessions;
    });

    renderActiveFilterTags({ query, category, dept, sem, activeOnly });
    renderGridPage();
  }

  function renderActiveFilterTags({ query, category, dept, sem, activeOnly }) {
    const row = document.getElementById("activeTagsRow");
    if (!row) return;

    const chips = [];
    if (query) chips.push(`Search: "${ui().escapeHtml(query)}"`);
    if (category) chips.push(`Category: ${ui().escapeHtml(category)}`);
    if (dept) chips.push(`Dept: ${ui().escapeHtml(dept)}`);
    if (sem) chips.push(`Semester: ${ui().escapeHtml(sem)}`);
    if (activeOnly) chips.push("Active Only");

    row.innerHTML = `
      <span class="font-label-sm text-label-sm text-on-surface-variant">Active Filters:</span>
      ${chips.length > 0
        ? chips.map((ch) => `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">${ch}</span>`).join("")
        : `<span class="font-body-sm text-on-surface-variant">None</span>`
      }
      <span class="font-body-sm text-body-sm text-on-surface-variant ml-auto">
        Showing <span class="font-semibold text-on-surface">${filteredConsultants.length}</span> freelancer${filteredConsultants.length === 1 ? "" : "s"}
      </span>
    `;
  }

  function renderGridPage() {
    const grid = document.getElementById("consultantGrid");
    const emptyState = document.getElementById("emptyStateContainer");
    const paginationBar = document.getElementById("paginationBar");
    if (!grid || !emptyState) return;

    if (filteredConsultants.length === 0) {
      grid.classList.add("hidden");
      emptyState.classList.remove("hidden");
      emptyState.classList.add("flex");
      if (paginationBar) paginationBar.classList.add("hidden");
      return;
    }

    grid.classList.remove("hidden");
    emptyState.classList.add("hidden");
    emptyState.classList.remove("flex");
    if (paginationBar) paginationBar.classList.remove("hidden");

    const totalPages = Math.max(1, Math.ceil(filteredConsultants.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;

    const start = (currentPage - 1) * pageSize;
    const end = Math.min(start + pageSize, filteredConsultants.length);
    const slice = filteredConsultants.slice(start, end);

    grid.innerHTML = slice
      .map((c) => {
        const p = c.profiles || {};
        const ratingDisplay = c.reviewCount > 0 ? c.avgRating.toFixed(1) : "New";
        const rateBadge = c.availability?.service_rate
          ? `<span class="px-2 py-0.5 rounded-md bg-tertiary-fixed text-on-tertiary-fixed font-label-sm font-semibold">${ui().escapeHtml(c.availability.service_rate)}</span>`
          : "";
        const verifiedIcon = c.approval_status === "approved"
          ? `<span class="material-symbols-outlined text-primary text-base" title="Verified Freelancer">verified</span>`
          : "";
        const promoChip = isBoostActive(c)
          ? `<span class="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-label-sm text-[11px] font-bold inline-flex items-center gap-0.5"><span class="material-symbols-outlined text-[13px]">bolt</span>Boosted</span>`
          : c.is_featured
          ? `<span class="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-label-sm text-[11px] font-bold inline-flex items-center gap-0.5"><span class="material-symbols-outlined text-[13px]">star</span>Featured</span>`
          : "";

        return `
          <div class="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm hover:shadow-md transition-all flex flex-col justify-between group">
            <div class="flex flex-col gap-space-sm">
              <div class="flex items-start justify-between gap-space-sm">
                <div class="flex items-center gap-3">
                  <div class="relative shrink-0">
                    ${ui().avatarHtml(p, p.avatar_url, "w-14 h-14", "rounded-full")}
                    <span class="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ${c.is_active ? "bg-primary-container" : "bg-outline-variant"} ring-2 ring-surface-container-lowest" title="${c.is_active ? "Available for Projects" : "Paused"}"></span>
                  </div>
                  <div class="flex flex-col min-w-0">
                    <div class="flex items-center gap-1.5">
                      <a href="/pages/consultant-profile.html?id=${encodeURIComponent(c.id)}" class="font-headline-sm text-headline-sm text-on-surface font-bold group-hover:text-primary transition-colors truncate">${ui().escapeHtml(p.full_name)}</a>
                      ${verifiedIcon}
                    </div>
                    <span class="font-body-sm text-body-sm text-on-surface-variant leading-tight">
                      ${ui().escapeHtml(p.department || "Student Freelancer")}${p.semester ? ` • ${ui().escapeHtml(p.semester)}` : ""}
                    </span>
                    <span class="font-label-sm text-label-sm text-outline truncate">${ui().escapeHtml(p.college || "GPM Marketplace")}</span>
                  </div>
                </div>
                <div class="flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container-low shrink-0">
                  <span class="material-symbols-outlined text-tertiary-container text-sm" style="font-variation-settings: 'FILL' 1;">star</span>
                  <span class="font-label-md text-label-md text-on-surface font-bold">${ratingDisplay}</span>
                  <span class="font-body-sm text-body-sm text-outline text-[11px]">(${c.reviewCount})</span>
                </div>
              </div>

              <div class="flex flex-wrap gap-1.5 pt-1">
                ${promoChip}
                ${rateBadge}
                ${c.skillNames.length > 0
                  ? c.skillNames.slice(0, 4).map((s, idx) => `<span class="px-2.5 py-0.5 rounded-full ${idx === 0 ? "bg-secondary-container text-on-secondary-container" : "bg-surface-container-low text-on-surface"} font-label-sm text-label-sm">${ui().escapeHtml(s)}</span>`).join("")
                  : `<span class="px-2.5 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm">${ui().escapeHtml(c.headline || "Freelance Services")}</span>`
                }
              </div>

              <p class="font-body-sm text-body-sm text-on-surface-variant line-clamp-3 leading-relaxed">
                ${ui().escapeHtml(c.introduction || c.expertise || "Available for freelance projects, software gigs, and technical services.")}
              </p>
            </div>

            <div class="flex flex-col gap-space-sm pt-space-md mt-space-sm bg-gradient-to-t from-surface-container-low/40 to-transparent p-2 rounded-lg">
              <div class="flex items-center justify-between text-body-sm font-body-sm text-on-surface-variant">
                <div class="flex items-center gap-1.5 truncate">
                  <span class="material-symbols-outlined text-primary text-sm">schedule</span>
                  <span class="truncate">${ui().escapeHtml(c.availability_text || "Flexible availability")}</span>
                </div>
                <span class="font-label-sm text-label-sm text-primary font-semibold shrink-0">${c.completedSessions} project${c.completedSessions === 1 ? "" : "s"}</span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <a href="/pages/consultant-profile.html?id=${encodeURIComponent(c.id)}" class="w-full py-2 px-3 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-label-md text-label-md transition-colors text-center">
                  Freelancer Profile
                </a>
                <a href="/pages/consultation-request.html?consultant=${encodeURIComponent(c.id)}" class="w-full py-2 px-3 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md text-label-md transition-colors text-center font-semibold flex items-center justify-center gap-1">
                  <span class="material-symbols-outlined text-sm leading-none">work</span>
                  Hire Freelancer
                </a>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    renderPagination(start + 1, end, filteredConsultants.length, totalPages);
  }

  function renderPagination(from, to, total, totalPages) {
    const info = document.getElementById("paginationInfo");
    const controls = document.getElementById("paginationControls");
    if (info) {
      info.innerHTML = `Showing <span class="font-semibold text-on-surface">${from} - ${to}</span> of <span class="font-semibold text-on-surface">${total}</span> freelancers`;
    }
    if (!controls) return;

    let html = `
      <button type="button" ${currentPage <= 1 ? "disabled" : ""} data-page="${currentPage - 1}" class="px-3 py-1.5 rounded-lg ${currentPage <= 1 ? "bg-surface-container-low text-outline cursor-not-allowed" : "bg-surface-container text-on-surface hover:bg-surface-container-high"} font-label-md flex items-center gap-1">
        <span class="material-symbols-outlined text-sm">arrow_back</span><span>Prev</span>
      </button>
      <div class="flex items-center gap-1">
    `;
    for (let i = 1; i <= totalPages; i++) {
      html += `
        <button type="button" data-page="${i}" class="w-8 h-8 rounded-lg ${i === currentPage ? "bg-primary-container text-on-primary-container" : "text-on-surface hover:bg-surface-container"} font-label-md font-semibold flex items-center justify-center">${i}</button>
      `;
    }
    html += `
      </div>
      <button type="button" ${currentPage >= totalPages ? "disabled" : ""} data-page="${currentPage + 1}" class="px-3 py-1.5 rounded-lg ${currentPage >= totalPages ? "bg-surface-container-low text-outline cursor-not-allowed" : "bg-surface-container text-on-surface hover:bg-surface-container-high"} font-label-md flex items-center gap-1">
        <span>Next</span><span class="material-symbols-outlined text-sm">arrow_forward</span>
      </button>
    `;

    controls.innerHTML = html;
    controls.querySelectorAll("[data-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        currentPage = Number(btn.getAttribute("data-page"));
        renderGridPage();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  window.SkillnestExplore = { initExplorePage };
})();

