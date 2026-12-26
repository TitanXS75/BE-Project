-- ============================================================================
-- 004: Attendance, Exams, Grading & Timetable (Multi-Tenant)
-- Topic: Daily Operations & Assessments
-- Run order: 4 of 7 (requires 001, 002, 003)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.attendances (
    id TEXT PRIMARY KEY DEFAULT ('att-' || encode(gen_random_bytes(8), 'hex')),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
    course_id TEXT REFERENCES public.courses(id) ON DELETE SET NULL,
    date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, section_id, date)
);

CREATE TABLE IF NOT EXISTS public.exams (
    id TEXT PRIMARY KEY,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    semester_id TEXT REFERENCES public.semesters(id) ON DELETE SET NULL,
    class_id TEXT NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
    course_id TEXT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    exam_date DATE,
    total_marks NUMERIC(6, 2) NOT NULL DEFAULT 100 CHECK (total_marks > 0),
    pass_marks NUMERIC(6, 2) NOT NULL DEFAULT 40 CHECK (pass_marks >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT exams_pass_lte_total CHECK (pass_marks <= total_marks)
);

CREATE TABLE IF NOT EXISTS public.exam_marks (
    id TEXT PRIMARY KEY,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    marks_obtained NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (marks_obtained >= 0),
    is_absent BOOLEAN NOT NULL DEFAULT FALSE,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.grading_rules (
    id TEXT PRIMARY KEY,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    grading_system_id TEXT NOT NULL,
    grade_name TEXT NOT NULL,
    min_mark NUMERIC(6, 2) NOT NULL,
    max_mark NUMERIC(6, 2) NOT NULL,
    gpa_point NUMERIC(4, 2),
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT grading_rules_range_valid CHECK (max_mark >= min_mark)
);

CREATE TABLE IF NOT EXISTS public.routines (
    id TEXT PRIMARY KEY,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
    course_id TEXT NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    teacher_id TEXT REFERENCES public.teachers(id) ON DELETE SET NULL,
    day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    room_number TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
