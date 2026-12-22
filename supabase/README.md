# Supabase ERP Migrations

The ERP database schema is split by topic in execution order under `supabase/migrations/`.

## Run Order

Execute these files in order in the Supabase SQL Editor (or with `supabase db push`):

| Order | File | Topic | Contents |
| :---: | :--- | :--- | :--- |
| 1 | `001_extensions_and_auth_profiles.sql` | Auth & Identity | `pgcrypto`, `profiles`, `handle_new_auth_user()` trigger, `current_user_role()` helper |
| 2 | `002_academic_structure.sql` | Academic Structure | `academic_sessions`, `semesters`, `school_classes`, `sections`, `courses` |
| 3 | `003_people_and_enrollments.sql` | People & Enrollments | `teachers`, `students`, `student_academic_records`, `course_teacher_assignments` |
| 4 | `004_attendance_exams_timetable.sql` | Operations & Assessments | `attendances`, `exams`, `exam_marks`, `grading_rules`, `routines` |
| 5 | `005_notices_and_events.sql` | Communications | `notices`, `events` |
| 6 | `006_indexes.sql` | Performance Indexes | Foreign-key, date, and ordering indexes |
| 7 | `007_rls_policies.sql` | Security / RLS | `ENABLE ROW LEVEL SECURITY` and role-based access policies |

## Environment Setup

1. Copy `apps/web/.env.example` to `apps/web/.env`.
2. Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project settings.
3. Leave those values blank to run Axiom in 100% offline local mode (SQLite auth + browser `localStorage` ERP).
