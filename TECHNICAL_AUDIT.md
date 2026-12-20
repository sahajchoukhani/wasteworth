# WasteWorth — Comprehensive Technical Audit

**Audit Date:** 2026-12-21  
**Project Directory:** `/Users/sahaj/Desktop/sahaj`  
**Repository:** `https://github.com/sahajchoukhani/wasteworth.git`  
**Production URL:** `https://wasteworth-ten.vercel.app/`  
**Audited Commit:** `2986626` (`main` tracking `origin/main`)  
**Scope:** Read-only audit — no code fixes, commits, pushes, or production changes made.

---

## 1. Executive Summary

The reported error — **`"Failed to store uploaded image."`** when uploading a logo (or material photo) — has been **reproduced on production** and traced to a concrete, verified root cause:

1. **Production is NOT connected to Supabase.** Calling `GET https://wasteworth-ten.vercel.app/api/products` returns `"backendMode":"tmp-ephemeral"`.
2. **The upload fallback writes to a read-only directory on Vercel Serverless.** In `src/lib/storage.ts`, `uploadPrivateFile()` does **not** use `resolveStoreFile()` or `/tmp`. When `getSupabaseAdmin()` returns `null`, it executes `fs.mkdirSync(path.join(process.cwd(), 'data', 'uploads', folder), { recursive: true })` and `fs.writeFileSync(...)`, which fails on Vercel's read-only deployment bundle filesystem.
3. **`src/app/api/uploads/route.ts` swallows the underlying error** in a bare `catch {}` block and returns HTTP `500` with `{"error":"Failed to store uploaded image."}`.

Beyond uploads, the audit identified **critical production security and data-persistence gaps** (default hardcoded admin passcode, non-cryptographic base64 cookie token, ephemeral `/tmp` data loss, unauthenticated upload abuse potential, missing CSRF/rate-limit persistence, and unconfigured branch protection / Git email formatting).

---

## 2. Verified Root Cause: Upload Failure Reproduction

### Production Reproduction (Verified)
Sending a valid 1×1 PNG to production:
```bash
curl -i -s -F "file=@ww_1x1.png;type=image/png" -F "folder=logos" \
  https://wasteworth-ten.vercel.app/api/uploads
```
**Observed response:**
```http
HTTP/2 500
content-type: application/json
x-matched-path: /api/uploads
x-vercel-cache: MISS

{"error":"Failed to store uploaded image."}
```

### Production Backend Mode Check (Verified)
`GET https://wasteworth-ten.vercel.app/api/products` returned:
- HTTP `200`
- The 5 seeded products from `src/lib/catalog.ts`
- **`"backendMode":"tmp-ephemeral"`**

### Exact Code Path Trace
1. **Frontend:**
   - Customization Wizard logo upload: `src/components/WasteWizardSection.tsx` (`handleLogoUpload`, lines 209–234) posts `FormData` (`file`, `folder='logos'`) to `/api/uploads`.
   - Customization Wizard material photo upload: `src/components/WasteWizardSection.tsx` (`handleMaterialImages`, lines 155–207) posts `FormData` (`file`, `folder='materials'`) to `/api/uploads`.
   - B2B Décor logo upload: `src/components/WasteWorthFormSection.tsx` (`handleLogoChange`, lines 36–61) posts `FormData` (`file`, `folder='logos'`) to `/api/uploads`.
   - All three flows hit the **exact same broken endpoint** in production.
2. **API Route:** `src/app/api/uploads/route.ts` (lines 8–64)
   - Validates rate limit, `file instanceof File`, MIME type (`image/jpeg`, `image/png`, `image/webp`), and size (`<= 4 MB`).
   - Calls `uploadPrivateFile(buffer, file.name, file.type, folder)` (lines 42–47).
   - Catches **all** errors without logging (`catch { return 500 }`, lines 59–64).
3. **Storage Layer:** `src/lib/storage.ts` (lines 236–263)
   - Calls `getSupabaseAdmin()` (line 249).
   - Because `isSupabaseConfigured()` (`src/lib/supabase/server.ts`, lines 5–11) evaluates to `false` in production, `getSupabaseAdmin()` returns `null`.
   - Execution drops into lines 258–262:
     ```ts
     const localDir = path.join(PRIMARY_DATA_DIR, 'uploads', folder);
     fs.mkdirSync(/*turbopackIgnore: true*/ localDir, { recursive: true });
     const localFile = path.join(PRIMARY_DATA_DIR, 'uploads', uniqueName);
     fs.writeFileSync(/*turbopackIgnore: true*/ localFile, buffer);
     ```
   - `PRIMARY_DATA_DIR` is `path.join(process.cwd(), 'data')` (line 14). On Vercel Serverless, `process.cwd()` is read-only. `mkdirSync`/`writeFileSync` throws, triggering the generic HTTP `500`.
4. **Admin Read Path (Same Bug):** `createSignedAdminUrl()` (`src/lib/storage.ts`, lines 265–296) also reads only from `PRIMARY_DATA_DIR/uploads/`.

> **Note:** Falling back to `/tmp` for uploads would **not** be a production fix because `/tmp` is ephemeral per serverless instance and cannot reliably be read back by `/admin` on another invocation. The proper fix is wiring **Supabase Storage** (`customer-uploads` private bucket) and failing loudly when storage is not configured in production.

---

## 3. Repository & Architecture Inventory

### Stack (from `package.json`)
- **Framework:** Next.js `16.4.6` (App Router, Turbopack), React `19.3.0`, TypeScript `^5` (`npx tsc --noEmit` passed with 0 errors)
- **Styling:** Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`)
- **Motion / 3D:** `gsap ^3.15.1`, `lenis ^1.3.28`, `framer-motion ^14.14.0`, `three ^0.187.0`, `@react-three/fiber ^9.8.2`
- **Backend SDK:** `@supabase/supabase-js ^2.119.2`, `@supabase/ssr ^0.12.7`
- **Icons:** `lucide-react ^1.80.0`

### Local Environment
- `.env.example` exists; **no `.env.local` or `.env` file** exists locally.
- No `.vercel/` link directory exists locally.
- `next.config.ts` sets `images: { unoptimized: true }` and configures Turbopack CSS rules.

### API Surface
| Route | Methods | Auth | Rate Limit | Backing Store |
|---|---|---|---|---|
| `/api/uploads` | `POST` | Public | 25/min/IP (in-memory) | Supabase Storage → broken `data/uploads/` fallback |
| `/api/products` | `GET`, `POST` | `GET` public (`?all=1` checks admin), `POST` admin | None | Supabase `products` → JSON/seed fallback |
| `/api/products/[id]` | `PATCH` | Admin | None | Supabase `products` → JSON fallback |
| `/api/requests` | `GET`, `POST` | `GET` admin, `POST` public | `POST` 10/min/IP (in-memory) | Supabase `customization_requests` → JSON/`/tmp` fallback |
| `/api/requests/[id]` | `PATCH` | Admin | None | Supabase `customization_requests` → JSON/`/tmp` fallback |
| `/api/decor-enquiries` | `GET`, `POST` | `GET` admin, `POST` public | `POST` 10/min/IP (in-memory) | Supabase `decor_enquiries` → JSON/`/tmp` fallback |
| `/api/decor-enquiries/[id]` | `PATCH` | Admin | None | Supabase `decor_enquiries` → JSON/`/tmp` fallback |
| `/api/admin/auth` | `GET`, `POST`, `DELETE` | Public login / cookie | None | Passcode cookie + optional Supabase Auth read |

---

## 4. Feature-by-Feature Status Matrix

| Feature / Area | Status | Evidence & Notes |
|---|---|---|
| Public homepage, Worth Tunnel, Collection, Process, Loop, Story | **Functional** | Verified code structure and live `200 OK` on `/api/products`; real photos stored locally in `public/images/real/`. |
| Product Catalog (`GET /api/products`) | **Degraded (Seed Fallback)** | Production returns `"backendMode":"tmp-ephemeral"`; not reading from PostgreSQL. |
| Logo upload (Wizard Step 3) | **Broken on Production** | Verified HTTP `500` on `POST /api/uploads`. |
| Material photo uploads (Wizard Step 4) | **Broken on Production** | Same endpoint (`/api/uploads`) fails with HTTP `500`. |
| B2B Décor logo upload (`WasteWorthFormSection`) | **Broken on Production** | Same endpoint (`/api/uploads`) fails with HTTP `500`. |
| Customization request submission (`POST /api/requests`) | **Partially Functional / Ephemeral** | Works without Supabase by writing to `/tmp/wasteworth-submissions.json` on Vercel, meaning **submissions can disappear** across cold starts or instances. |
| B2B Décor enquiry submission (`POST /api/decor-enquiries`) | **Partially Functional / Ephemeral** | Same `/tmp` ephemeral fallback risk. |
| Admin login (`POST /api/admin/auth`) | **Insecure / Partial** | Uses hardcoded default passcode `WASTEWORTH2026` if `ADMIN_PASSCODE` env var is unset; no rate limiting; **no Supabase Auth email/password login UI** in `/admin/page.tsx`. |
| Admin enquiry & product management (`/admin`) | **Dependent on Config** | Full UI exists (KPIs, search, filters, pricing, notes, status updates, product create/publish/unpublish), but reads ephemeral `/tmp` data in production without Supabase. |
| Product Edit / Delete in `/admin` | **Partially Implemented** | API has `PATCH /api/products/[id]` and UI supports Publish/Unpublish + Add Product, but **no inline Edit form** or Delete action in UI. |
| Individual Enquiry Detail Page | **Not Implemented as Route** | Uses split-pane inspector inside `/admin` rather than a dedicated `/admin/requests/[id]` route. |
| Unused legacy components in repo | **Tech Debt** | `src/components/HeroSection.tsx`, `src/components/KineticMarquee.tsx`, `src/components/MagneticButton.tsx`, `src/components/ScrollProgressBar.tsx`, and legacy SVGs in `public/images/*.svg` remain in repo. |

---

## 5. Findings by Severity

### CRITICAL

1. **C-1 — Production has no Supabase connection (`backendMode: "tmp-ephemeral"`)**
   - **Verified:** `GET https://wasteworth-ten.vercel.app/api/products` returns `"backendMode":"tmp-ephemeral"`.
   - **Impact:** No durable PostgreSQL persistence; customer requests and décor enquiries written to `/tmp` are ephemeral and can be lost on serverless recycle or across regions/instances.
   - **Affected Files:** `src/lib/supabase/server.ts`, `src/lib/storage.ts`, Vercel Environment Variables.
   - **Fix:** Provision Supabase project, run `supabase/migrations/001_initial_schema.sql`, configure all required env vars in Vercel (separate Dev/Preview and Production projects), and disallow silent `/tmp` fallback in `NODE_ENV === 'production'`.

2. **C-2 — All file uploads fail with HTTP 500 in production**
   - **Verified:** `POST https://wasteworth-ten.vercel.app/api/uploads` returns `HTTP/2 500 {"error":"Failed to store uploaded image."}`.
   - **Root Cause:** `uploadPrivateFile()` (`src/lib/storage.ts:258–262`) writes directly to `process.cwd()/data/uploads/`, which is read-only on Vercel Serverless.
   - **Fix:** Configure Supabase Storage (`customer-uploads` private bucket) and remove the silent `data/uploads/` fallback in production; add structured server error logging (`console.error`) without leaking internals to clients.

3. **C-3 — Hardcoded default admin passcode & weak session token**
   - **Verified:** `src/lib/adminAuth.ts:7–14`:
     - `getAdminPasscode()` defaults to `'WASTEWORTH2026'` if `ADMIN_PASSCODE` is unset.
     - `getExpectedToken()` is simply `Buffer.from('ww-atelier:' + pass).toString('base64')` — reversible encoding, no HMAC signing, no rotation/expiry server-side, and `src/app/admin/page.tsx` even displays `Default: WASTEWORTH2026` on the login screen!
   - **Verified:** `src/app/api/admin/auth/route.ts:25–30` sets the cookie **without `secure: process.env.NODE_ENV === 'production'`**, and has **no rate limiting** on brute-force passcode attempts.
   - **Impact:** Anyone who reads the login page or repo can access `/admin` and all customer PII if `ADMIN_PASSCODE` is not overridden.
   - **Fix:** Migrate `/admin` login to **Supabase Auth (email + password)** verified against `public.admin_users`, remove the default passcode fallback and UI hint in production, add `secure: true`, and rate-limit login attempts.

### HIGH

4. **H-1 — In-memory rate limiter is ineffective on Vercel Serverless**
   - **Verified:** `src/lib/rateLimit.ts:8` uses a module-level `Map`.
   - **Impact:** Serverless instances do not share memory and recycle frequently; rate limits reset per cold start and do not prevent spam/upload abuse.
   - **Fix:** Use durable rate limiting (e.g., Upstash Redis / Vercel KV or Postgres-backed limiter) for `/api/uploads`, `/api/requests`, `/api/decor-enquiries`, and `/api/admin/auth`.

5. **H-2 — File upload validation trusts client-supplied `file.type` only**
   - **Verified:** `src/app/api/uploads/route.ts:28–33` checks only `file.type` (which can be spoofed by the client). No magic-byte inspection is performed.
   - **Impact:** Non-image files could be uploaded with a spoofed `Content-Type: image/png`.
   - **Fix:** Inspect file header magic bytes (`FF D8 FF` JPEG, `89 50 4E 47` PNG, `52 49 46 46 ... 57 45 42 50` WEBP) before writing to storage.

6. **H-3 — Unauthenticated `POST /api/uploads` allows orphaned file uploads**
   - **Verified:** `src/app/api/uploads/route.ts` has no authentication, CAPTCHA/BotID, or cleanup job for abandoned uploads.
   - **Impact:** Attackers or abandoned wizard sessions can fill Supabase Storage up to the plan quota.
   - **Fix:** Enforce BotID/Turnstile or signed upload tokens, keep strict per-IP durable rate limits, and run a periodic cleanup for unreferenced objects in `customer-uploads`.

7. **H-4 — No server-side verification that submitted `uploadedImagePaths` / `logoPath` exist or are valid**
   - **Verified:** `src/app/api/requests/route.ts:74–79` accepts arbitrary sanitized strings for `uploadedImagePaths` and `logoPath` without validating format (`^(materials|logos)/[a-zA-Z0-9._-]+$`) or preventing path traversal in local fallback (`path.join(PRIMARY_DATA_DIR, 'uploads', storagePath)` at `src/lib/storage.ts:278`).
   - **Fix:** Validate paths strictly with an allowlist regex, reject `..` / absolute paths, and verify object existence in Supabase Storage before linking.

8. **H-5 — RLS `UPDATE`/`INSERT` and Admin Auth hardening gaps**
   - **Verified in `supabase/migrations/001_initial_schema.sql`:**
     - Good: RLS is enabled on all 4 tables; `admin_users` uses `auth.uid() = user_id`; `products` public `SELECT` is scoped to `is_active = TRUE`; no public `SELECT` on `customization_requests` or `decor_enquiries`; `customer-uploads` bucket is `public = FALSE`.
     - Gap: No `DELETE` policy or explicit `updated_at` trigger exists; `supabase/migrations/001_initial_schema.sql` has no `storage.objects` `INSERT` policy (intentional since uploads go via `service_role` on the server, which should be documented explicitly).

### MEDIUM

9. **M-1 — Silent error swallowing hinders production debugging**
   - **Verified:** All API routes (`uploads`, `requests`, `decor-enquiries`, `products`) use bare `catch {}` blocks with zero structured logging.
   - **Fix:** Log sanitized error messages + request context on the server (`console.error` with error code/name, never secrets or PII).

10. **M-2 — `git config user.email` contains a literal newline**
    - **Verified:** Raw byte inspection of `/Users/sahaj/.gitconfig` shows `sahajchoukhani977@gm\nail.com`.
    - **Impact:** Future commits may not be attributed properly to your GitHub account.
    - **Fix:** Update `user.email` to `sahajchoukhani977@gmail.com` (requires your confirmation).

11. **M-3 — GitHub `main` branch protection is not enabled**
    - **Verified:** `gh api repos/sahajchoukhani/wasteworth/branches/main/protection` returned `HTTP 404` (Branch not protected).
    - **Impact:** Direct pushes and force-pushes to `main` are not blocked at the GitHub level.
    - **Fix:** Enable branch protection / ruleset on `main` (require PRs, disallow force pushes).

12. **M-4 — CLI Account Mismatches Detected**
    - **Verified:**
      - `gh auth status` active account is `saksham9897-ai` (while `sahajchoukhani` is also authenticated in keyring with `active: false`).
      - Local `npx vercel whoami` is logged in as `neev3584-7785` (not `sahajchoukhani977-8870`).
      - The `vercel-plugin` MCP connection returned `Unauthorized` during this audit, so **Vercel project env vars and live runtime logs could not be inspected directly**.

13. **M-5 — Missing `DELETE` / edit product UI & request numeric validation**
    - **Verified:** `src/app/api/requests/[id]/route.ts:39–52` converts `estimatedPrice` / `finalQuotedPrice` with `Number(...)` without rejecting `NaN` or negative values.
    - **Verified:** `src/app/admin/page.tsx` lets admins add/publish/unpublish products, but lacks product editing and delete/archive UI.

### LOW

14. **L-1 — `next.config.ts` disables image optimization & lacks security headers**
    - `images: { unoptimized: true }` bypasses Next.js responsive WebP/AVIF resizing.
    - No `headers()` config for `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, or CSP.

15. **L-2 — Unused legacy components and SVG assets**
    - `src/components/HeroSection.tsx`, `KineticMarquee.tsx`, `MagneticButton.tsx`, `ScrollProgressBar.tsx`, and `public/images/product-*.svg` are no longer imported on the main page.

16. **L-3 — TypeScript passes; minor ESLint warnings remain**
    - `npx tsc --noEmit` passed with 0 errors.
    - Previous `npm run lint` noted 4 warnings (`<img>` tags for base64/blob previews and one unused setter in `WasteWorthFormSection.tsx`).

---

## 6. Verified Facts vs. Assumptions / Unverified Items

| Item | Status |
|---|---|
| Production `backendMode` is `"tmp-ephemeral"` | **Verified** via `GET /api/products` |
| Production `POST /api/uploads` returns `500 {"error":"Failed to store uploaded image."}` | **Verified** via `curl` repro |
| `uploadPrivateFile()` writes to `process.cwd()/data/uploads/` instead of `/tmp` or Supabase | **Verified** in `src/lib/storage.ts:258–262` |
| Exact Vercel env var names/values currently set in dashboard | **Unverified** (`vercel-plugin` MCP returned `Unauthorized`, local CLI is logged into a different account) |
| Live Vercel runtime exception string (expected `EROFS` / `ENOENT` / `EACCES`) | **Unverified** (same MCP auth limitation — check Vercel → Deployments → Logs) |
| Whether a Supabase project already exists for WasteWorth | **Unverified** (no `.env.local` or Supabase CLI config present locally) |
| GitHub `main` branch protection missing | **Verified** via `gh api` (`404`) |
| `user.email` has embedded `\n` in `~/.gitconfig` | **Verified** via `git config --show-origin user.email \| od -c` |

---

## 7. Prioritized Implementation Roadmap

All fixes should be implemented on a dedicated branch (e.g. `fix/production-storage-and-auth`), tested on a Vercel Preview deployment with a **dev** Supabase project, and merged to `main` only after explicit approval via PR.

### Phase 1 — Unblock Production Uploads & Persistence (P0)
1. Provision **two** Supabase projects (or branches): **Staging/Dev** and **Production**.
2. Run `supabase/migrations/001_initial_schema.sql` on both.
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and a strong `ADMIN_PASSCODE` in Vercel (separate values for Preview vs. Production).
4. Add structured server error logging (`console.error`) in all API routes, and **fail closed** (return explicit `503`) instead of silently falling back to `/tmp` when `NODE_ENV === 'production'`.
5. Add `/api/health` (returning `{ ok, backendMode }` without leaking secrets) for post-deploy checks.

### Phase 2 — Security Hardening (P1)
1. Replace hardcoded passcode / base64 cookie with **Supabase Auth email/password login** in `/admin` backed by `public.admin_users`.
2. Add `secure: true` on cookies, remove the `Default: WASTEWORTH2026` hint from `src/app/admin/page.tsx`, and rate-limit `/api/admin/auth`.
3. Add magic-byte image validation in `POST /api/uploads`.
4. Add strict path validation regex on `uploadedImagePaths` and `logoPath` (and reject `..` / path traversal in `createSignedAdminUrl`).
5. Validate `estimatedPrice` / `finalQuotedPrice` are finite non-negative numbers.
6. Replace in-memory `Map` rate limiting with a durable store (Upstash Redis or Postgres-backed limiter).

### Phase 3 — Operational Polish & Hygiene (P2)
1. Add product edit UI in `/admin` and optional dedicated `/admin/requests/[id]` detail page.
2. Add security headers in `next.config.ts` and remove unused legacy components/SVGs.
3. Fix `~/.gitconfig` `user.email` newline and enable GitHub `main` branch protection.
4. Set active `gh` account to `sahajchoukhani` when working on this repo, and link/auth Vercel CLI to `sahajchoukhani977-8870` if CLI access is desired.
5. Add automated tests (unit tests for validation/rate-limit/storage-path guards + Playwright E2E for wizard upload, submission, and admin review).

---

## 8. Rollback Plan Template (For Future Releases)

- Because database changes in Phase 1 are additive (`001_initial_schema.sql`), rolling back the app code requires only **promoting the previous `READY` Vercel deployment** in Vercel → Deployments.
- Keep `data/` exports and Supabase automatic daily backups enabled before running any future schema migrations.

---

## 9. Manual Actions Required From You

**Never paste service-role keys, passwords, or tokens into this chat.** Please complete these steps directly in your browser/dashboards:

1. **Reconnect Vercel Plugin (optional, for automated log/env inspection):** Sign in using the Vercel plugin card shown in chat so I can verify env var *presence* and inspect the exact `/api/uploads` runtime log.
2. **Create Supabase Dev & Prod Projects:**
   - Go to https://supabase.com/dashboard → create `wasteworth-dev` and `wasteworth-prod`.
   - In each project, open **SQL Editor** → paste and run `supabase/migrations/001_initial_schema.sql`.
   - In **Storage**, confirm the private bucket `customer-uploads` exists (`Public: OFF`, max file size `4 MB`).
   - In **Authentication → Users**, create your admin user, copy the UUID, and run:
     ```sql
     INSERT INTO public.admin_users (user_id, email, role)
     VALUES ('<USER_UUID>', '<YOUR_ADMIN_EMAIL>', 'admin');
     ```
3. **Add Environment Variables in Vercel:**
   - Vercel Dashboard → `wasteworth` project → **Settings → Environment Variables**.
   - Add for **Production** (using `wasteworth-prod` keys) and **Preview / Development** (using `wasteworth-dev` keys):
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY` *(Mark as Sensitive / Server-only)*
     - `ADMIN_PASSCODE` *(strong random value, temporary until Supabase Auth login UI is merged)*
4. **Enable GitHub Branch Protection:**
   - GitHub → `sahajchoukhani/wasteworth` → **Settings → Branches / Rulesets** → protect `main` (require pull requests, block force pushes).
5. **Confirm Local Git Identity Fix:**
   - Reply whether I should fix `~/.gitconfig` `user.email` to `sahajchoukhani977@gmail.com` and switch the active `gh` account to `sahajchoukhani`.
