-- ============================================================================
-- 002: Academic Structure
-- Topic: Sessions, Semesters, Classes, Sections & Courses
-- Run order: 2 of 7
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.academic_sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_current BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.semesters (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    start_date DATE,
    end_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.school_classes (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    numeric_name INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sections (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    room_number TEXT,
    capacity INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.courses (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    credit_hours NUMERIC(4, 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
