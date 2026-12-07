/**
 * SKILLNEST — Project / Hire Freelancer Request Form Module
 * Handles freelancer selection, kickoff slot picking, secure file upload,
 * validation, and saving client project requests.
 */
(function initRequestsModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let currentProfile = null;
  let consultantsList = [];
  let selectedConsultant = null;
  let selectedSlot = "4:00 PM - 4:45 PM";
  let selectedDateStr = "";
  let uploadedFile = null;

  async function initRequestFormPage() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) return;

    const params = new URLSearchParams(window.location.search);
    const consultantIdParam = params.get("consultant");

    initDateDefaults();
    initModeToggles();
    initFileUpload();

    await loadConsultants(consultantIdParam);

    const form = document.getElementById("consultationForm");
    if (form) {
      form.addEventListener("submit", handleFormSubmit);
    }
  }

  function initDateDefaults() {
    const dateInput = document.getElementById("preferred-date-input");
    const today = new Date();
    const minDate = today.toISOString().split("T")[0];
    const tomorrow = new Date(today.getTime() + 86400000).toISOString().split("T")[0];
    if (dateInput) {
      dateInput.min = minDate;
      dateInput.value = tomorrow;
      selectedDateStr = tomorrow;
      dateInput.addEventListener("change", () => {
        selectedDateStr = dateInput.value;
      });
    }

    // Quick date ribbon buttons
    const ribbon = document.getElementById("quick-date-ribbon");
    if (ribbon) {
      const days = [0, 1, 2, 3].map((offset) => {
        const d = new Date(today.getTime() + offset * 86400000);
        const iso = d.toISOString().split("T")[0];
        const top = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short" });
        const mid = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        return { iso, top, mid, isDefault: offset === 1 };
      });

      ribbon.innerHTML = days
        .map((d) => `
          <button type="button" data-quick-date="${d.iso}" class="quick-date-btn flex-1 py-2 px-3 rounded-lg ${d.isDefault ? "bg-primary-container text-on-primary-container" : "bg-surface-container-lowest hover:bg-surface-container text-on-surface"} shadow-sm flex flex-col items-center gap-0.5 transition-colors">
            <span class="font-label-sm text-[10px] uppercase font-semibold">${d.top}</span>
            <span class="font-label-md font-bold">${d.mid}</span>
          </button>
        `)
        .join("");

      ribbon.querySelectorAll(".quick-date-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          ribbon.querySelectorAll(".quick-date-btn").forEach((b) => {
            b.className = "quick-date-btn flex-1 py-2 px-3 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-on-surface shadow-sm flex flex-col items-center gap-0.5 transition-colors";
          });
          btn.className = "quick-date-btn flex-1 py-2 px-3 rounded-lg bg-primary-container text-on-primary-container shadow-sm flex flex-col items-center gap-0.5 transition-colors";
          const val = btn.getAttribute("data-quick-date");
          selectedDateStr = val;
          if (dateInput) dateInput.value = val;
        });
      });
    }
  }

  function initModeToggles() {
    document.querySelectorAll("input[name='consult_mode']").forEach((radio) => {
      radio.addEventListener("change", () => {
        const onlineLabel = document.getElementById("modeOnlineLabel");
        const inPersonLabel = document.getElementById("modeInPersonLabel");
        if (!onlineLabel || !inPersonLabel) return;
        if (radio.value === "online") {
          onlineLabel.className = "relative flex items-start gap-3 p-3.5 rounded-xl cursor-pointer bg-secondary-container transition-all";
          inPersonLabel.className = "relative flex items-start gap-3 p-3.5 rounded-xl cursor-pointer bg-surface-container-low hover:bg-surface-container transition-all";
        } else {
          inPersonLabel.className = "relative flex items-start gap-3 p-3.5 rounded-xl cursor-pointer bg-secondary-container transition-all";
          onlineLabel.className = "relative flex items-start gap-3 p-3.5 rounded-xl cursor-pointer bg-surface-container-low hover:bg-surface-container transition-all";
        }
      });
    });
  }

  function initFileUpload() {
    const dropZone = document.getElementById("attachmentDropZone");
    const fileInput = document.getElementById("attachmentInput");
    const preview = document.getElementById("filePreview");
    const fileNameEl = document.getElementById("filePreviewName");
    const fileSizeEl = document.getElementById("filePreviewSize");
    const removeBtn = document.getElementById("removeAttachmentBtn");

    if (!dropZone || !fileInput) return;

    dropZone.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      if (f.size > 15 * 1024 * 1024) {
        ui().showToast("File exceeds 15MB maximum limit.", "error");
        fileInput.value = "";
        return;
      }
      uploadedFile = f;
      if (fileNameEl) fileNameEl.textContent = f.name;
      if (fileSizeEl) fileSizeEl.textContent = `(${(f.size / 1024).toFixed(1)} KB)`;
      if (preview) preview.classList.remove("hidden");
    });

    if (removeBtn) {
      removeBtn.addEventListener("click", () => {
        uploadedFile = null;
        fileInput.value = "";
        if (preview) preview.classList.add("hidden");
      });
    }
  }

  async function loadConsultants(preselectId) {
    const client = db().getClient();
    if (!client) return;

    const { data, error } = await client
      .from("consultant_profiles")
      .select(`
        id, user_id, headline, expertise, availability, availability_text, is_active,
        public_profiles!fk_consultant_public_profile!inner (id, full_name, department, semester, avatar_url, is_active_account),
        consultant_skills (skills(id, skill_name, category))
      `)
      .eq("is_active", true)
      .eq("public_profiles.is_active_account", true)
      .neq("user_id", currentProfile.id);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Unable to load freelancers."), "error");
      return;
    }

    consultantsList = (data || []).map((c) => ({
      ...c,
      profiles: c.public_profiles || c.profiles || {}
    }));
    const selector = document.getElementById("consultant-select");
    if (selector) {
      if (consultantsList.length === 0) {
        selector.innerHTML = `<option value="">No active freelancers available</option>`;
        return;
      }
      selector.innerHTML = consultantsList
        .map((c) => {
          const p = c.profiles || {};
          return `<option value="${c.id}">${ui().escapeHtml(p.full_name)} — ${ui().escapeHtml(p.department || "")} (${ui().escapeHtml(c.headline || "Freelancer")})</option>`;
        })
        .join("");

      if (preselectId && consultantsList.some((c) => c.id === preselectId)) {
        selector.value = preselectId;
      }

      selector.addEventListener("change", () => {
        selectConsultantById(selector.value);
      });

      selectConsultantById(selector.value);
    }
  }

  function selectConsultantById(id) {
    selectedConsultant = consultantsList.find((c) => c.id === id) || null;
    if (!selectedConsultant) return;

    const p = selectedConsultant.profiles || {};
    const firstName = p.full_name.split(" ")[0];

    setText("req-page-heading", `Hire ${p.full_name}`);
    setText("req-page-sub", `Share your project scope and timeline so ${firstName} can review your brief and confirm availability.`);
    setText("mini-consultant-name", p.full_name);
    setText("mini-consultant-meta", `${selectedConsultant.headline || "Student Freelancer"} • ${p.department || ""} ${p.semester || ""}`);
    setText("mini-consultant-avail", selectedConsultant.availability?.service_rate || selectedConsultant.availability_text || "Active");

    const avatarBox = document.getElementById("mini-consultant-avatar");
    if (avatarBox) avatarBox.innerHTML = ui().avatarHtml(p, p.avatar_url, "w-14 h-14", "rounded-full");

    // Populate topic/skill options
    const topicSelect = document.getElementById("topic-select");
    if (topicSelect) {
      const skills = (selectedConsultant.consultant_skills || []).map((cs) => cs.skills).filter(Boolean);
      if (skills.length > 0) {
        topicSelect.innerHTML = skills
          .map((s) => `<option value="${s.id}" data-name="${ui().escapeHtml(s.skill_name)}">${ui().escapeHtml(s.skill_name)} (${ui().escapeHtml(s.category)})</option>`)
          .join("") + `<option value="" data-name="Custom Freelance Project">Custom Project / Technical Service</option>`;
      } else {
        topicSelect.innerHTML = `<option value="" data-name="${ui().escapeHtml(selectedConsultant.headline || "Freelance Service")}">${ui().escapeHtml(selectedConsultant.headline || "Freelance Service")}</option>`;
      }
    }

    // Populate slots from consultant availability or defaults
    const slots = selectedConsultant.availability?.slots?.length
      ? selectedConsultant.availability.slots
      : window.SKILLNEST_CONFIG.DEFAULT_SLOTS;

    renderSlotButtons(slots);
  }

  function renderSlotButtons(slots) {
    const group = document.getElementById("slotChipsGroup");
    if (!group) return;
    selectedSlot = slots[0];

    group.innerHTML = slots
      .map((slot, idx) => `
        <button type="button" data-slot="${ui().escapeHtml(slot)}" class="slot-btn px-3 py-2 rounded-lg ${idx === 0 ? "bg-primary-container text-on-primary-container font-semibold" : "bg-surface-container-lowest hover:bg-surface-container text-on-surface font-medium"} font-label-md text-center shadow-sm flex items-center justify-center gap-1.5 transition-all">
          <span class="material-symbols-outlined text-sm leading-none ${idx === 0 ? "" : "text-outline"}">schedule</span>
          <span>${ui().escapeHtml(slot)}</span>
        </button>
      `)
      .join("");

    group.querySelectorAll(".slot-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        group.querySelectorAll(".slot-btn").forEach((b) => {
          b.className = "slot-btn px-3 py-2 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-on-surface font-label-md font-medium text-center shadow-sm flex items-center justify-center gap-1.5 transition-all";
        });
        btn.className = "slot-btn px-3 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-semibold text-center shadow-sm flex items-center justify-center gap-1.5 transition-all";
        selectedSlot = btn.getAttribute("data-slot");
      });
    });
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!selectedConsultant || !currentProfile) {
      ui().showToast("Please select a freelancer first.", "warning");
      return;
    }

    const title = document.getElementById("consultation-title").value.trim();
    const topicSelect = document.getElementById("topic-select");
    const selectedOpt = topicSelect.options[topicSelect.selectedIndex];
    const skillId = topicSelect.value || null;
    const topicName = selectedOpt?.getAttribute("data-name") || selectedOpt?.textContent || "Freelance Service";
    const description = document.getElementById("doubt-details").value.trim();
    const mode = document.querySelector("input[name='consult_mode']:checked")?.value || "online";
    const preferredDate = document.getElementById("preferred-date-input").value || selectedDateStr;

    if (title.length < 3) {
      ui().showToast("Please provide a clear project title.", "warning");
      return;
    }
    if (description.length < 10) {
      ui().showToast("Please describe your project requirements in at least 10 characters.", "warning");
      return;
    }
    if (!preferredDate) {
      ui().showToast("Please choose a preferred date.", "warning");
      return;
    }

    const submitBtn = document.getElementById("submit-request-btn");
    const originalHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-base">sync</span><span>Submitting Request...</span>`;

    try {
      const client = db().getClient();

      // Check emergency pause setting
      const { data: pauseSetting } = await client
        .from("platform_settings")
        .select("value")
        .eq("key", "emergency_pause")
        .maybeSingle();

      if (pauseSetting?.value?.enabled) {
        throw new Error("New project requests are temporarily paused by Marketplace Administration.");
      }

      let attachmentPath = "";
      let attachmentName = "";
      if (uploadedFile) {
        const uploaded = await db().uploadToStorage("attachments", uploadedFile, currentProfile.id);
        attachmentPath = uploaded.path;
        attachmentName = uploadedFile.name;
      }

      const { error } = await client.from("consultation_requests").insert({
        student_id: currentProfile.id,
        consultant_id: selectedConsultant.id,
        skill_id: skillId,
        title,
        topic: topicName,
        description,
        mode,
        preferred_date: preferredDate,
        preferred_time: selectedSlot,
        attachment_url: attachmentPath,
        attachment_name: attachmentName
      });

      if (error) throw error;

      // Show confirmation modal
      setText("modalSelectedSlot", `${ui().formatDate(preferredDate)} • ${selectedSlot}`);
      setText("modalSelectedMode", mode === "online" ? "Remote / Online Sync" : "On-Campus Meeting");
      setText("modalSelectedFile", attachmentName || "None attached");
      setText("modalConsultantName", selectedConsultant.profiles?.full_name || "the freelancer");

      const modal = document.getElementById("submissionSuccessModal");
      if (modal) modal.classList.remove("hidden");
    } catch (err) {
      ui().showToast(ui().friendlyError(err, "Something went wrong while submitting your request. Please try again."), "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHtml;
    }
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  window.SkillnestRequests = { initRequestFormPage };
})();

