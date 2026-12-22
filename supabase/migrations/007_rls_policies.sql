-- ============================================================================
-- 007: Row Level Security (RLS) Policies
-- Topic: Role-Based Access Control (student / teacher / admin)
-- Run order: 7 of 7 (requires 001 through 005)
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_academic_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update own profile (role locked); admins manage all
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles
    FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid() AND role = public.current_user_role());

DROP POLICY IF EXISTS profiles_admin_all ON public.profiles;
CREATE POLICY profiles_admin_all ON public.profiles
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'admin')
    WITH CHECK (public.current_user_role() = 'admin');

-- Shared read / admin-write catalog tables
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'academic_sessions',
        'semesters',
        'school_classes',
        'sections',
        'courses',
        'grading_rules',
        'routines',
        'exams',
        'notices',
        'events',
        'course_teacher_assignments'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I_read_authenticated ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY %I_read_authenticated ON public.%I FOR SELECT TO authenticated USING (true)',
            tbl, tbl
        );
        EXECUTE format('DROP POLICY IF EXISTS %I_admin_write ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY %I_admin_write ON public.%I FOR ALL TO authenticated USING (public.current_user_role() = ''admin'') WITH CHECK (public.current_user_role() = ''admin'')',
            tbl, tbl
        );
    END LOOP;
END $$;

-- Teachers can publish notices and manage exams
DROP POLICY IF EXISTS notices_teacher_insert ON public.notices;
CREATE POLICY notices_teacher_insert ON public.notices
    FOR INSERT TO authenticated
    WITH CHECK (public.current_user_role() IN ('teacher', 'admin'));

DROP POLICY IF EXISTS exams_teacher_manage ON public.exams;
CREATE POLICY exams_teacher_manage ON public.exams
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('teacher', 'admin'))
    WITH CHECK (public.current_user_role() IN ('teacher', 'admin'));

-- Teachers directory: authenticated users read; admins write
DROP POLICY IF EXISTS teachers_read_authenticated ON public.teachers;
CREATE POLICY teachers_read_authenticated ON public.teachers
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS teachers_admin_write ON public.teachers;
CREATE POLICY teachers_admin_write ON public.teachers
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'admin')
    WITH CHECK (public.current_user_role() = 'admin');

-- Students & enrollments: staff see all; students see their own record; admins write
DROP POLICY IF EXISTS students_select_policy ON public.students;
CREATE POLICY students_select_policy ON public.students
    FOR SELECT TO authenticated
    USING (public.current_user_role() IN ('admin', 'teacher') OR user_id = auth.uid());

DROP POLICY IF EXISTS students_admin_write ON public.students;
CREATE POLICY students_admin_write ON public.students
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'admin')
    WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS sar_select_policy ON public.student_academic_records;
CREATE POLICY sar_select_policy ON public.student_academic_records
    FOR SELECT TO authenticated
    USING (
        public.current_user_role() IN ('admin', 'teacher')
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = student_academic_records.student_id AND s.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS sar_admin_write ON public.student_academic_records;
CREATE POLICY sar_admin_write ON public.student_academic_records
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'admin')
    WITH CHECK (public.current_user_role() = 'admin');

-- Attendance: staff read & write; students read their own
DROP POLICY IF EXISTS attendances_select_policy ON public.attendances;
CREATE POLICY attendances_select_policy ON public.attendances
    FOR SELECT TO authenticated
    USING (
        public.current_user_role() IN ('admin', 'teacher')
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = attendances.student_id AND s.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS attendances_staff_write ON public.attendances;
CREATE POLICY attendances_staff_write ON public.attendances
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('admin', 'teacher'))
    WITH CHECK (public.current_user_role() IN ('admin', 'teacher'));

-- Exam marks: staff read & write; students read their own marks
DROP POLICY IF EXISTS exam_marks_select_policy ON public.exam_marks;
CREATE POLICY exam_marks_select_policy ON public.exam_marks
    FOR SELECT TO authenticated
    USING (
        public.current_user_role() IN ('admin', 'teacher')
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = exam_marks.student_id AND s.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS exam_marks_staff_write ON public.exam_marks;
CREATE POLICY exam_marks_staff_write ON public.exam_marks
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('admin', 'teacher'))
    WITH CHECK (public.current_user_role() IN ('admin', 'teacher'));
