/**
 * SKILLNEST — Notifications Center Module
 */
(function initNotificationsModule() {
  const ui = () => window.SkillnestUI;
  const db = () => window.SkillnestDB;

  let currentProfile = null;
  let allNotifications = [];
  let filterMode = "all";

  async function initNotificationsPage() {
    currentProfile = await ui().initDashboardShell({ requireAuthentication: true });
    if (!currentProfile) return;

    document.getElementById("notif-filter-all")?.addEventListener("click", () => setFilter("all"));
    document.getElementById("notif-filter-unread")?.addEventListener("click", () => setFilter("unread"));
    document.getElementById("mark-all-read-btn")?.addEventListener("click", markAllRead);

    await loadNotifications();
  }

  function setFilter(mode) {
    filterMode = mode;
    const allBtn = document.getElementById("notif-filter-all");
    const unreadBtn = document.getElementById("notif-filter-unread");
    if (allBtn && unreadBtn) {
      allBtn.className = mode === "all"
        ? "px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary-container font-label-md font-semibold"
        : "px-3.5 py-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container font-label-md font-semibold";
      unreadBtn.className = mode === "unread"
        ? "px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary-container font-label-md font-semibold"
        : "px-3.5 py-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container font-label-md font-semibold";
    }
    renderNotifications();
  }

  async function loadNotifications() {
    const client = db().getClient();
    if (!client || !currentProfile) return;

    const { data, error } = await client
      .from("notifications")
      .select("*")
      .eq("user_id", currentProfile.id)
      .order("created_at", { ascending: false });

    if (error) {
      ui().showToast(ui().friendlyError(error, "Unable to load notifications."), "error");
      return;
    }
    allNotifications = data || [];
    renderNotifications();
  }

  function renderNotifications() {
    const list = document.getElementById("notifications-list");
    if (!list) return;

    const items = filterMode === "unread"
      ? allNotifications.filter((n) => !n.is_read)
      : allNotifications;

    if (items.length === 0) {
      list.innerHTML = `
        <div class="bg-surface-container-lowest rounded-2xl p-space-xl text-center flex flex-col items-center gap-2 shadow-sm">
          <span class="material-symbols-outlined text-4xl text-outline">notifications_off</span>
          <h3 class="font-headline-sm font-bold text-on-surface">You're All Caught Up</h3>
          <p class="font-body-sm text-on-surface-variant">No ${filterMode === "unread" ? "unread " : ""}notifications right now.</p>
        </div>
      `;
      return;
    }

    const iconMap = {
      request: { icon: "inbox", cls: "bg-tertiary-fixed text-on-tertiary-fixed" },
      accepted: { icon: "event_available", cls: "bg-secondary-container text-primary" },
      rejected: { icon: "cancel", cls: "bg-error-container text-error" },
      completed: { icon: "task_alt", cls: "bg-primary-fixed text-on-primary-fixed" },
      review: { icon: "star", cls: "bg-tertiary-fixed text-tertiary" },
      info: { icon: "info", cls: "bg-surface-container text-primary" }
    };

    list.innerHTML = items
      .map((n) => {
        const ic = iconMap[n.type] || iconMap.info;
        return `
          <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-start justify-between gap-space-md ${n.is_read ? "opacity-80" : "ring-1 ring-primary/30"}">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl ${ic.cls} flex items-center justify-center shrink-0">
                <span class="material-symbols-outlined text-[20px]">${ic.icon}</span>
              </div>
              <div class="flex flex-col gap-0.5">
                <div class="flex items-center gap-2">
                  <h3 class="font-label-md font-bold text-on-surface">${ui().escapeHtml(n.title)}</h3>
                  ${!n.is_read ? `<span class="w-2 h-2 rounded-full bg-primary"></span>` : ""}
                </div>
                <p class="font-body-sm text-on-surface-variant">${ui().escapeHtml(n.message)}</p>
                <span class="font-label-sm text-outline text-[11px]">${ui().timeAgo(n.created_at)}</span>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              ${n.link_url ? `<button type="button" onclick="window.SkillnestNotifications.openNotification('${n.id}', '${ui().escapeHtml(n.link_url)}')" class="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-sm font-semibold hover:bg-primary">Open</button>` : ""}
              ${!n.is_read ? `<button type="button" onclick="window.SkillnestNotifications.markRead('${n.id}')" class="px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface font-label-sm hover:bg-surface-container-high">Mark Read</button>` : ""}
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function markRead(id) {
    const client = db().getClient();
    await client.from("notifications").update({ is_read: true }).eq("id", id);
    allNotifications = allNotifications.map((n) => (n.id === id ? { ...n, is_read: true } : n));
    renderNotifications();
    await ui().refreshShellBadges(currentProfile);
  }

  async function openNotification(id, linkUrl) {
    await markRead(id);
    const resolved = ui().safeRedirectUrl(linkUrl) || ui().pageUrl("student-dashboard.html");
    window.location.href = resolved;
  }

  async function markAllRead() {
    const client = db().getClient();
    const { error } = await client
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", currentProfile.id)
      .eq("is_read", false);

    if (error) {
      ui().showToast(ui().friendlyError(error, "Unable to update notifications."), "error");
      return;
    }
    allNotifications = allNotifications.map((n) => ({ ...n, is_read: true }));
    renderNotifications();
    await ui().refreshShellBadges(currentProfile);
    ui().showToast("All notifications marked as read.", "success");
  }

  window.SkillnestNotifications = {
    initNotificationsPage,
    markRead,
    openNotification
  };
})();

