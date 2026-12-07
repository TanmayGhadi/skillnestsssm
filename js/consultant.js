/**
 * SKILLNEST — Freelancer Dashboard, Project Request Handling, Services & Availability Management
 */
(function initConsultantModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let currentProfile = null;
  let consultantProfile = null;
  let incomingRequests = [];
  let consultantReviews = [];
  let allSkills = [];
  let activeTab = "pending";

  async function initConsultantDashboard() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) return;

    const client = db().getClient();
    if (!client) return;

    // Fetch consultant profile if exists
    const { data: cp } = await client
      .from("consultant_profiles")
      .select(`
        *,
        consultant_skills (
          id, skill_id, proficiency_level,
          skills (id, skill_name, category)
        )
      `)
      .eq("user_id", currentProfile.id)
      .maybeSingle();

    consultantProfile = cp || null;

    if (!consultantProfile) {
      document.getElementById("consultant-onboarding-panel")?.classList.remove("hidden");
      document.getElementById("consultant-workspace-panel")?.classList.add("hidden");
      wireOnboardingForm();
      return;
    }

    document.getElementById("consultant-onboarding-panel")?.classList.add("hidden");
    document.getElementById("consultant-workspace-panel")?.classList.remove("hidden");

    renderConsultantHeader();
    initControlsAndModals();
    await loadConsultantData();
  }

  function wireOnboardingForm() {
    const form = document.getElementById("activate-consultant-form");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const headline = document.getElementById("onboard-headline").value.trim();
      const introduction = document.getElementById("onboard-intro").value.trim();
      const expertise = document.getElementById("onboard-expertise").value.trim();
      const serviceRate = (document.getElementById("onboard-rate")?.value || "").trim();
      const availText = document.getElementById("onboard-avail").value.trim() || "Mon, Wed, Fri • 4:00 PM - 7:00 PM";

      const btn = form.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Activating...";

      try {
        const client = db().getClient();
        const availObj = {
          days: ["Monday", "Wednesday", "Friday"],
          window: "4:00 PM - 7:00 PM",
          slots: window.SKILLNEST_CONFIG.DEFAULT_SLOTS,
          modes: ["online", "in-person"]
        };
        if (serviceRate) availObj.service_rate = serviceRate;

        const { error: cpErr } = await client.from("consultant_profiles").insert({
          user_id: currentProfile.id,
          headline,
          introduction,
          expertise,
          availability: availObj,
          availability_text: availText,
          is_active: true,
          approval_status: "pending"
        });
        if (cpErr) throw cpErr;

        // Upgrade role_preference to 'both' if currently 'client' or 'seeker'
        if (currentProfile.role_preference === "seeker" || currentProfile.role_preference === "client") {
          await client.from("profiles").update({ role_preference: "both" }).eq("id", currentProfile.id);
        }

        ui().showToast("Freelancer profile activated! Loading Freelancer Dashboard...", "success");
        setTimeout(() => location.reload(), 600);
      } catch (err) {
        ui().showToast(ui().friendlyError(err, "Could not activate freelancer profile."), "error");
        btn.disabled = false;
        btn.textContent = "Activate Freelancer Profile";
      }
    });
  }

  function renderConsultantHeader() {
    setText("c-profile-name", currentProfile.full_name);
    setText("c-profile-dept", `${currentProfile.semester || ""} ${currentProfile.department || "Freelancer"}`.trim());
    setText("c-profile-headline", consultantProfile.headline || "Student Freelancer");
    setText("c-honor-points", `${currentProfile.honor_points || 0} Reputation Points`);

    const ratePill = document.getElementById("c-service-rate-pill");
    if (ratePill) {
      if (consultantProfile.availability?.service_rate) {
        ratePill.textContent = `Rate: ${consultantProfile.availability.service_rate}`;
        ratePill.classList.remove("hidden");
      } else {
        ratePill.classList.add("hidden");
      }
    }

    const avatarBox = document.getElementById("c-profile-avatar");
    if (avatarBox) avatarBox.innerHTML = ui().avatarHtml(currentProfile, currentProfile.avatar_url, "w-20 h-20", "rounded-xl shadow-sm");

    const badgeText = consultantProfile.approval_status === "approved"
      ? "Verified SKILLNEST Freelancer"
      : consultantProfile.approval_status === "rejected"
      ? "Application Declined"
      : "Pending Marketplace Review";
    setText("c-approval-badge", badgeText);

    updateAvailabilityToggleVisual(consultantProfile.is_active);
    renderWeeklyAvailabilityPills();
  }

  function updateAvailabilityToggleVisual(isActive) {
    const toggle = document.getElementById("availabilityToggle");
    const statusLabel = document.getElementById("availability-status-sub");
    if (!toggle) return;
    const knob = toggle.querySelector("span");
    toggle.setAttribute("aria-pressed", String(isActive));
    if (isActive) {
      toggle.classList.remove("bg-surface-variant");
      toggle.classList.add("bg-primary-container");
      knob?.classList.remove("translate-x-0");
      knob?.classList.add("translate-x-6");
      if (statusLabel) statusLabel.textContent = consultantProfile.availability_text || "Accepting requests";
    } else {
      toggle.classList.remove("bg-primary-container");
      toggle.classList.add("bg-surface-variant");
      knob?.classList.remove("translate-x-6");
      knob?.classList.add("translate-x-0");
      if (statusLabel) statusLabel.textContent = "Paused — not shown in active filter";
    }
  }

  function initControlsAndModals() {
    // Availability toggle
    const toggle = document.getElementById("availabilityToggle");
    if (toggle) {
      toggle.addEventListener("click", async () => {
        const nextState = !consultantProfile.is_active;
        const client = db().getClient();
        const { error } = await client
          .from("consultant_profiles")
          .update({ is_active: nextState })
          .eq("id", consultantProfile.id);

        if (error) {
          ui().showToast(ui().friendlyError(error, "Could not update availability status."), "error");
          return;
        }
        consultantProfile.is_active = nextState;
        updateAvailabilityToggleVisual(nextState);
        ui().showToast(nextState ? "Freelancer status set to Available." : "New project inquiries paused.", "info");
      });
    }

    // Share profile
    const shareBtn = document.getElementById("c-share-profile-btn");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        const url = `${window.location.origin}${window.location.pathname.replace("consultant-dashboard.html", "consultant-profile.html")}?id=${consultantProfile.id}`;
        if (navigator.clipboard) navigator.clipboard.writeText(url);
        ui().showToast("Public consultant profile link copied!", "success");
      });
    }

    // Tabs
    document.querySelectorAll("[data-c-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-c-tab");
        document.querySelectorAll("[data-c-tab]").forEach((b) => {
          b.className = "px-3.5 py-2 rounded-lg text-on-surface-variant hover:bg-surface-container font-label-md font-semibold flex items-center gap-1.5 whitespace-nowrap";
        });
        btn.className = "px-3.5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-semibold flex items-center gap-1.5 whitespace-nowrap";
        renderIncomingRequests();
      });
    });

    const sortSel = document.getElementById("c-sort-requests");
    if (sortSel) sortSel.addEventListener("change", renderIncomingRequests);

    // Modals: Availability & Expertise
    document.getElementById("open-availability-modal-btn")?.addEventListener("click", openAvailabilityModal);
    document.getElementById("edit-availability-link")?.addEventListener("click", openAvailabilityModal);
    document.getElementById("close-avail-modal")?.addEventListener("click", () => {
      document.getElementById("availability-modal")?.classList.add("hidden");
    });
    document.getElementById("availability-form")?.addEventListener("submit", saveAvailability);

    document.getElementById("open-expertise-modal-btn")?.addEventListener("click", openExpertiseModal);
    document.getElementById("close-expertise-modal")?.addEventListener("click", () => {
      document.getElementById("expertise-modal")?.classList.add("hidden");
    });
    document.getElementById("expertise-form")?.addEventListener("submit", saveExpertise);
  }

  async function loadConsultantData() {
    const client = db().getClient();
    if (!client || !consultantProfile) return;

    const [{ data: reqs, error: reqErr }, { data: revs }, { data: skills }] = await Promise.all([
      client
        .from("consultation_requests")
        .select(`
          *,
          public_profiles!fk_requests_student_public_profile (id, full_name, department, semester, college, avatar_url),
          consultations (id, completion_status, session_notes, completed_at)
        `)
        .eq("consultant_id", consultantProfile.id)
        .order("created_at", { ascending: false }),
      client
        .from("reviews")
        .select(`
          id, rating, feedback, created_at,
          public_profiles!fk_reviews_student_public_profile (full_name, semester)
        `)
        .eq("consultant_id", consultantProfile.id)
        .order("created_at", { ascending: false }),
      client.from("skills").select("*").eq("is_active", true).order("category").order("skill_name")
    ]);

    if (reqErr) {
      ui().showToast(ui().friendlyError(reqErr, "Unable to load incoming requests."), "error");
      return;
    }

    incomingRequests = reqs || [];
    consultantReviews = revs || [];
    allSkills = skills || [];

    // KPIs
    const total = incomingRequests.length;
    const pending = incomingRequests.filter((r) => r.status === "pending").length;
    const accepted = incomingRequests.filter((r) => r.status === "accepted").length;
    const completed = incomingRequests.filter((r) => r.status === "completed").length;
    const declined = incomingRequests.filter((r) => r.status === "rejected").length;

    const avgRating = consultantReviews.length > 0
      ? (consultantReviews.reduce((a, r) => a + r.rating, 0) / consultantReviews.length).toFixed(1)
      : "—";

    setText("c-kpi-total", total);
    setText("c-kpi-pending", pending);
    setText("c-kpi-accepted", accepted);
    setText("c-kpi-completed", completed);
    setText("c-kpi-rating", `${avgRating}${consultantReviews.length ? `/5 (${consultantReviews.length})` : ""}`);
    setText("c-profile-rating", avgRating === "—" ? "New" : avgRating);
    setText("c-profile-review-count", `(${consultantReviews.length} client review${consultantReviews.length === 1 ? "" : "s"})`);

    setText("c-tab-count-pending", pending);
    setText("c-tab-count-accepted", accepted);
    setText("c-tab-count-completed", completed);
    setText("c-tab-count-rejected", declined);

    renderIncomingRequests();
    renderUpcomingSidebar();
    renderRecentFeedbackSidebar();
  }

  function renderIncomingRequests() {
    const container = document.getElementById("c-requests-container");
    if (!container) return;

    const sortBy = document.getElementById("c-sort-requests")?.value || "newest";
    let list = incomingRequests.filter((r) => r.status === activeTab);

    list.sort((a, b) => {
      if (sortBy === "date") return new Date(a.preferred_date) - new Date(b.preferred_date);
      return new Date(b.created_at) - new Date(a.created_at);
    });

    if (list.length === 0) {
      container.innerHTML = `
        <div class="bg-surface-container-lowest rounded-xl p-space-xl text-center flex flex-col items-center gap-2 shadow-sm">
          <span class="material-symbols-outlined text-4xl text-outline">inbox</span>
          <h3 class="font-headline-sm font-bold text-on-surface">No ${ui().escapeHtml(activeTab)} project requests</h3>
          <p class="font-body-sm text-on-surface-variant max-w-md">When clients send project requests to hire you, they will appear here for review.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = list
      .map((req) => {
        const sp = req.public_profiles || req.profiles || {};
        const consultation = Array.isArray(req.consultations) ? req.consultations[0] : req.consultations;

        return `
          <article class="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm hover:shadow-md transition-shadow">
            <div class="flex flex-col gap-space-md">
              <div class="flex flex-wrap items-start justify-between gap-space-sm">
                <div class="flex items-start gap-space-sm">
                  ${ui().avatarHtml(sp, sp.avatar_url, "w-12 h-12", "rounded-xl shadow-sm")}
                  <div class="flex flex-col">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-headline-sm font-bold text-on-surface">${ui().escapeHtml(sp.full_name || "Client")}</span>
                      ${sp.semester ? `<span class="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-sm">${ui().escapeHtml(sp.semester)}</span>` : ""}
                      ${ui().statusBadgeHtml(req.status)}
                    </div>
                    <span class="font-body-sm text-on-surface-variant">${ui().escapeHtml(sp.college || "")}${sp.department ? ` • ${ui().escapeHtml(sp.department)}` : ""}</span>
                  </div>
                </div>
                <span class="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-sm font-bold">${ui().escapeHtml(req.topic)}</span>
              </div>

              <div class="bg-surface-container-low/70 rounded-xl p-space-md flex flex-col gap-space-sm">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 text-on-surface font-label-md">
                    <span class="material-symbols-outlined text-primary text-base">calendar_today</span>
                    <span class="font-semibold">${ui().formatDate(req.preferred_date)} • ${ui().escapeHtml(req.preferred_time)}</span>
                  </div>
                  <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-container-lowest text-on-surface-variant font-label-sm">
                    <span class="material-symbols-outlined text-primary text-sm">${req.mode === "online" ? "videocam" : "local_library"}</span>
                    <span>${req.mode === "online" ? "Remote / Online" : "On-Campus Meet"}</span>
                  </div>
                </div>

                <div>
                  <span class="font-label-sm text-on-surface font-bold">${ui().escapeHtml(req.title)}</span>
                  <p class="font-body-md text-on-surface-variant leading-relaxed mt-1">${ui().escapeHtml(req.description)}</p>
                </div>

                ${req.attachment_url ? `
                  <div>
                    <button type="button" onclick="window.SkillnestConsultant.openAttachment('${ui().escapeHtml(req.attachment_url)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-label-sm font-semibold">
                      <span class="material-symbols-outlined text-sm">attachment</span>
                      <span>${ui().escapeHtml(req.attachment_name || "Download Brief Attachment")}</span>
                    </button>
                  </div>
                ` : ""}

                ${req.meeting_link ? `<p class="font-body-sm text-primary font-semibold">Project Sync Link: <a href="${ui().escapeHtml(req.meeting_link)}" target="_blank" rel="noopener noreferrer" class="underline">${ui().escapeHtml(req.meeting_link)}</a></p>` : ""}
                ${req.status_note ? `<p class="font-body-sm text-on-surface-variant"><strong>Note:</strong> ${ui().escapeHtml(req.status_note)}</p>` : ""}
                ${consultation?.session_notes ? `<p class="font-body-sm text-primary"><strong>Delivery Summary:</strong> ${ui().escapeHtml(consultation.session_notes)}</p>` : ""}
              </div>

              ${renderWorkflowButtons(req)}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderWorkflowButtons(req) {
    if (req.status === "pending") {
      return `
        <div class="flex flex-wrap items-center justify-between gap-space-sm pt-1">
          <div class="flex items-center gap-space-sm flex-wrap">
            <button type="button" onclick="window.SkillnestConsultant.acceptRequest('${req.id}')" class="px-4 py-2 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md font-semibold transition-all flex items-center gap-1.5 shadow-sm">
              <span class="material-symbols-outlined text-base">check_circle</span>Accept Project
            </button>
            <button type="button" onclick="window.SkillnestConsultant.proposeAlternate('${req.id}')" class="px-3.5 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-label-md font-semibold transition-colors flex items-center gap-1.5">
              <span class="material-symbols-outlined text-base">schedule_send</span>Propose Alternate Slot
            </button>
          </div>
          <button type="button" onclick="window.SkillnestConsultant.declineRequest('${req.id}')" class="px-3 py-2 rounded-lg text-error hover:bg-error-container/40 font-label-md font-semibold transition-colors flex items-center gap-1">
            <span class="material-symbols-outlined text-base">block</span>Decline
          </button>
        </div>
      `;
    }
    if (req.status === "accepted") {
      return `
        <div class="flex flex-wrap items-center justify-end gap-space-sm pt-1">
          <button type="button" onclick="window.SkillnestConsultant.completeConsultation('${req.id}')" class="px-4 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-md font-semibold transition-all flex items-center gap-1.5 shadow-sm">
            <span class="material-symbols-outlined text-base">task_alt</span>Mark Project Completed
          </button>
        </div>
      `;
    }
    return "";
  }

  async function acceptRequest(requestId) {
    const req = incomingRequests.find((r) => r.id === requestId);
    if (!req) return;
    const meetLink = req.mode === "online"
      ? window.prompt("Optional: Paste Google Meet / Zoom / Workspace link for the client (or leave blank):", req.meeting_link || "")
      : "";
    if (meetLink === null) return;

    const client = db().getClient();
    const { error } = await client
      .from("consultation_requests")
      .update({
        status: "accepted",
        meeting_link: meetLink ? meetLink.trim() : "",
        status_note: "Confirmed for your requested project schedule."
      })
      .eq("id", requestId);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not accept this project request."), "error");
      return;
    }
    ui().showToast("Project accepted! Client has been notified.", "success");
    await loadConsultantData();
  }

  async function proposeAlternate(requestId) {
    const alt = window.prompt("Suggest an alternate date & time slot (e.g., Tomorrow 6:00 PM - 6:45 PM):");
    if (!alt || !alt.trim()) return;

    const client = db().getClient();
    const { error } = await client
      .from("consultation_requests")
      .update({
        alternate_slot: alt.trim(),
        status_note: `Suggested alternate slot: ${alt.trim()}`
      })
      .eq("id", requestId);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not save alternate slot suggestion."), "error");
      return;
    }
    ui().showToast("Alternate slot suggestion saved.", "info");
    await loadConsultantData();
  }

  async function declineRequest(requestId) {
    const reason = window.prompt("Optional reason for declining (e.g., unavailable during exam week):");
    if (reason === null) return;

    const client = db().getClient();
    const { error } = await client
      .from("consultation_requests")
      .update({
        status: "rejected",
        status_note: reason.trim() || "Unavailable at the requested slot."
      })
      .eq("id", requestId);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not decline request."), "error");
      return;
    }
    ui().showToast("Request declined.", "info");
    await loadConsultantData();
  }

  async function completeConsultation(requestId) {
    const notes = window.prompt("Add a brief session summary / key takeaways (optional):", "");
    if (notes === null) return;

    const client = db().getClient();
    const { error } = await client
      .from("consultation_requests")
      .update({ status: "completed" })
      .eq("id", requestId);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not mark consultation completed."), "error");
      return;
    }

    if (notes.trim()) {
      await client
        .from("consultations")
        .update({ session_notes: notes.trim() })
        .eq("request_id", requestId);
    }

    ui().showToast("Project marked completed (+20 Reputation Points)! Client can now leave a review.", "success");
    await loadConsultantData();
  }

  async function openAttachment(path) {
    const url = await db().getSignedAttachmentUrl(path);
    if (!url) {
      ui().showToast("Unable to generate download link.", "error");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function renderUpcomingSidebar() {
    const box = document.getElementById("c-upcoming-list");
    if (!box) return;
    const accepted = incomingRequests.filter((r) => r.status === "accepted");
    setText("c-upcoming-count", `${accepted.length} active`);

    if (accepted.length === 0) {
      box.innerHTML = `<p class="font-body-sm text-on-surface-variant text-center py-4">No active client projects yet.</p>`;
      return;
    }

    box.innerHTML = accepted
      .slice(0, 4)
      .map((r) => {
        const sp = r.public_profiles || r.profiles || {};
        return `
        <div class="flex items-start gap-space-sm p-2.5 rounded-lg bg-surface-container-low">
          <span class="material-symbols-outlined text-primary text-xl mt-0.5">${r.mode === "online" ? "laptop_mac" : "domain"}</span>
          <div class="flex-1 min-w-0">
            <div class="flex justify-between items-baseline gap-1">
              <span class="font-label-md font-bold text-on-surface truncate">${ui().escapeHtml(sp.full_name || "Client")}</span>
              <span class="font-label-sm text-primary font-semibold shrink-0">${ui().formatDate(r.preferred_date)}</span>
            </div>
            <p class="font-body-sm text-on-surface-variant truncate">${ui().escapeHtml(r.title)}</p>
            <span class="font-label-sm text-outline">${ui().escapeHtml(r.preferred_time)}</span>
          </div>
        </div>
      `; })
      .join("");
  }

  function renderWeeklyAvailabilityPills() {
    const grid = document.getElementById("c-weekly-pills");
    if (!grid || !consultantProfile) return;
    const activeDays = consultantProfile.availability?.days || [];
    const windowStr = consultantProfile.availability?.window || "4-7 PM";
    const days = [
      { short: "MON", full: "Monday" },
      { short: "TUE", full: "Tuesday" },
      { short: "WED", full: "Wednesday" },
      { short: "THU", full: "Thursday" },
      { short: "FRI", full: "Friday" },
      { short: "SAT", full: "Saturday" },
      { short: "SUN", full: "Sunday" }
    ];

    grid.innerHTML = days
      .map((d) => {
        const on = activeDays.includes(d.full);
        return `
          <div class="flex flex-col items-center p-1 rounded-lg bg-surface-container-low text-on-surface-variant ${on ? "" : "opacity-40"}">
            <span class="font-label-sm text-[10px]">${d.short}</span>
            <span class="font-label-md font-bold ${on ? "text-primary" : ""} mt-0.5">${on ? "●" : "-"}</span>
            <span class="text-[9px] text-outline truncate max-w-full">${on ? ui().escapeHtml(windowStr.split(" ")[0]) : "Off"}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderRecentFeedbackSidebar() {
    const box = document.getElementById("c-feedback-list");
    if (!box) return;
    if (consultantReviews.length === 0) {
      box.innerHTML = `<p class="font-body-sm text-on-surface-variant text-center py-3">No client reviews received yet.</p>`;
      return;
    }
    box.innerHTML = consultantReviews
      .slice(0, 3)
      .map((r) => {
        const sp = r.public_profiles || r.profiles || {};
        return `
        <div class="flex flex-col gap-1 pb-space-sm border-b border-surface-container last:border-0">
          <div class="flex items-center justify-between">
            <span class="font-label-md font-bold text-on-surface">${ui().escapeHtml(sp.full_name || "Client")}</span>
            <div class="text-tertiary-container text-xs">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</div>
          </div>
          <p class="font-body-sm text-on-surface-variant italic">“${ui().escapeHtml(r.feedback)}”</p>
          <span class="text-[11px] text-outline">${ui().timeAgo(r.created_at)}</span>
        </div>
      `; })
      .join("");
  }

  // ---------------- AVAILABILITY MODAL ----------------
  function openAvailabilityModal() {
    const modal = document.getElementById("availability-modal");
    if (!modal || !consultantProfile) return;

    const days = consultantProfile.availability?.days || [];
    modal.querySelectorAll("input[name='avail_day']").forEach((cb) => {
      cb.checked = days.includes(cb.value);
    });
    const winInput = document.getElementById("avail-window-input");
    if (winInput) winInput.value = consultantProfile.availability?.window || "4:00 PM - 7:00 PM";
    const slotsInput = document.getElementById("avail-slots-input");
    if (slotsInput) slotsInput.value = (consultantProfile.availability?.slots || window.SKILLNEST_CONFIG.DEFAULT_SLOTS).join(", ");
    const hoursInput = document.getElementById("avail-hours-input");
    if (hoursInput) hoursInput.value = consultantProfile.max_weekly_hours || 6;

    modal.classList.remove("hidden");
  }

  async function saveAvailability(e) {
    e.preventDefault();
    const modal = document.getElementById("availability-modal");
    const days = Array.from(modal.querySelectorAll("input[name='avail_day']:checked")).map((c) => c.value);
    const windowStr = document.getElementById("avail-window-input").value.trim() || "4:00 PM - 7:00 PM";
    const slots = document.getElementById("avail-slots-input").value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const maxHours = Number(document.getElementById("avail-hours-input").value || 6);

    const shortDays = days.map((d) => d.slice(0, 3)).join(", ") || "Flexible";
    const availText = `${shortDays} • ${windowStr}`;
    const newAvail = {
      ...(consultantProfile.availability || {}),
      days,
      window: windowStr,
      slots: slots.length > 0 ? slots : window.SKILLNEST_CONFIG.DEFAULT_SLOTS
    };

    const client = db().getClient();
    const { error } = await client
      .from("consultant_profiles")
      .update({
        availability: newAvail,
        availability_text: availText,
        max_weekly_hours: maxHours
      })
      .eq("id", consultantProfile.id);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not update weekly availability."), "error");
      return;
    }

    consultantProfile.availability = newAvail;
    consultantProfile.availability_text = availText;
    consultantProfile.max_weekly_hours = maxHours;
    renderWeeklyAvailabilityPills();
    updateAvailabilityToggleVisual(consultantProfile.is_active);
    modal.classList.add("hidden");
    ui().showToast("Weekly availability updated!", "success");
  }

  // ---------------- EXPERTISE & SKILLS MODAL ----------------
  function openExpertiseModal() {
    const modal = document.getElementById("expertise-modal");
    if (!modal || !consultantProfile) return;

    document.getElementById("exp-headline").value = consultantProfile.headline || "";
    const rateInput = document.getElementById("exp-service-rate");
    if (rateInput) rateInput.value = consultantProfile.availability?.service_rate || "";
    document.getElementById("exp-intro").value = consultantProfile.introduction || "";
    document.getElementById("exp-expertise").value = consultantProfile.expertise || "";
    document.getElementById("exp-cgpa").value = consultantProfile.cgpa || "";
    document.getElementById("exp-grade-badge").value = consultantProfile.grade_badge || "";

    const ownedSkillIds = new Set((consultantProfile.consultant_skills || []).map((cs) => cs.skill_id));
    const listBox = document.getElementById("exp-skills-checkboxes");
    if (listBox) {
      listBox.innerHTML = allSkills
        .map((s) => `
          <label class="flex items-start gap-2.5 p-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container cursor-pointer">
            <input type="checkbox" name="consultant_skill_id" value="${s.id}" ${ownedSkillIds.has(s.id) ? "checked" : ""} class="mt-0.5 w-4 h-4 accent-[#005b44]" />
            <div class="flex flex-col">
              <span class="font-label-sm font-semibold text-on-surface">${ui().escapeHtml(s.skill_name)}</span>
              <span class="text-[11px] text-on-surface-variant">${ui().escapeHtml(s.category)}</span>
            </div>
          </label>
        `)
        .join("");
    }

    modal.classList.remove("hidden");
  }

  async function saveExpertise(e) {
    e.preventDefault();
    const modal = document.getElementById("expertise-modal");
    const headline = document.getElementById("exp-headline").value.trim();
    const serviceRate = (document.getElementById("exp-service-rate")?.value || "").trim();
    const introduction = document.getElementById("exp-intro").value.trim();
    const expertise = document.getElementById("exp-expertise").value.trim();
    const cgpaRaw = document.getElementById("exp-cgpa").value.trim();
    const gradeBadge = document.getElementById("exp-grade-badge").value.trim();
    const selectedSkillIds = Array.from(modal.querySelectorAll("input[name='consultant_skill_id']:checked")).map((c) => c.value);

    const updatedAvail = { ...(consultantProfile.availability || {}) };
    if (serviceRate) updatedAvail.service_rate = serviceRate;
    else delete updatedAvail.service_rate;

    const client = db().getClient();
    const { error } = await client
      .from("consultant_profiles")
      .update({
        headline,
        introduction,
        expertise,
        availability: updatedAvail,
        cgpa: cgpaRaw ? Number(cgpaRaw) : null,
        grade_badge: gradeBadge
      })
      .eq("id", consultantProfile.id);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Could not save freelancer services."), "error");
      return;
    }

    // Sync consultant_skills cleanly
    await client.from("consultant_skills").delete().eq("consultant_id", consultantProfile.id);
    if (selectedSkillIds.length > 0) {
      const rows = selectedSkillIds.map((skillId) => ({
        consultant_id: consultantProfile.id,
        skill_id: skillId,
        proficiency_level: "Advanced"
      }));
      const { error: skillErr } = await client.from("consultant_skills").insert(rows);
      if (skillErr) {
        ui().showToast(ui().friendlyError(skillErr, "Could not save freelancer skills."), "error");
        return;
      }
    }

    ui().showToast("Freelancer services & skills saved!", "success");
    modal.classList.add("hidden");
    setTimeout(() => location.reload(), 500);
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  window.SkillnestConsultant = {
    initConsultantDashboard,
    acceptRequest,
    proposeAlternate,
    declineRequest,
    completeConsultation,
    openAttachment
  };
})();

