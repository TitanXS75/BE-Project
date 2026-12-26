---
name: supabase-multi-tenant-sql
description: Supabase multi-tenant PostgreSQL schema, RLS performance (initPlan), private SECURITY DEFINER helpers, institution scoping, and sb_publishable/sb_secret API key standards for Axiom.
---

# Supabase Multi-Tenant SQL & Security Standards (Axiom)

Verified against official Supabase documentation, `supabase` and `supabase-postgres-best-practices` skills, and current PostgreSQL RLS recommendations.

---

## 1. API Key Standards (`sb_publishable_` / `sb_secret_`)
- Use **publishable keys** (`sb_publishable_...`) in browser clients (`apps/web/.env` via `VITE_SUPABASE_ANON_KEY`). They are safe for frontend code and strictly constrained by RLS.
- Use **secret keys** (`sb_secret_...`) strictly in server-side environments (root `.env` via `SUPABASE_SERVICE_ROLE_KEY`). Never prefix secret keys with `VITE_`. Supabase blocks browser usage of secret keys with HTTP `401`.
- Prefer the official `@supabase/supabase-js` SDK over hand-rolled `fetch` calls because new `sb_publishable_` / `sb_secret_` keys are not legacy JWTs.

---

## 2. Multi-Tenant Role Hierarchy
- `super_admin`: Platform owner (Axiom creator, `/meadmin`). Creates/removes institutions and inspects enrolled teachers and students across all institutions.
- `admin`: Institution-level administrator. Manages records only within their own `institution_id`.
- `teacher`: Faculty member within one `institution_id`. Reads their institution's structure/students and manages notices, exams, attendance, and exam marks within their institution.
- `student`: Learner within one `institution_id`. Reads their institution's catalog and only their own profile, student record, academic records, attendance, and exam marks.

---

## 3. Auth & Privilege-Escalation Prevention
- **Never trust `raw_user_meta_data` for privileged roles.** In `handle_new_auth_user()`, only allow self-assignment of `'student'` or `'teacher'` (default `'student'`). Assign `'admin'` and `'super_admin'` strictly via SQL Editor, server-side secret key, or an existing `super_admin`.
- **Lock `role` and `institution_id` on self-updates.** Every `UPDATE` policy on `public.profiles` for regular users must include both `USING` and `WITH CHECK` verifying `role` and `institution_id` match their current values.
- **Avoid exposing `contact_email` to `anon`.** Expose the signup institution picker via a restricted `SECURITY DEFINER` RPC (`public.list_signup_institutions()`) returning only `(id, name, code, location)` where `is_active = TRUE`.

---

## 4. High-Performance RLS Rules (`initPlan` + Private Helpers)
- Always wrap `auth.uid()` and helper calls inside a scalar subquery: `(SELECT auth.uid())`, `(SELECT private.is_super_admin())`, `(SELECT private.current_user_institution_id())`. This lets Postgres cache the result once per query as an `initPlan` instead of re-evaluating per row.
- Never use deprecated `auth.role()`. Always target roles explicitly with `TO authenticated` or `TO anon`.
- Always enable RLS on every table in `public` and set `WITH (security_invoker = true)` on views (PostgreSQL 15+).
- Place `SECURITY DEFINER` helper functions in a **non-exposed `private` schema** with:
  - `LANGUAGE sql`
  - `STABLE`
  - `SECURITY DEFINER`
  - `SET search_path = ''` (fully schema-qualify every table reference, e.g. `public.profiles`)
  - `REVOKE EXECUTE ... FROM PUBLIC;` and explicit `GRANT EXECUTE ... TO authenticated;`

---

## 5. Indexing Rules for Multi-Tenant Queries
- Index **every** foreign key and every column referenced inside an RLS predicate (`institution_id`, `user_id`, `student_id`, `class_id`, `section_id`, `exam_id`).
- Add composite indexes for hot RLS and roster queries, such as `profiles (institution_id, role)`, `teachers (institution_id, user_id)`, and `students (institution_id, user_id)`.
- Use partial indexes for boolean active filters, such as `institutions (name) WHERE is_active = TRUE`.

---

## 6. Verification Checklist Before Production
1. Run migrations `001` through `007` in order in the Supabase SQL Editor (or `supabase db push`).
2. Promote your creator account to `super_admin`:
   ```sql
   UPDATE public.profiles SET role = 'super_admin' WHERE email = 'your-owner-email@domain.com';
   ```
3. Run `EXPLAIN ANALYZE` under `SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '{"sub":"<uuid>"}';` to confirm index usage and no unexpected `Seq Scan` on large tables.
4. Run Supabase Security & Performance Advisors (`supabase db advisors` or Dashboard Advisors) and resolve warnings.
