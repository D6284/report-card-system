import { createClient } from '@supabase/supabase-js';

import ws from 'ws';
(globalThis as any).WebSocket = ws as unknown as WebSocket;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const schoolId = '00000000-0000-0000-0000-000000000001';

async function main() {
  // Get all class_subjects with class and subject names
  const { data: classSubjects } = await admin.from('class_subjects')
    .select('id, class_id, academic_year_id, subject_id, classes(name, stream), subjects(name)')
    .eq('school_id', schoolId);
  const csMap = new Map((classSubjects ?? []).map((cs: any) => [cs.id, cs]));

  // Get all teacher assignments with teacher names
  const { data: assignments } = await admin.from('teacher_assignments')
    .select('id, teacher_id, class_subject_id, profiles(full_name)')
    .eq('school_id', schoolId);

  // Get all enrollments with student names
  const { data: enrollments } = await admin.from('student_enrollments')
    .select('id, student_id, class_id, academic_year_id, status, students(full_name, admission_no)')
    .eq('school_id', schoolId);

  console.log('=== Teacher → Class → Students (year 2026/2027) ===\n');
  const targetYear = 'e6b5bc3f-3afc-4484-b140-0742ad9eaba5';

  for (const a of assignments ?? []) {
    const cs = csMap.get(a.class_subject_id);
    if (!cs) continue;
    if (cs.academic_year_id !== targetYear) continue;

    const classEnrollments = (enrollments ?? []).filter((e: any) =>
      e.class_id === cs.class_id && e.academic_year_id === cs.academic_year_id && e.status === 'active'
    );

    console.log(`${a.profiles?.full_name} teaches ${cs.classes.name} ${cs.classes.stream ?? ''} · ${cs.subjects.name}`);
    console.log(`  Students in class: ${classEnrollments.length}`);
    for (const e of classEnrollments) {
      console.log(`    - ${e.students?.full_name} (${e.students?.admission_no})`);
    }
    console.log('');
  }
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
