-- ============================================================================
-- 003: People & Enrollments
-- Topic: Teachers, Students, Academic Records & Course-Teacher Assignments
-- Run order: 3 of 7 (requires 002_academic_structure.sql)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.teachers (
    id TEXT PRIMARY KEY,
    user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    designation TEXT,
    department TEXT,
    gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other')),
    join_date DATE,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.students (
    id TEXT PRIMARY KEY,
    user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT,
    gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other')),
    dob DATE,
    address TEXT,
    avatar_url TEXT,
    class_id TEXT REFERENCES public.school_classes(id) ON DELETE SET NULL,
    section_id TEXT REFERENCES public.sections(id) ON DELETE SET NULL,
    roll_number TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.student_academic_records (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
    roll_number TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'promoted', 'graduated', 'transferred')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, session_id)
);

CREATE TABLE IF NOT EXISTS public.course_teacher_assignments (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    course_id TEXT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (teacher_id, course_id, section_id)
);
