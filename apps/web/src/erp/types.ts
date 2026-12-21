export type AdminTab =
  | "dashboard"
  | "academic"
  | "students"
  | "teachers"
  | "attendance"
  | "exams"
  | "timetable"
  | "notices"
  | "events";

export interface AcademicSession {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  created_at?: string;
}

export interface Semester {
  id: string;
  session_id: string;
  name: string;
  start_date?: string;
  end_date?: string;
  created_at?: string;
}

export interface SchoolClass {
  id: string;
  session_id: string;
  name: string;
  numeric_name?: number;
  created_at?: string;
}

export interface Section {
  id: string;
  class_id: string;
  name: string;
  room_number?: string;
  capacity?: number;
  created_at?: string;
}

export interface Course {
  id: string;
  class_id: string;
  semester_id?: string;
  name: string;
  code: string;
  credit_hours?: number;
  created_at?: string;
}

export interface Teacher {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  designation?: string;
  department?: string;
  gender: "male" | "female" | "other";
  join_date?: string;
  avatar_url?: string;
  created_at?: string;
}

export interface Student {
  id: string;
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  gender: "male" | "female" | "other";
  dob?: string;
  address?: string;
  avatar_url?: string;
  // Joined fields
  class_id?: string;
  section_id?: string;
  roll_number?: string;
  class_name?: string;
  section_name?: string;
  created_at?: string;
}

export interface StudentAcademicRecord {
  id: string;
  student_id: string;
  session_id: string;
  class_id: string;
  section_id: string;
  roll_number?: string;
  status: "active" | "promoted" | "graduated" | "transferred";
  created_at?: string;
}

export interface CourseTeacherAssignment {
  id: string;
  teacher_id: string;
  course_id: string;
  section_id: string;
  semester_id?: string;
  created_at?: string;
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  section_id: string;
  course_id?: string;
  date: string;
  status: "present" | "absent" | "late" | "excused";
  remarks?: string;
  created_at?: string;
}

export interface Exam {
  id: string;
  name: string;
  semester_id: string;
  class_id: string;
  course_id: string;
  exam_date?: string;
  total_marks: number;
  pass_marks: number;
  created_at?: string;
}

export interface ExamMark {
  id: string;
  exam_id: string;
  student_id: string;
  marks_obtained: number;
  is_absent: boolean;
  remarks?: string;
  created_at?: string;
}

export interface GradingRule {
  id: string;
  grading_system_id: string;
  grade_name: string;
  min_mark: number;
  max_mark: number;
  gpa_point?: number;
  remarks?: string;
}

export interface Notice {
  id: string;
  session_id?: string;
  title: string;
  content: string;
  priority: "low" | "normal" | "high" | "urgent";
  published_by: string;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  start_date: string;
  end_date: string;
  event_type: "academic" | "exam" | "holiday" | "sports" | "general";
  created_at?: string;
}

export interface RoutineSlot {
  id: string;
  class_id: string;
  section_id: string;
  course_id: string;
  teacher_id?: string;
  day_of_week: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";
  start_time: string;
  end_time: string;
  room_number?: string;
  created_at?: string;
}

// Empty initial dataset — records are created by users and persisted to localStorage or Supabase
export const INITIAL_ERP_DATA = {
  sessions: [] as AcademicSession[],
  semesters: [] as Semester[],
  classes: [] as SchoolClass[],
  sections: [] as Section[],
  courses: [] as Course[],
  teachers: [] as Teacher[],
  students: [] as Student[],
  notices: [] as Notice[],
  events: [] as CalendarEvent[],
  routines: [] as RoutineSlot[],
  exams: [] as Exam[],
};
