-- ============================================================================
-- 005: Notices & Calendar Events (Multi-Tenant by institution_id)
-- Topic: Campus Communications & Scheduling
-- Run order: 5 of 7 (requires 001, 002)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notices (
    id TEXT PRIMARY KEY,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    session_id TEXT REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    published_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.events (
    id TEXT PRIMARY KEY,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    event_type TEXT NOT NULL DEFAULT 'general' CHECK (event_type IN ('academic', 'exam', 'holiday', 'sports', 'general')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT events_dates_valid CHECK (end_date >= start_date)
);
