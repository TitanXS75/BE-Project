-- ============================================================================
-- 001: Extensions, User Profiles, Auth Sync Trigger & Role Helper
-- Topic: Authentication & Identity
-- Run order: 1 of 7
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- User profiles linked 1:1 with Supabase auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'admin')),
    id_number TEXT,
    department TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically create/update profile when a user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role, id_number, department)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
        CASE
            WHEN NEW.raw_user_meta_data ->> 'role' IN ('student', 'teacher', 'admin')
                THEN NEW.raw_user_meta_data ->> 'role'
            ELSE 'student'
        END,
        NEW.raw_user_meta_data ->> 'id_number',
        NEW.raw_user_meta_data ->> 'department'
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        id_number = COALESCE(EXCLUDED.id_number, public.profiles.id_number),
        department = COALESCE(EXCLUDED.department, public.profiles.department),
        updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Non-recursive role lookup helper used by RLS policies
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;
