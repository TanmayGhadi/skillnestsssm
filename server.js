/**
 * SKILLNEST — Lightweight Local Static Dev Server (Zero external dependencies)
 * Run with: node server.js
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 5500;
const ROOT = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8"
};

const ROUTE_ALIASES = {
  "/admin/login": "pages/admin-login.html",
  "/admin": "pages/admin-dashboard.html",
  "/login": "pages/login.html",
  "/register": "pages/register.html",
  "/signup": "pages/register.html",
  "/verify-email": "pages/verify-email.html",
  "/forgot-password": "pages/login.html",
  "/reset-password": "pages/reset-password.html",
  "/about": "pages/about.html",
  "/how-it-works": "pages/how-it-works.html",
  "/explore": "pages/explore-consultants.html",
  "/find-freelancers": "pages/explore-consultants.html",
  "/services": "pages/explore-consultants.html",
  "/freelancer": "pages/consultant-profile.html",
  "/hire": "pages/consultation-request.html",
  "/create-project": "pages/consultation-request.html",
  "/dashboard": "pages/student-dashboard.html",
  "/client-dashboard": "pages/student-dashboard.html",
  "/freelancer-dashboard": "pages/consultant-dashboard.html",
  "/my-requests": "pages/my-requests.html",
  "/my-projects": "pages/my-requests.html",
  "/history": "pages/consultation-history.html",
  "/notifications": "pages/notifications.html",
  "/profile": "pages/profile-settings.html",
  "/settings": "pages/profile-settings.html"
};

const server = http.createServer((req, res) => {
  const rawUrlPath = (req.url || "/").split("?")[0];
  const cleanUrlPath = rawUrlPath.length > 1 ? rawUrlPath.replace(/\/+$/, "") : rawUrlPath;

  let safePath;
  if (ROUTE_ALIASES[cleanUrlPath]) {
    safePath = ROUTE_ALIASES[cleanUrlPath];
  } else {
    safePath = path.normalize(decodeURIComponent(rawUrlPath)).replace(/^(\.\.[/\\])+/, "");
    if (safePath === "/" || safePath === "\\") safePath = "index.html";
  }

  let filePath = path.join(ROOT, safePath);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (!err && stats.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("404 Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      res.end(data);
    });
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`SKILLNEST local server running at http://127.0.0.1:${PORT}/`);
});

