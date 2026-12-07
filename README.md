# SKILLNEST — Student Skill & Service Management

SKILLNEST (Student Skill & Service Management) is a student-focused freelancing marketplace built with **HTML5**, **CSS3**, **Tailwind CSS**, **Vanilla JavaScript**, and **Supabase** (PostgreSQL, Email-Link Verification Auth, Row Level Security, and Storage).

Students can hire talented peers as **Clients**, showcase skills and deliver services as **Student Freelancers**, or act in **both roles** simultaneously from a single account.

---

## Project Structure

```text
├── index.html                                 # Public Freelance Marketplace Landing Page
├── server.js                                  # Lightweight Node static server for local testing
├── pages/
│   ├── login.html                             # Client & Freelancer Sign In + Forgot Password
│   ├── admin-login.html                       # Dedicated Restricted Admin Login (/admin/login)
│   ├── register.html                          # Client / Freelancer Registration + Verification Link Screen
│   ├── verify-email.html                      # Supabase Email Verification Callback Handler
│   ├── reset-password.html                    # Password Reset Recovery Handler
│   ├── about.html                             # About SKILLNEST & Marketplace Code of Conduct
│   ├── how-it-works.html                      # Client & Freelancer Workflow Overview
│   ├── student-dashboard.html                 # Client Dashboard + Freelancer Review Modal
│   ├── explore-consultants.html               # Find Freelancers Search & Filter Directory
│   ├── consultant-profile.html                # Dynamic Freelancer Profile, Services & Reviews
│   ├── consultation-request.html              # Hire Freelancer Brief Form + Attachment Upload
│   ├── my-requests.html                       # Client Project Requests & Status Tracking
│   ├── consultation-history.html              # Completed Projects & Reviews History
│   ├── consultant-dashboard.html              # Freelancer Dashboard (Requests, Services, Rates, Availability)
│   ├── notifications.html                     # Notifications Center
│   ├── profile-settings.html                  # Marketplace Profile, Photo, Role Switch & Change Password
│   └── admin-dashboard.html                   # Protected SKILLNEST Marketplace Admin Console
├── css/
│   ├── tailwind-config.js                     # Stitch Academic Clarity design tokens
│   ├── style.css                              # Shared base styles & animations
│   └── responsive.css                         # Mobile sidebar drawer & breakpoint rules
├── js/
│   ├── config.js                              # Public Project URL & Anon Key configuration
│   ├── supabase.js                            # Client bootstrap, token validation & storage helpers
│   ├── common.js                              # Shared UI shell, role helpers, callback guard, error mapper
│   ├── auth.js                                # Email+Password signup, verification callback, login & reset
│   ├── landing.js                             # Public marketplace landing hydration
│   ├── student.js                             # Client dashboard, project requests, history & reviews
│   ├── explore.js                             # Freelancer search, filters & pagination
│   ├── profile-view.js                        # Dynamic freelancer profile loader
│   ├── requests.js                            # Hire freelancer request creation & file upload
│   ├── consultant.js                          # Freelancer request handling, services, pricing & availability
│   ├── notifications.js                       # Notifications center logic
│   ├── settings.js                            # Marketplace profile settings, avatar upload & password update
│   └── admin.js                               # Marketplace admin console operations & CSV export
├── database/
│   ├── schema.sql                             # Tables (incl. public_profiles), constraints & triggers
│   ├── policies.sql                           # Row Level Security (RLS) & private Storage policies
│   ├── seed.sql                               # Initial skill & service categories catalog
│   └── migrations/
│       ├── 002_otp_and_rls_hardening.sql      # Public profile projection & strict RLS upgrade
│       ├── 003_sssm_freelancer_roles.sql      # Client/Freelancer role migration & trigger updates
│       └── 004_admin_boosts_moderation.sql    # Timed boosts, service moderation, audit logs & RLS
├── stitch_skillnest_peer_consultation_system/ # Original Google Stitch design backup
├── .env.example
└── .gitignore
```

---

## Backend & Database Setup Instructions

### 1. Run Database SQL Scripts
In **Supabase Dashboard -> SQL Editor**:
- **For a fresh database**, execute in exact order:
  1. `database/schema.sql`
  2. `database/policies.sql`
  3. `database/seed.sql`
- **For an existing deployment**, run:
  1. `database/migrations/002_otp_and_rls_hardening.sql` (if not already applied)
  2. `database/migrations/003_sssm_freelancer_roles.sql` (updates `role_preference` constraint for `'client'`/`'freelancer'`/`'both'`, migrates existing rows safely while preserving all IDs/records, and updates trigger notifications)
  3. `database/migrations/004_admin_boosts_moderation.sql` (adds freelancer boost windows, featured flags, service/review/project moderation fields, soft-delete support, `admin_audit_logs`, and strict RLS triggers).

### 2. Configure Email Verification Link Authentication
SKILLNEST uses **Email + Password registration with verification link confirmation** (`signUp` with `emailRedirectTo` -> `pages/verify-email.html`):
1. Go to **Authentication -> Providers -> Email**:
   - Enable **Email** provider and keep **Confirm email** enabled.
2. Go to **Authentication -> Emails (Templates)** and verify **Confirm Signup** uses `{{ .ConfirmationURL }}` (the clickable verification button/link rather than an OTP code):
   ```html
   <h2>Confirm your SKILLNEST account</h2>
   <p>Welcome to SKILLNEST (Student Skill & Service Management). Click the button below to verify your email address:</p>
   <p><a href="{{ .ConfirmationURL }}">Verify Email Address</a></p>
   ```
3. Under **Authentication -> URL Configuration**:
   - Set **Site URL** to your local or deployed origin (e.g. `http://127.0.0.1:5500` or your deployed URL).
   - Add **Redirect URLs**:
     - `http://127.0.0.1:5500/pages/verify-email.html`
     - `http://127.0.0.1:5500/pages/reset-password.html`
     - `http://127.0.0.1:5500/pages/login.html`
     - *(And the matching `https://your-deployed-domain/pages/...` URLs when deployed.)*

### 3. Connect Public Frontend Config
Open `js/config.js` (or define `window.SKILLNEST_LOCAL_CONFIG` inside `js/config.local.js`) with your public **Supabase Project URL** and **anon / public key**. Never put `service_role` keys in frontend files.

### 4. Provision & Sign In as Administrator
1. Create your administrator user (`skillnestsssm@gmail.com`) in **Supabase Dashboard -> Authentication -> Users -> Add User** (with a secure password set directly in Supabase Dashboard and **Auto Confirm User** checked).
2. Promote that account to Admin in **Supabase SQL Editor**:
   ```sql
   UPDATE public.profiles
   SET is_admin = TRUE, is_verified = TRUE, is_suspended = FALSE, deleted_at = NULL
   WHERE lower(email) = 'skillnestsssm@gmail.com';
   ```
3. Open `/admin/login` (e.g. `http://127.0.0.1:5500/admin/login`) — normal `pages/login.html` does not expose Admin sign-in. Verified admins are routed to `/admin`.

---

## Running Locally

```bash
git clone https://github.com/TanmayGhadi/SKILLNESTSSSM.git
cd SKILLNESTSSSM
npm start
# or: node server.js
```

Open [http://127.0.0.1:5500/](http://127.0.0.1:5500/).

> Zero third-party build steps are required (`server.js` uses built-in Node.js modules). Copy `.env.example` or create `js/config.local.js` (excluded by `.gitignore`) if overriding Supabase credentials locally.

---

## Mobile-First Responsive Design

All 18 pages (`index.html` + `pages/*.html`) are engineered mobile-first across `320px–374px`, `375px–430px`, `431px–600px`, `601px–1024px`, `1025px–1440px`, and `1441px+`:
- Collapsible mobile drawer sidebar (`css/responsive.css`) + reusable role-aware mobile bottom navigation bar (`js/common.js`) for Client, Freelancer, and Admin workspaces.
- Fluid `clamp()` typography, minimum 44px touch targets on touch screens, safe-area inset support, `min-width: 0` grid/flex overflow protection, and bounded horizontal scrolling on tables.

---

## Pushing Updates to GitHub

```bash
git status
git add .
git commit -m "Update SKILLNEST responsive UI and documentation"
git push -u origin main
```

