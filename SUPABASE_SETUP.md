# WasteWorth — Production-Ready Supabase Setup Guide

WasteWorth uses **Supabase PostgreSQL**, **Supabase Auth**, and **two isolated Supabase Storage buckets**:
- `customer-uploads` (**Private**) — customer material photos & institutional logos (5-minute signed URLs generated only for authenticated admins).
- `product-images` (**Public**) — published product photography.

Silent local filesystem / `/tmp` fallbacks are **disabled in Preview and Production**. If Supabase credentials are missing or misconfigured, API routes fail closed with HTTP `503` and log the reason server-side.

---

## 1. Create Isolated Dev & Production Projects

Create **two separate projects** at [supabase.com/dashboard](https://supabase.com/dashboard):

1. **`wasteworth-dev`** — used for local development (`.env.local`) and **Vercel Preview** deployments.
2. **`wasteworth-prod`** — used exclusively for **Vercel Production** (`main`).

Never point Vercel Preview deployments at `wasteworth-prod`.

---

## 2. Run Database Migrations (In Order)

In **each** project (`wasteworth-dev` first, then `wasteworth-prod`), open **SQL Editor** and run:

1. `supabase/migrations/001_initial_schema.sql`
   - Creates `admin_users`, `is_admin()`, `products` (seeded with the 5 launch products: Keychains, Earrings, Rings, Bangles, Vases), `customization_requests`, `decor_enquiries`, RLS policies, and the private `customer-uploads` bucket.
2. `supabase/migrations/002_production_hardening.sql` *(additive & idempotent)*
   - Adds automatic `updated_at` triggers.
   - Adds normalized `public.customers` table with unique case-insensitive email index and links `customization_requests.customer_id` and `decor_enquiries.customer_id`.
   - Adds `public.uploaded_assets` table tracking every object in `customer-uploads` and `product-images`.
   - Adds non-negative pricing constraints (`estimated_price`, `final_quoted_price`).
   - Adds public `product-images` bucket (`5 MB` max, JPEG/PNG/WEBP) with public read and admin-only write/delete policies.
   - Adds strict admin-only RLS policies on `customers`, `uploaded_assets`, and `storage.objects`.

---

## 3. Create Administrator Accounts

In **each** Supabase project:

1. Go to **Authentication → Users → Add User**.
2. Create your admin user with email and a strong password.
3. Copy the created user's **UUID** and run in **SQL Editor**:
   ```sql
   INSERT INTO public.admin_users (user_id, email, role)
   VALUES ('<PASTE_AUTH_USER_UUID>', '<ADMIN_EMAIL>', 'admin')
   ON CONFLICT (user_id) DO UPDATE SET role = 'admin';
   ```

---

## 4. Configure Environment Variables

### Local Development (`.env.local`)
Copy `.env.example` to `.env.local` and fill in your **`wasteworth-dev`** values:
```bash
cp .env.example .env.local
```

### Vercel Deployment (Separate Scopes!)
Go to **Vercel Dashboard → `wasteworth` → Settings → Environment Variables**:

| Variable | Preview / Development Scope | Production Scope |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `wasteworth-dev` Project URL | `wasteworth-prod` Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `wasteworth-dev` Anon Key | `wasteworth-prod` Anon Key |
| `SUPABASE_SERVICE_ROLE_KEY` | `wasteworth-dev` Service Role Key *(Sensitive)* | `wasteworth-prod` Service Role Key *(Sensitive)* |
| `SUPABASE_PRODUCTION_PROJECT_REF` | `<wasteworth-prod ref>` *(blocks accidental prod access)* | `<wasteworth-prod ref>` |

> **Security:** Never expose `SUPABASE_SERVICE_ROLE_KEY` with a `NEXT_PUBLIC_` prefix. It is only imported inside server-side modules (`src/lib/supabase/server.ts`).

---

## 5. Security Architecture Summary

- **Row Level Security (RLS):** Enabled on `admin_users`, `products`, `customers`, `uploaded_assets`, `customization_requests`, and `decor_enquiries`.
- **Public access:** Only active rows in `public.products` and files in the `product-images` bucket.
- **Private uploads:** Validated server-side by **magic bytes** (JPEG, PNG, WEBP — not client `Content-Type`), size limit (`4 MB` customer / `5 MB` product), and path regex (`^(materials|logos|products)/[a-zA-Z0-9._-]+$`).
- **Admin authentication:** Supabase Auth session verified server-side against `public.admin_users`. Cookies are `httpOnly`, `sameSite: 'lax'`, and `secure: true` in production.

---

## 6. Verification Checklist

After setting env vars, verify:

1. `GET /api/health` returns `200` with `{ "ok": true, "backendMode": "supabase" }`.
2. `GET /api/products` returns `{ "products": [...5 items...], "backendMode": "supabase" }`.
3. Uploading a logo or material photo via `/#create` returns `201` with `bucket: "customer-uploads"` and a private `storagePath`.
4. Submitting a customization request creates rows in `customers`, `customization_requests`, and links `uploaded_assets`.
5. Signing in at `/admin` with your Supabase Auth email + password displays the submission and generates temporary signed URLs for private photos.
6. Confirm an unauthenticated `GET /api/requests` returns `401`.

---

## 7. Rollback Plan

Migrations `001` and `002` are additive and non-destructive. If a release causes issues, promote the previous `READY` deployment in **Vercel → Deployments**.
