-- ============================================================================
-- 006: Performance & Multi-Tenant RLS Indexes
-- Topic: Query Optimization (covers all FKs and RLS predicate columns)
-- Run order: 6 of 7 (requires 001 through 005)
-- ============================================================================

-- Institutions (case-insensitive uniqueness + active lookup partial index)
CREATE UNIQUE INDEX IF NOT EXISTS idx_institutions_name_lower ON public.institutions (lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS idx_institutions_code_upper ON public.institutions (upper(code));
CREATE INDEX IF NOT EXISTS idx_institutions_active_name ON public.institutions (name) WHERE is_active = TRUE;

-- Institution invites lookup indexes
CREATE INDEX IF NOT EXISTS idx_institution_invites_institution_id ON public.institution_invites (institution_id);
CREATE INDEX IF NOT EXISTS idx_institution_invites_email_lower ON public.institution_invites (lower(email));
CREATE INDEX IF NOT EXISTS idx_institution_invites_pending_expires ON public.institution_invites (expires_at) WHERE status = 'pending';

-- Profiles (hot path for /meadmin institution roster & RLS lookups)
CREATE INDEX IF NOT EXISTS idx_profiles_institution_role ON public.profiles (institution_id, role);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (lower(email));

-- Academic structure FKs & tenant indexes
CREATE INDEX IF NOT EXISTS idx_sessions_institution_id ON public.academic_sessions (institution_id);
CREATE INDEX IF NOT EXISTS idx_semesters_institution_id ON public.semesters (institution_id);
CREATE INDEX IF NOT EXISTS idx_semesters_session_id ON public.semesters (session_id);
CREATE INDEX IF NOT EXISTS idx_classes_institution_id ON public.school_classes (institution_id);
CREATE INDEX IF NOT EXISTS idx_classes_session_id ON public.school_classes (session_id);
CREATE INDEX IF NOT EXISTS idx_sections_institution_id ON public.sections (institution_id);
CREATE INDEX IF NOT EXISTS idx_sections_class_id ON public.sections (class_id);
CREATE INDEX IF NOT EXISTS idx_courses_institution_id ON public.courses (institution_id);
CREATE INDEX IF NOT EXISTS idx_courses_class_id ON public.courses (class_id);
CREATE INDEX IF NOT EXISTS idx_courses_semester_id ON public.courses (semester_id);

-- People & enrollment FKs & tenant indexes
CREATE INDEX IF NOT EXISTS idx_teachers_institution_id ON public.teachers (institution_id);
CREATE INDEX IF NOT EXISTS idx_teachers_user_id ON public.teachers (user_id);
CREATE INDEX IF NOT EXISTS idx_students_institution_id ON public.students (institution_id);
CREATE INDEX IF NOT EXISTS idx_students_user_id ON public.students (user_id);
CREATE INDEX IF NOT EXISTS idx_students_class_section ON public.students (class_id, section_id);
CREATE INDEX IF NOT EXISTS idx_sar_institution_id ON public.student_academic_records (institution_id);
CREATE INDEX IF NOT EXISTS idx_sar_student_id ON public.student_academic_records (student_id);
CREATE INDEX IF NOT EXISTS idx_sar_session_id ON public.student_academic_records (session_id);
CREATE INDEX IF NOT EXISTS idx_sar_class_section ON public.student_academic_records (class_id, section_id);
CREATE INDEX IF NOT EXISTS idx_cta_institution_id ON public.course_teacher_assignments (institution_id);
CREATE INDEX IF NOT EXISTS idx_cta_teacher_id ON public.course_teacher_assignments (teacher_id);
CREATE INDEX IF NOT EXISTS idx_cta_course_section ON public.course_teacher_assignments (course_id, section_id);

-- Operations & assessments FKs & tenant indexes
CREATE INDEX IF NOT EXISTS idx_attendances_institution_date_section ON public.attendances (institution_id, date, section_id);
CREATE INDEX IF NOT EXISTS idx_attendances_student_id ON public.attendances (student_id);
CREATE INDEX IF NOT EXISTS idx_attendances_course_id ON public.attendances (course_id);
CREATE INDEX IF NOT EXISTS idx_exams_institution_class ON public.exams (institution_id, class_id);
CREATE INDEX IF NOT EXISTS idx_exams_course_id ON public.exams (course_id);
CREATE INDEX IF NOT EXISTS idx_exams_semester_id ON public.exams (semester_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_institution_exam ON public.exam_marks (institution_id, exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student_id ON public.exam_marks (student_id);
CREATE INDEX IF NOT EXISTS idx_grading_rules_institution_id ON public.grading_rules (institution_id);
CREATE INDEX IF NOT EXISTS idx_routines_institution_class_section ON public.routines (institution_id, class_id, section_id);
CREATE INDEX IF NOT EXISTS idx_routines_course_id ON public.routines (course_id);
CREATE INDEX IF NOT EXISTS idx_routines_teacher_id ON public.routines (teacher_id);

-- Communications indexes
CREATE INDEX IF NOT EXISTS idx_notices_institution_created ON public.notices (institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notices_session_id ON public.notices (session_id);
CREATE INDEX IF NOT EXISTS idx_events_institution_start ON public.events (institution_id, start_date);
