-- ============================================================================
-- 001: Extensions, Private Helpers, Institutions, Profiles & Auth Trigger
-- Topic: Multi-Tenant Authentication & Platform Identity
-- Run order: 1 of 7
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Non-exposed schema for SECURITY DEFINER helpers (never exposed by Data API)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Registered institutions managed by Axiom super_admin (/meadmin)
CREATE TABLE IF NOT EXISTS public.institutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    location TEXT,
    contact_email TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT institutions_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT institutions_code_not_blank CHECK (btrim(code) <> '')
);

DROP TRIGGER IF EXISTS trg_institutions_updated_at ON public.institutions;
CREATE TRIGGER trg_institutions_updated_at
    BEFORE UPDATE ON public.institutions
    FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- User profiles linked 1:1 with Supabase auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'admin', 'super_admin')),
    id_number TEXT,
    department TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Automatically create profile on Supabase Auth signup.
-- SECURITY: Never trust raw_user_meta_data for privileged roles ('admin' or 'super_admin').
-- Self-signup may only assign 'student' or 'teacher'; elevated roles must be granted
-- server-side via SQL Editor, service/secret key, or an existing super_admin.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    requested_role TEXT;
    safe_role TEXT;
    raw_inst_id TEXT;
    valid_inst_id UUID;
BEGIN
    requested_role := lower(btrim(COALESCE(NEW.raw_user_meta_data ->> 'role', 'student')));
    safe_role := CASE
        WHEN requested_role IN ('student', 'teacher') THEN requested_role
        ELSE 'student'
    END;

    raw_inst_id := btrim(COALESCE(NEW.raw_user_meta_data ->> 'institution_id', ''));
    valid_inst_id := NULL;
    IF raw_inst_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT i.id INTO valid_inst_id
        FROM public.institutions i
        WHERE i.id = raw_inst_id::uuid AND i.is_active = TRUE
        LIMIT 1;
    END IF;

    INSERT INTO public.profiles (id, institution_id, email, full_name, role, id_number, department)
    VALUES (
        NEW.id,
        valid_inst_id,
        COALESCE(NEW.email, ''),
        COALESCE(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
        safe_role,
        NULLIF(btrim(NEW.raw_user_meta_data ->> 'id_number'), ''),
        NULLIF(btrim(NEW.raw_user_meta_data ->> 'department'), '')
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        id_number = COALESCE(EXCLUDED.id_number, public.profiles.id_number),
        department = COALESCE(EXCLUDED.department, public.profiles.department),
        institution_id = COALESCE(public.profiles.institution_id, EXCLUDED.institution_id),
        updated_at = NOW();

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Non-recursive RLS helper functions (in private schema, empty search_path, initPlan-friendly)
CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.role
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_user_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.institution_id
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        (SELECT p.role = 'super_admin'
         FROM public.profiles p
         WHERE p.id = (SELECT auth.uid())
         LIMIT 1),
        FALSE
    );
$$;

REVOKE EXECUTE ON FUNCTION private.current_user_role() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.current_user_institution_id() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_institution_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_super_admin() TO authenticated;

-- Public-safe RPC for Sign Up institution picker (never exposes contact_email to anon)
CREATE OR REPLACE FUNCTION public.list_signup_institutions()
RETURNS TABLE (
    id UUID,
    name TEXT,
    code TEXT,
    location TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT i.id, i.name, i.code, i.location
    FROM public.institutions i
    WHERE i.is_active = TRUE
    ORDER BY i.name ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.list_signup_institutions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_signup_institutions() TO anon, authenticated;

-- Institution administrator email invitations (raw token is NEVER stored; only SHA-256 hash)
CREATE TABLE IF NOT EXISTS public.institution_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
    invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT institution_invites_email_not_blank CHECK (btrim(email) <> '')
);

-- Public-safe RPC to preview an invitation from its email link token
CREATE OR REPLACE FUNCTION public.get_institution_invite(p_token TEXT)
RETURNS TABLE (
    institution_id UUID,
    institution_name TEXT,
    institution_code TEXT,
    institution_location TEXT,
    email TEXT,
    status TEXT,
    expires_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
    SELECT
        i.id AS institution_id,
        i.name AS institution_name,
        i.code AS institution_code,
        i.location AS institution_location,
        inv.email,
        CASE
            WHEN inv.status = 'pending' AND inv.expires_at < NOW() THEN 'expired'
            ELSE inv.status
        END AS status,
        inv.expires_at
    FROM public.institution_invites inv
    JOIN public.institutions i ON i.id = inv.institution_id
    WHERE inv.token_hash = encode(digest(convert_to(COALESCE(btrim(p_token), ''), 'UTF8'), 'sha256'), 'hex')
    LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_institution_invite(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_institution_invite(TEXT) TO anon, authenticated;

-- After creating your owner account in Supabase Auth, promote it manually:
-- UPDATE public.profiles SET role = 'super_admin' WHERE email = 'owner@your-domain.edu';
