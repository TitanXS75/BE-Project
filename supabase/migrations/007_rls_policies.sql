-- ============================================================================
-- 007: Row Level Security (RLS) Policies & Invoker Summary View
-- Topic: Multi-Tenant RBAC (student / teacher / admin / super_admin)
-- Run order: 7 of 7 (requires 001 through 006)
-- Performance: Uses (SELECT auth.uid()) and (SELECT private.*) for initPlan caching.
-- Security: Explicit TO authenticated, USING + WITH CHECK on all UPDATE/ALL policies.
-- ============================================================================

ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_invites ENABLE ROW LEVEL SECURITY;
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

-- Explicit Data API grants (RLS still enforces row-level access)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.institutions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.institution_invites TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.semesters TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_classes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sections TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.courses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teachers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_academic_records TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_teacher_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exams TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_marks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.grading_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.routines TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;

-- ----------------------------------------------------------------------------
-- INSTITUTIONS:
--   - Anonymous / public signup reads ONLY via public.list_signup_institutions()
--   - Authenticated users read active institutions (or their own)
--   - super_admin (/meadmin) manages all institutions (CRUD)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS institutions_select_authenticated ON public.institutions;
CREATE POLICY institutions_select_authenticated ON public.institutions
    FOR SELECT TO authenticated
    USING (
        is_active = TRUE
        OR id = (SELECT private.current_user_institution_id())
        OR (SELECT private.is_super_admin())
    );

DROP POLICY IF EXISTS institutions_super_admin_insert ON public.institutions;
CREATE POLICY institutions_super_admin_insert ON public.institutions
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT private.is_super_admin()));

DROP POLICY IF EXISTS institutions_super_admin_update ON public.institutions;
CREATE POLICY institutions_super_admin_update ON public.institutions
    FOR UPDATE TO authenticated
    USING ((SELECT private.is_super_admin()))
    WITH CHECK ((SELECT private.is_super_admin()));

DROP POLICY IF EXISTS institutions_super_admin_delete ON public.institutions;
CREATE POLICY institutions_super_admin_delete ON public.institutions
    FOR DELETE TO authenticated
    USING ((SELECT private.is_super_admin()));

-- ----------------------------------------------------------------------------
-- INSTITUTION INVITES:
--   - Only super_admin (/meadmin) can create, view, update, or delete invites.
--   - Invited recipients read preview data ONLY via public.get_institution_invite(token).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS institution_invites_super_admin_all ON public.institution_invites;
CREATE POLICY institution_invites_super_admin_all ON public.institution_invites
    FOR ALL TO authenticated
    USING ((SELECT private.is_super_admin()))
    WITH CHECK ((SELECT private.is_super_admin()));

-- ----------------------------------------------------------------------------
-- PROFILES:
--   - Users read & update their own profile (role & institution_id locked!)
--   - Institution admin reads/manages profiles inside their own institution
--   - super_admin (/meadmin) reads/manages all profiles across institutions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
DROP POLICY IF EXISTS profiles_select_scoped ON public.profiles;
CREATE POLICY profiles_select_scoped ON public.profiles
    FOR SELECT TO authenticated
    USING (
        id = (SELECT auth.uid())
        OR (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id IS NOT NULL
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()))
    WITH CHECK (
        id = (SELECT auth.uid())
        AND role = (SELECT private.current_user_role())
        AND institution_id IS NOT DISTINCT FROM (SELECT private.current_user_institution_id())
    );

DROP POLICY IF EXISTS profiles_admin_all ON public.profiles;
CREATE POLICY profiles_admin_all ON public.profiles
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id IS NOT NULL
            AND institution_id = (SELECT private.current_user_institution_id())
            AND role IN ('student', 'teacher', 'admin')
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id IS NOT NULL
            AND institution_id = (SELECT private.current_user_institution_id())
            AND role IN ('student', 'teacher')
        )
    );

-- ----------------------------------------------------------------------------
-- TENANT-SCOPED CATALOG TABLES
--   - Read: members of the same institution (or super_admin)
--   - Write: institution admin (same institution) or super_admin
-- ----------------------------------------------------------------------------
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
        EXECUTE format('DROP POLICY IF EXISTS %I_select_tenant ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY %I_select_tenant ON public.%I FOR SELECT TO authenticated '
            'USING ((SELECT private.is_super_admin()) OR (institution_id IS NOT NULL AND institution_id = (SELECT private.current_user_institution_id())))',
            tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS %I_admin_write ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I_admin_manage_tenant ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY %I_admin_manage_tenant ON public.%I FOR ALL TO authenticated '
            'USING ((SELECT private.is_super_admin()) OR ((SELECT private.current_user_role()) = ''admin'' AND institution_id = (SELECT private.current_user_institution_id()))) '
            'WITH CHECK ((SELECT private.is_super_admin()) OR ((SELECT private.current_user_role()) = ''admin'' AND institution_id = (SELECT private.current_user_institution_id())))',
            tbl, tbl
        );
    END LOOP;
END $$;

-- Teachers can publish notices and manage exams within their own institution
DROP POLICY IF EXISTS notices_teacher_insert ON public.notices;
CREATE POLICY notices_teacher_insert ON public.notices
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('teacher', 'admin')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

DROP POLICY IF EXISTS exams_teacher_manage ON public.exams;
CREATE POLICY exams_teacher_manage ON public.exams
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('teacher', 'admin')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('teacher', 'admin')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

-- ----------------------------------------------------------------------------
-- TEACHERS DIRECTORY (tenant-scoped)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS teachers_read_authenticated ON public.teachers;
DROP POLICY IF EXISTS teachers_select_tenant ON public.teachers;
CREATE POLICY teachers_select_tenant ON public.teachers
    FOR SELECT TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            institution_id IS NOT NULL
            AND institution_id = (SELECT private.current_user_institution_id())
        )
        OR user_id = (SELECT auth.uid())
    );

DROP POLICY IF EXISTS teachers_admin_write ON public.teachers;
CREATE POLICY teachers_admin_write ON public.teachers
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

-- ----------------------------------------------------------------------------
-- STUDENTS & ACADEMIC RECORDS (tenant-scoped; students read only their own)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS students_select_policy ON public.students;
CREATE POLICY students_select_policy ON public.students
    FOR SELECT TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR user_id = (SELECT auth.uid())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

DROP POLICY IF EXISTS students_admin_write ON public.students;
CREATE POLICY students_admin_write ON public.students
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

DROP POLICY IF EXISTS sar_select_policy ON public.student_academic_records;
CREATE POLICY sar_select_policy ON public.student_academic_records
    FOR SELECT TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = student_academic_records.student_id
              AND s.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS sar_admin_write ON public.student_academic_records;
CREATE POLICY sar_admin_write ON public.student_academic_records
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) = 'admin'
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

-- ----------------------------------------------------------------------------
-- ATTENDANCE (tenant-scoped; staff write, students read own)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS attendances_select_policy ON public.attendances;
CREATE POLICY attendances_select_policy ON public.attendances
    FOR SELECT TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = attendances.student_id
              AND s.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS attendances_staff_write ON public.attendances;
CREATE POLICY attendances_staff_write ON public.attendances
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

-- ----------------------------------------------------------------------------
-- EXAM MARKS (tenant-scoped; staff write, students read own)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS exam_marks_select_policy ON public.exam_marks;
CREATE POLICY exam_marks_select_policy ON public.exam_marks
    FOR SELECT TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = exam_marks.student_id
              AND s.user_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS exam_marks_staff_write ON public.exam_marks;
CREATE POLICY exam_marks_staff_write ON public.exam_marks
    FOR ALL TO authenticated
    USING (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    )
    WITH CHECK (
        (SELECT private.is_super_admin())
        OR (
            (SELECT private.current_user_role()) IN ('admin', 'teacher')
            AND institution_id = (SELECT private.current_user_institution_id())
        )
    );

-- ----------------------------------------------------------------------------
-- INSTITUTION MEMBER SUMMARY VIEW (security_invoker preserves caller RLS!)
-- Useful for /meadmin institution blocks without bypassing RLS.
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.institution_member_summary;
CREATE VIEW public.institution_member_summary
WITH (security_invoker = true)
AS
SELECT
    i.id,
    i.name,
    i.code,
    i.location,
    i.contact_email,
    i.is_active,
    i.created_at,
    COUNT(p.id) FILTER (WHERE p.role = 'teacher')::BIGINT AS teachers_count,
    COUNT(p.id) FILTER (WHERE p.role = 'student')::BIGINT AS students_count,
    COUNT(p.id) FILTER (WHERE p.role IN ('teacher', 'student'))::BIGINT AS total_members_count
FROM public.institutions i
LEFT JOIN public.profiles p ON p.institution_id = i.id
GROUP BY i.id;

GRANT SELECT ON public.institution_member_summary TO authenticated;
