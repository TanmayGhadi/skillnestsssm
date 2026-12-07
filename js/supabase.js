/**
 * SKILLNEST — Backend Client, Session Validation & Storage Helpers
 * Initializes the auth/data client from window.SKILLNEST_CONFIG and enforces
 * session validation, auth state listeners, and safe file uploads.
 */
(function initSupabaseModule() {
  let clientInstance = null;
  let authListenerBound = false;

  function isConfigured() {
    const cfg = window.SKILLNEST_CONFIG || {};
    const url = (cfg.SUPABASE_URL || "").trim();
    const key = (cfg.SUPABASE_ANON_KEY || "").trim();
    return (
      Boolean(url) &&
      Boolean(key) &&
      !url.includes("YOUR_SUPABASE_URL") &&
      !key.includes("YOUR_SUPABASE_ANON_KEY") &&
      url.startsWith("https://")
    );
  }

  function getClient() {
    if (!isConfigured()) return null;
    if (!clientInstance && window.supabase && typeof window.supabase.createClient === "function") {
      clientInstance = window.supabase.createClient(
        window.SKILLNEST_CONFIG.SUPABASE_URL,
        window.SKILLNEST_CONFIG.SUPABASE_ANON_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storage: window.localStorage
          }
        }
      );

      if (!authListenerBound) {
        authListenerBound = true;
        clientInstance.auth.onAuthStateChange((event) => {
          if (event === "SIGNED_OUT") {
            window._skillnestCachedProfile = null;
          } else if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
            window._skillnestCachedProfile = null;
          }
        });
      }
    }
    return clientInstance;
  }

  async function getSession() {
    const client = getClient();
    if (!client) return null;
    try {
      const { data, error } = await client.auth.getSession();
      if (error || !data?.session) return null;

      let activeSession = data.session;
      const nowSec = Math.floor(Date.now() / 1000);
      if (activeSession.expires_at && activeSession.expires_at <= nowSec + 30) {
        const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
        if (!refreshErr && refreshed?.session) {
          activeSession = refreshed.session;
        }
      }

      // Validate token with auth server, but only invalidate local session on real auth rejections
      const { data: userData, error: userErr } = await client.auth.getUser();
      if (userErr) {
        const status = Number(userErr.status || 0);
        const msg = String(userErr.message || "").toLowerCase();
        if (
          status === 401 ||
          status === 403 ||
          msg.includes("invalid jwt") ||
          msg.includes("does not exist") ||
          msg.includes("session_not_found")
        ) {
          window._skillnestCachedProfile = null;
          return null;
        }
        return activeSession;
      }

      if (!userData?.user) {
        window._skillnestCachedProfile = null;
        return null;
      }
      return activeSession;
    } catch {
      return null;
    }
  }

  async function getCurrentProfile(forceRefresh = false) {
    const client = getClient();
    if (!client) return null;
    if (!forceRefresh && window._skillnestCachedProfile) {
      return window._skillnestCachedProfile;
    }
    const session = await getSession();
    if (!session?.user) {
      window._skillnestCachedProfile = null;
      return null;
    }

    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    const { data: consultantRow } = await client
      .from("consultant_profiles")
      .select("*")
      .eq("user_id", session.user.id)
      .maybeSingle();
    data.consultant_profile = consultantRow || null;

    window._skillnestCachedProfile = data;
    return window._skillnestCachedProfile;
  }

  async function uploadToStorage(bucket, file, folderPrefix) {
    const client = getClient();
    if (!client) throw new Error("Service is temporarily unavailable.");
    if (!file) throw new Error("Please select a file to upload.");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${folderPrefix}/${Date.now()}_${safeName}`;

    const { data, error } = await client.storage.from(bucket).upload(filePath, file, {
      cacheControl: "3600",
      upsert: false
    });
    if (error) throw error;

    if (bucket === "avatars") {
      const { data: urlData } = client.storage.from(bucket).getPublicUrl(data.path);
      return { path: data.path, url: urlData.publicUrl };
    }

    const { data: signedData, error: signErr } = await client.storage
      .from(bucket)
      .createSignedUrl(data.path, 3600);

    return {
      path: data.path,
      url: signErr ? "" : signedData.signedUrl
    };
  }

  async function getSignedAttachmentUrl(pathOrUrl) {
    if (!pathOrUrl) return "";
    if (pathOrUrl.startsWith("http")) return pathOrUrl;
    const client = getClient();
    if (!client) return "";
    const { data, error } = await client.storage
      .from("attachments")
      .createSignedUrl(pathOrUrl, 3600);
    if (error) return "";
    return data.signedUrl;
  }

  window.SkillnestDB = {
    isConfigured,
    getClient,
    getSession,
    getCurrentProfile,
    uploadToStorage,
    getSignedAttachmentUrl,
    clearProfileCache: () => {
      window._skillnestCachedProfile = null;
    }
  };
})();
