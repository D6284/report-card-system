import { createClient } from '@supabase/supabase-js';

import ws from 'ws';
(globalThis as any).WebSocket = ws as unknown as WebSocket;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const schoolId = '00000000-0000-0000-0000-000000000001';

async function main() {
  // Check enrollments with student names
  console.log('=== Enrollments with student details ===');
  const { data: enrollments } = await admin.from('student_enrollments')
    .select('id, student_id, class_id, academic_year_id, status, school_id, students(full_name, admission_no, is_active), classes(name, stream)')
    .eq('school_id', schoolId);
  console.log(`Total enrollments: ${enrollments?.length ?? 0}`);
  for (const e of enrollments ?? []) {
    console.log(`  ${e.students?.full_name} (${e.students?.admission_no}) - ${e.classes?.name} ${e.classes?.stream ?? ''} - year: ${e.academic_year_id} - status: ${e.status} - student.active: ${e.students?.is_active}`);
  }

  // Check class subjects with class and subject names
  console.log('\n=== Class Subjects with details ===');
  const { data: classSubjects } = await admin.from('class_subjects')
    .select('id, class_id, academic_year_id, subject_id, max_mark, classes(name, stream), subjects(name)')
    .eq('school_id', schoolId);
  console.log(`Total class subjects: ${classSubjects?.length ?? 0}`);
  for (const cs of classSubjects ?? []) {
    console.log(`  ${cs.classes.name} ${cs.classes.stream ?? ''} · ${cs.subjects.name} - year: ${cs.academic_year_id} - max_mark: ${cs.max_mark}`);
  }

  // Check if each enrollment's class+year has a class_subject
  console.log('\n=== Enrollment to ClassSubject mapping ===');
  for (const e of enrollments ?? []) {
    const matchingCS = classSubjects?.filter((cs) => cs.class_id === e.class_id && cs.academic_year_id === e.academic_year_id);
    console.log(`  ${e.students?.full_name}: ${matchingCS?.length ?? 0} class_subject(s) for class ${e.class_id} year ${e.academic_year_id}`);
    for (const cs of matchingCS ?? []) {
      console.log(`    - ${cs.subjects.name} (cs_id: ${cs.id})`);
    }
  }

  // Check teacher assignments for each class_subject
  console.log('\n=== Teacher Assignments for each ClassSubject ===');
  const { data: assignments } = await admin.from('teacher_assignments')
    .select('id, teacher_id, class_subject_id, school_id, profiles(full_name)')
    .eq('school_id', schoolId);
  console.log(`Total assignments: ${assignments?.length ?? 0}`);
  for (const cs of classSubjects ?? []) {
    const csAssignments = assignments?.filter((a) => a.class_subject_id === cs.id);
    if (csAssignments?.length) {
      console.log(`  ${cs.classes.name} ${cs.classes.stream ?? ''} · ${cs.subjects.name}:`);
      for (const a of csAssignments) {
        console.log(`    - Teacher: ${a.profiles?.full_name} (${a.teacher_id})`);
      }
    }
  }
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
