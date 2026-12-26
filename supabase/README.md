# Supabase Multi-Tenant ERP Migrations

The ERP and `/meadmin` platform database schema is split by topic in execution order under `supabase/migrations/`.

## Run Order

Execute these files in order in the Supabase SQL Editor (or with `supabase db push`):

| Order | File | Topic | Contents |
| :---: | :--- | :--- | :--- |
| 1 | `001_extensions_and_auth_profiles.sql` | Auth, Institutions, Invites & Helpers | `pgcrypto`, non-exposed `private` schema helpers, `institutions`, `institution_invites`, `profiles` (`student`/`teacher`/`admin`/`super_admin`), safe `handle_new_auth_user()` trigger, `list_signup_institutions()` and `get_institution_invite()` RPCs |
| 2 | `002_academic_structure.sql` | Academic Structure | Tenant-scoped `academic_sessions`, `semesters`, `school_classes`, `sections`, `courses` with date/value checks |
| 3 | `003_people_and_enrollments.sql` | People & Enrollments | Tenant-scoped `teachers`, `students`, `student_academic_records`, `course_teacher_assignments` |
| 4 | `004_attendance_exams_timetable.sql` | Operations & Assessments | Tenant-scoped `attendances`, `exams`, `exam_marks`, `grading_rules`, `routines` |
| 5 | `005_notices_and_events.sql` | Communications | Tenant-scoped `notices`, `events` |
| 6 | `006_indexes.sql` | Performance Indexes | Foreign-key, tenant (`institution_id`), partial active, and composite RLS indexes |
| 7 | `007_rls_policies.sql` | Security / RLS & Summary View | `ENABLE ROW LEVEL SECURITY`, `(SELECT auth.uid())` `initPlan` policies, tenant isolation, `super_admin` access, and `security_invoker` `institution_member_summary` view |

## Create Platform Owner (`super_admin`)

Self-signup never grants `admin` or `super_admin`. After creating your creator account in Supabase Auth (or signing up once), run this in the Supabase SQL Editor:

```sql
UPDATE public.profiles
SET role = 'super_admin'
WHERE email = 'your-owner-email@domain.edu';
```

## Environment Setup

1. Keep your **publishable key** (`sb_publishable_...`) in `apps/web/.env` as `VITE_SUPABASE_ANON_KEY`.
2. Keep your **secret key** (`sb_secret_...`) strictly in root `.env` as `SUPABASE_SERVICE_ROLE_KEY` (never in `VITE_*` variables).
3. Add `VITE_SUPABASE_URL="https://your-project-ref.supabase.co"` when ready to go live. Leave it blank to stay in 100% offline local mode.
