-- ============================================================================
-- 006: Performance Indexes
-- Topic: Query Optimization
-- Run order: 6 of 7 (requires 002, 003, 004, 005)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_semesters_session_id ON public.semesters(session_id);
CREATE INDEX IF NOT EXISTS idx_classes_session_id ON public.school_classes(session_id);
CREATE INDEX IF NOT EXISTS idx_sections_class_id ON public.sections(class_id);
CREATE INDEX IF NOT EXISTS idx_courses_class_id ON public.courses(class_id);

CREATE INDEX IF NOT EXISTS idx_sar_student_id ON public.student_academic_records(student_id);
CREATE INDEX IF NOT EXISTS idx_sar_class_section ON public.student_academic_records(class_id, section_id);

CREATE INDEX IF NOT EXISTS idx_attendances_date_section ON public.attendances(date, section_id);
CREATE INDEX IF NOT EXISTS idx_exams_class_id ON public.exams(class_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_exam_id ON public.exam_marks(exam_id);
CREATE INDEX IF NOT EXISTS idx_routines_class_section ON public.routines(class_id, section_id);

CREATE INDEX IF NOT EXISTS idx_notices_created_at ON public.notices(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_start_date ON public.events(start_date);
