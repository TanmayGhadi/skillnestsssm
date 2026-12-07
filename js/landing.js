/**
 * SKILLNEST — Public Landing & Marketplace Hydration
 * Hydrates header auth state, live marketplace stats, service category counts,
 * and featured student freelancers.
 */
(function initLandingModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  function isBoostActive(c) {
    if (!c || !c.is_boosted) return false;
    const now = Date.now();
    if (c.boost_starts_at && new Date(c.boost_starts_at).getTime() > now) return false;
    if (c.boost_expires_at && new Date(c.boost_expires_at).getTime() <= now) return false;
    return true;
  }

  async function initLandingPage() {
    ui().showConfigNoticeIfNeeded();
    ui().initPublicNav();
    ui().bindProtectedActions(document);

    // Update header CTA if user is logged in
    if (db().isConfigured()) {
      const profile = await db().getCurrentProfile();
      if (profile && !profile.is_suspended && !profile.deleted_at) {
        const authNav = document.getElementById("public-auth-actions");
        if (authNav) {
          const dashPage = ui().getRoleDashboardUrl(profile);
          authNav.innerHTML = `
            <a href="${dashPage}" class="font-label-md text-label-md bg-primary-container text-on-primary hover:bg-primary transition-all duration-200 px-space-md py-2.5 rounded-lg font-semibold shadow-sm inline-flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[18px]">dashboard</span>
              <span>My Dashboard</span>
            </a>
          `;
        }
      }
      await loadLiveLandingData();
    } else {
      renderEmptyFeaturedFreelancers("Student freelancers will appear here once talent joins the SKILLNEST marketplace.");
    }
  }

  async function loadLiveLandingData() {
    const client = db().getClient();
    if (!client) return;

    try {
      let freelancersRes = await client
        .from("consultant_profiles")
        .select("id, user_id, headline, introduction, expertise, availability, availability_text, approval_status, is_active, is_featured, is_boosted, boost_starts_at, boost_expires_at, public_profiles!fk_consultant_public_profile!inner(id, full_name, department, semester, college, avatar_url, is_active_account), consultant_skills(skills(skill_name, category))", { count: "exact" })
        .eq("is_active", true)
        .eq("public_profiles.is_active_account", true)
        .limit(12);

      // Graceful fallback if 004 migration columns aren't applied yet
      if (freelancersRes.error) {
        freelancersRes = await client
          .from("consultant_profiles")
          .select("id, user_id, headline, introduction, expertise, availability, availability_text, approval_status, is_active, public_profiles!fk_consultant_public_profile!inner(id, full_name, department, semester, college, avatar_url, is_active_account), consultant_skills(skills(skill_name, category))", { count: "exact" })
          .eq("is_active", true)
          .eq("public_profiles.is_active_account", true)
          .limit(12);
      }

      const [completedRes, skillsRes] = await Promise.all([
        client
          .from("consultations")
          .select("id", { count: "exact", head: true })
          .eq("completion_status", "completed"),
        client
          .from("skills")
          .select("id, skill_name, category, description")
          .eq("is_active", true)
      ]);

      const freelancerCount = freelancersRes.count || 0;
      const completedCount = completedRes.count || 0;

      const statFreelancers = document.getElementById("landing-stat-consultants");
      const statProjects = document.getElementById("landing-stat-sessions");
      if (statFreelancers) statFreelancers.textContent = `${freelancerCount} Verified Student Freelancers`;
      if (statProjects) statProjects.textContent = `${completedCount} Completed Projects`;

      if (skillsRes.data && skillsRes.data.length > 0) {
        const categoriesGrid = document.getElementById("landing-categories-grid");
        const countLabel = document.getElementById("landing-category-count");
        if (countLabel) {
          const uniqueCats = [...new Set(skillsRes.data.map((s) => s.category))];
          countLabel.textContent = `View all ${uniqueCats.length} categories`;
        }
        if (categoriesGrid) {
          renderCategoriesFromDB(categoriesGrid, skillsRes.data);
        }
      }

      const freelancers = freelancersRes.data || [];
      if (freelancers.length === 0) {
        renderEmptyFeaturedFreelancers("No student freelancers have published profiles yet. Be the first freelancer on SKILLNEST!");
        return;
      }

      const cIds = freelancers.map((c) => c.id);
      const { data: reviews } = await client
        .from("reviews")
        .select("consultant_id, rating")
        .in("consultant_id", cIds);

      const ratingMap = {};
      (reviews || []).forEach((r) => {
        if (!ratingMap[r.consultant_id]) ratingMap[r.consultant_id] = { sum: 0, count: 0 };
        ratingMap[r.consultant_id].sum += r.rating;
        ratingMap[r.consultant_id].count += 1;
      });

      freelancers.sort((a, b) => {
        const ab = isBoostActive(a) ? 2 : a.is_featured ? 1 : 0;
        const bb = isBoostActive(b) ? 2 : b.is_featured ? 1 : 0;
        if (bb !== ab) return bb - ab;
        const aStat = ratingMap[a.id]?.count || 0;
        const bStat = ratingMap[b.id]?.count || 0;
        return bStat - aStat;
      });

      renderFeaturedFreelancers(freelancers.slice(0, 3), ratingMap);
    } catch {
      renderEmptyFeaturedFreelancers("Unable to load featured freelancers right now. Please try again shortly.");
    }
  }

  function renderCategoriesFromDB(container, skills) {
    const grouped = {};
    skills.forEach((s) => {
      if (!grouped[s.category]) grouped[s.category] = [];
      grouped[s.category].push(s.skill_name);
    });

    const iconMap = {
      "Programming": "terminal",
      "Web Development": "code_blocks",
      "Database Management": "database",
      "Computer Networking": "lan",
      "Software Engineering & UML": "account_tree",
      "Cloud & DevOps": "cloud_sync",
      "AI & Data Science": "neurology",
      "Practical & Viva Prep": "quiz",
      "Campus Placements": "badge"
    };

    const entries = Object.entries(grouped).slice(0, 8);
    if (entries.length === 0) return;

    container.innerHTML = entries
      .map(([cat, skillNames]) => {
        const icon = iconMap[cat] || "category";
        return `
          <a data-require-auth="route" class="group rounded-2xl bg-surface-container-lowest p-space-md flex flex-col justify-between shadow-sm hover:shadow-md transition-all" href="/pages/explore-consultants.html?category=${encodeURIComponent(cat)}">
            <div>
              <div class="flex items-center justify-between">
                <div class="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-on-primary transition-colors">
                  <span class="material-symbols-outlined text-[22px]">${icon}</span>
                </div>
                <span class="font-label-sm text-label-sm px-2.5 py-1 rounded-full bg-surface-container-high text-primary font-bold">${skillNames.length} Services</span>
              </div>
              <h3 class="font-headline-sm text-headline-sm text-on-surface font-bold mt-space-sm">${ui().escapeHtml(cat)}</h3>
              <p class="font-body-sm text-body-sm text-on-surface-variant mt-1">${ui().escapeHtml(skillNames.slice(0, 4).join(", "))}</p>
            </div>
            <div class="mt-space-md flex items-center text-primary font-label-sm text-label-sm font-semibold group-hover:translate-x-1 transition-transform">
              <span>Find freelancers</span>
              <span class="material-symbols-outlined text-[14px] ml-0.5">arrow_forward</span>
            </div>
          </a>
        `;
      })
      .join("");
    ui().bindProtectedActions(container);
  }

  function renderFeaturedFreelancers(freelancers, ratingMap) {
    const grid = document.getElementById("landing-featured-grid");
    if (!grid) return;

    grid.innerHTML = freelancers
      .map((c) => {
        const p = c.public_profiles || c.profiles || {};
        const stats = ratingMap[c.id] || { sum: 0, count: 0 };
        const avg = stats.count > 0 ? (stats.sum / stats.count).toFixed(1) : "New";
        const skills = (c.consultant_skills || []).map((cs) => cs.skills?.skill_name).filter(Boolean);
        const rate = c.availability?.service_rate ? ` • ${c.availability.service_rate}` : "";
        const verifiedBadge = c.approval_status === "approved"
          ? `<span class="material-symbols-outlined text-primary text-[18px]" style="font-variation-settings: 'FILL' 1;" title="Verified Freelancer">verified</span>`
          : "";
        const boostedLive = isBoostActive(c);
        const promoBadge = boostedLive
          ? `<span class="font-label-sm text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold inline-flex items-center gap-0.5"><span class="material-symbols-outlined text-[12px]">bolt</span>Boosted</span>`
          : c.is_featured
          ? `<span class="font-label-sm text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold inline-flex items-center gap-0.5"><span class="material-symbols-outlined text-[12px]">star</span>Featured</span>`
          : "";

        return `
          <div class="rounded-2xl bg-surface-container-lowest p-space-lg flex flex-col justify-between shadow-sm hover:shadow-lg transition-all duration-300">
            <div>
              <div class="flex items-start justify-between gap-space-sm">
                <div class="flex items-center gap-space-sm">
                  ${ui().avatarHtml(p, p.avatar_url, "w-14 h-14", "rounded-xl shadow-sm")}
                  <div>
                    <div class="flex items-center gap-1">
                      <h3 class="font-headline-sm text-headline-sm text-on-surface font-bold">${ui().escapeHtml(p.full_name)}</h3>
                      ${verifiedBadge}
                    </div>
                    <span class="font-label-sm text-label-sm text-secondary font-medium">${ui().escapeHtml(p.semester || "")} ${ui().escapeHtml(p.department || "")}</span>
                  </div>
                </div>
                <div class="flex items-center gap-1 bg-surface-container px-2 py-1 rounded-lg">
                  <span class="material-symbols-outlined text-tertiary-container text-[16px]" style="font-variation-settings: 'FILL' 1;">star</span>
                  <span class="font-label-sm text-label-sm text-on-surface font-bold">${avg}</span>
                  <span class="font-body-sm text-body-sm text-on-surface-variant text-[11px]">(${stats.count})</span>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2 mt-space-sm">
                <span class="font-label-sm text-label-sm px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-semibold">${ui().escapeHtml(c.headline || "Student Freelancer")}${ui().escapeHtml(rate)}</span>
                ${promoBadge}
              </div>
              <p class="font-body-md text-body-md text-on-surface-variant mt-space-md line-clamp-3 leading-relaxed">
                ${ui().escapeHtml(c.introduction || "Available for freelance projects, software gigs, and technical services.")}
              </p>
              <div class="flex flex-wrap gap-1.5 mt-space-md">
                ${skills.slice(0, 3).map((s) => `<span class="font-label-sm text-label-sm px-2.5 py-1 rounded-md bg-surface-container text-on-surface-variant">${ui().escapeHtml(s)}</span>`).join("")}
              </div>
            </div>
            <div class="mt-space-lg pt-space-md">
              <div class="flex items-center justify-between mb-space-sm">
                <span class="font-label-sm text-label-sm text-on-surface-variant">Availability:</span>
                <span class="font-label-sm text-label-sm text-primary font-semibold bg-surface-container-high px-2 py-0.5 rounded-full">${ui().escapeHtml(c.availability_text || "Flexible")}</span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <a data-require-auth="route" href="/pages/consultant-profile.html?id=${encodeURIComponent(c.id)}" class="py-2.5 rounded-xl bg-surface-container text-on-surface font-label-md text-label-md font-semibold hover:bg-surface-container-high transition-colors text-center">
                  Freelancer Profile
                </a>
                <a data-require-auth="route" href="/pages/consultation-request.html?consultant=${encodeURIComponent(c.id)}" class="py-2.5 rounded-xl bg-primary text-on-primary font-label-md text-label-md font-semibold hover:bg-primary-container transition-colors text-center">
                  Hire Freelancer
                </a>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
    ui().bindProtectedActions(grid);
  }

  function renderEmptyFeaturedFreelancers(message) {
    const grid = document.getElementById("landing-featured-grid");
    if (!grid) return;
    grid.innerHTML = `
      <div class="col-span-full bg-surface-container-lowest rounded-2xl p-space-xl text-center flex flex-col items-center justify-center gap-3 shadow-sm">
        <div class="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center text-primary">
          <span class="material-symbols-outlined text-[28px]">work</span>
        </div>
        <h3 class="font-headline-sm text-headline-sm font-bold text-on-surface">Ready for Student Freelancers</h3>
        <p class="font-body-md text-body-md text-on-surface-variant max-w-lg">${ui().escapeHtml(message)}</p>
        <div class="flex flex-wrap gap-2 mt-2">
          <a data-require-auth="freelancer-register" href="/pages/consultant-dashboard.html" class="px-5 py-2.5 rounded-xl bg-primary-container text-on-primary font-label-md text-label-md font-semibold hover:bg-primary transition-colors">Become a Freelancer</a>
          <a data-require-auth="route" href="/pages/explore-consultants.html" class="px-5 py-2.5 rounded-xl bg-surface-container text-on-surface font-label-md text-label-md font-semibold hover:bg-surface-container-high transition-colors">Find Freelancers</a>
        </div>
      </div>
    `;
    ui().bindProtectedActions(grid);
  }

  window.SkillnestLanding = { initLandingPage };
})();
