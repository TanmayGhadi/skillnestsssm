/**
 * SKILLNEST — Dynamic Freelancer Profile Page
 * Loads freelancer details, services, skills, availability, and client reviews.
 */
(function initProfileViewModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let consultantData = null;

  async function initProfilePage() {
    const profile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!profile) return;

    const params = new URLSearchParams(window.location.search);
    const consultantId = params.get("id");

    const shareBtn = document.getElementById("btn-share-profile");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        if (navigator.clipboard) navigator.clipboard.writeText(window.location.href);
        ui().showToast("Freelancer profile link copied to clipboard!", "success");
      });
    }

    if (!db().isConfigured()) {
      showErrorState("This freelancer profile is currently unavailable. Please try again shortly.");
      return;
    }

    if (!consultantId) {
      const client = db().getClient();
      const { data: first } = await client.from("consultant_profiles").select("id").eq("is_active", true).limit(1).maybeSingle();
      if (first?.id) {
        await loadConsultantProfile(first.id);
      } else {
        showErrorState("No freelancer selected. Browse the freelancer directory to hire talent.");
      }
      return;
    }

    await loadConsultantProfile(consultantId);
  }

  async function loadConsultantProfile(consultantId) {
    const client = db().getClient();
    const { data, error } = await client
      .from("consultant_profiles")
      .select(`
        *,
        public_profiles!fk_consultant_public_profile!inner (id, full_name, college, department, semester, bio, avatar_url, honor_points),
        consultant_skills (
          proficiency_level, endorsement_count,
          skills (id, skill_name, category, description)
        )
      `)
      .eq("id", consultantId)
      .maybeSingle();

    if (error || !data) {
      showErrorState("Freelancer profile not found or unavailable.");
      return;
    }

    consultantData = data;
    const p = data.public_profiles || data.profiles || {};

    // Fetch reviews & completed projects count
    const [{ data: reviews }, { count: completedCount }] = await Promise.all([
      client
        .from("reviews")
        .select(`
          id, rating, feedback, tags, created_at,
          public_profiles!fk_reviews_student_public_profile (full_name, semester, department)
        `)
        .eq("consultant_id", consultantId)
        .eq("is_public", true)
        .order("created_at", { ascending: false }),
      client
        .from("consultation_requests")
        .select("id", { count: "exact", head: true })
        .eq("consultant_id", consultantId)
        .eq("status", "completed")
    ]);

    const reviewList = reviews || [];
    const avgRating = reviewList.length > 0
      ? (reviewList.reduce((acc, r) => acc + r.rating, 0) / reviewList.length).toFixed(1)
      : "New";

    // Hydrate DOM
    document.title = `${p.full_name} — SKILLNEST Freelancer Profile`;
    setText("breadcrumb-consultant-name", p.full_name);
    setText("profile-name", p.full_name);
    setText("profile-headline", data.headline || "Student Freelancer");
    setText("profile-college", p.college || "GPM Marketplace");
    setText("profile-dept-sem", `${p.department || ""}${p.semester ? `, ${p.semester}` : ""}`);
    setText("profile-status-text", data.is_active ? "Available for Projects" : "Currently Unavailable");
    setText("stat-completed-sessions", String(completedCount || 0));
    setText("stat-rating-score", String(avgRating));
    setText("stat-rating-count", `${reviewList.length} client review${reviewList.length === 1 ? "" : "s"}`);
    setText("stat-honor-points", String(p.honor_points || 0));
    setText("stat-weekly-cap", `${data.max_weekly_hours || 6} hrs/wk`);

    const rateBadge = document.getElementById("profile-rate-badge");
    if (rateBadge) {
      if (data.availability?.service_rate) {
        rateBadge.textContent = `Rate: ${data.availability.service_rate}`;
        rateBadge.classList.remove("hidden");
      } else {
        rateBadge.classList.add("hidden");
      }
    }

    const avatarEl = document.getElementById("profile-avatar-box");
    if (avatarEl) avatarEl.innerHTML = ui().avatarHtml(p, p.avatar_url, "w-28 h-28 sm:w-32 sm:h-32", "rounded-2xl shadow-md");

    const verifiedBadge = document.getElementById("profile-verified-badge");
    if (verifiedBadge) {
      if (data.approval_status === "approved") verifiedBadge.classList.remove("hidden");
      else verifiedBadge.classList.add("hidden");
    }

    // Hire freelancer links
    const reqUrl = `/pages/consultation-request.html?consultant=${encodeURIComponent(data.id)}`;
    ["btn-trigger-booking", "btn-sidebar-request"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.onclick = () => {
          window.location.href = reqUrl;
        };
      }
    });
    setText("btn-sidebar-request-text", `Hire ${p.full_name.split(" ")[0]}`);

    // Topic pills & bio
    const skills = (data.consultant_skills || []).map((cs) => ({
      name: cs.skills?.skill_name,
      category: cs.skills?.category,
      desc: cs.skills?.description,
      level: cs.proficiency_level,
      endorsements: cs.endorsement_count
    })).filter((s) => s.name);

    const pillsContainer = document.getElementById("profile-topic-pills");
    if (pillsContainer) {
      pillsContainer.innerHTML = skills.length > 0
        ? skills.map((s) => `<span class="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-label-sm text-label-sm">${ui().escapeHtml(s.name)}</span>`).join("")
        : `<span class="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-label-sm">Freelance Services</span>`;
    }

    const introEl = document.getElementById("profile-introduction");
    if (introEl) {
      introEl.innerHTML = `
        <p>${ui().escapeHtml(data.introduction || p.bio || "Experienced GPM student freelancer available for technical projects and digital services.")}</p>
        ${data.expertise ? `<p class="text-body-md text-on-surface font-medium mt-2"><strong>Core Services:</strong> ${ui().escapeHtml(data.expertise)}</p>` : ""}
      `;
    }

    // Grade badge
    const gradeEl = document.getElementById("profile-grade-badge");
    if (gradeEl) {
      if (data.grade_badge) {
        gradeEl.textContent = data.grade_badge;
        gradeEl.classList.remove("hidden");
      } else if (data.cgpa) {
        gradeEl.textContent = `CGPA: ${data.cgpa}`;
        gradeEl.classList.remove("hidden");
      } else {
        gradeEl.classList.add("hidden");
      }
    }

    // Verified Skills section
    const skillsGrid = document.getElementById("profile-skills-grid");
    if (skillsGrid) {
      if (skills.length === 0) {
        skillsGrid.innerHTML = `<div class="col-span-full p-4 rounded-xl bg-surface-container-low text-body-sm text-on-surface-variant">No specific skill tags added yet.</div>`;
      } else {
        skillsGrid.innerHTML = skills
          .map((s) => {
            const pct = s.level === "Expert" ? 95 : s.level === "Advanced" ? 82 : 68;
            return `
              <div class="p-space-md bg-surface-container-low rounded-xl flex flex-col gap-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-label-md text-label-md text-on-surface font-semibold">${ui().escapeHtml(s.name)}</span>
                  <span class="font-label-sm text-label-sm text-primary font-bold">${ui().escapeHtml(s.level || "Advanced")}</span>
                </div>
                <div class="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">
                  <div class="bg-primary h-full rounded-full" style="width: ${pct}%"></div>
                </div>
                <span class="font-body-sm text-body-sm text-on-surface-variant">${ui().escapeHtml(s.desc || s.category || "")}</span>
              </div>
            `;
          })
          .join("");
      }
    }

    // Weekly Schedule
    renderWeeklySchedule(data.availability, data.availability_text);

    // Reviews
    renderReviews(reviewList, avgRating);
  }

  function renderWeeklySchedule(availability, fallbackText) {
    const container = document.getElementById("profile-schedule-list");
    if (!container) return;
    const days = availability?.days || [];
    const windowStr = availability?.window || fallbackText || "Flexible";

    if (days.length === 0) {
      container.innerHTML = `
        <div class="p-3 rounded-xl bg-surface-container-low flex items-center justify-between">
          <span class="font-label-md font-semibold text-on-surface">Availability</span>
          <span class="font-body-sm text-primary font-semibold">${ui().escapeHtml(windowStr)}</span>
        </div>
      `;
      return;
    }

    container.innerHTML = days
      .map((day) => `
        <div class="p-3 rounded-xl bg-surface-container-low flex items-center justify-between hover:bg-surface-container transition-colors">
          <div class="flex flex-col">
            <span class="font-label-md text-label-md text-on-surface font-semibold">${ui().escapeHtml(day)}</span>
            <span class="font-body-sm text-body-sm text-on-surface-variant">${ui().escapeHtml(windowStr)}</span>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-surface-container-lowest text-primary font-label-sm text-label-sm font-semibold shadow-xs">Available</span>
        </div>
      `)
      .join("");
  }

  function renderReviews(reviews, avgRating) {
    setText("reviews-summary-score", String(avgRating));
    setText("reviews-summary-count", `(${reviews.length} Verified Review${reviews.length === 1 ? "" : "s"})`);
    const listEl = document.getElementById("profile-reviews-list");
    if (!listEl) return;

    if (reviews.length === 0) {
      listEl.innerHTML = `
        <div class="p-space-md rounded-xl bg-surface-container-low text-center text-body-sm text-on-surface-variant">
          No client reviews yet. Hire this freelancer to be the first to share a review!
        </div>
      `;
      return;
    }

    listEl.innerHTML = reviews
      .map((r) => {
        const sp = r.public_profiles || r.profiles || {};
        const initials = ui().getInitials(sp.full_name || "CL");
        const stars = Array.from({ length: 5 }, (_, i) =>
          `<span class="material-symbols-outlined text-base ${i < r.rating ? "text-tertiary-container" : "text-outline-variant"}" style="${i < r.rating ? "font-variation-settings:'FILL' 1;" : ""}">star</span>`
        ).join("");

        return `
          <div class="p-space-md rounded-xl bg-surface-container-low flex flex-col gap-space-sm">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-full bg-primary-container text-on-primary font-label-md flex items-center justify-center font-bold">${ui().escapeHtml(initials)}</div>
                <div class="flex flex-col">
                  <span class="font-label-md text-on-surface font-semibold">${ui().escapeHtml(sp.full_name || "Client")}</span>
                  <span class="font-label-sm text-on-surface-variant">${ui().escapeHtml(sp.semester || "")} ${sp.department ? `• ${ui().escapeHtml(sp.department)}` : ""}</span>
                </div>
              </div>
              <div class="flex items-center">${stars}</div>
            </div>
            <p class="font-body-md text-on-surface leading-normal italic">“${ui().escapeHtml(r.feedback)}”</p>
            <span class="font-label-sm text-outline">${ui().timeAgo(r.created_at)}</span>
          </div>
        `;
      })
      .join("");
  }

  function showErrorState(msg) {
    const main = document.getElementById("profile-main-container");
    if (!main) return;
    main.innerHTML = `
      <div class="bg-surface-container-lowest rounded-2xl p-space-xl text-center flex flex-col items-center gap-3 shadow-sm max-w-xl mx-auto my-8">
        <span class="material-symbols-outlined text-4xl text-outline">person_off</span>
        <h2 class="font-headline-md font-bold text-on-surface">Freelancer Profile Unavailable</h2>
        <p class="font-body-md text-on-surface-variant">${ui().escapeHtml(msg)}</p>
        <a href="/pages/explore-consultants.html" class="px-5 py-2.5 rounded-xl bg-primary-container text-on-primary font-label-md font-semibold">Find Freelancers</a>
      </div>
    `;
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  window.SkillnestProfileView = { initProfilePage };
})();

