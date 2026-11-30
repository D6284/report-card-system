import { createClient } from '@supabase/supabase-js';

import ws from 'ws';
(globalThis as any).WebSocket = ws as unknown as WebSocket;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const schoolId = '00000000-0000-0000-0000-000000000001';

async function main() {
  console.log('=== Teacher Assignments ===');
  const { data: assignments } = await admin.from('teacher_assignments')
    .select('id, teacher_id, class_subject_id, school_id')
    .eq('school_id', schoolId);
  console.log(`Total assignments: ${assignments?.length ?? 0}`);
  for (const a of assignments ?? []) {
    console.log(`  teacher: ${a.teacher_id}, class_subject: ${a.class_subject_id}`);
  }

  console.log('\n=== Class Subjects ===');
  const { data: classSubjects } = await admin.from('class_subjects')
    .select('id, school_id, class_id, academic_year_id, subject_id, max_mark')
    .eq('school_id', schoolId);
  console.log(`Total class subjects: ${classSubjects?.length ?? 0}`);
  for (const cs of classSubjects ?? []) {
    console.log(`  id: ${cs.id}, class: ${cs.class_id}, year: ${cs.academic_year_id}, subject: ${cs.subject_id}, max_mark: ${cs.max_mark}`);
  }

  console.log('\n=== Classes ===');
  const { data: classes } = await admin.from('classes').select('id, name, stream, school_id, class_teacher_id').eq('school_id', schoolId);
  console.log(`Total classes: ${classes?.length ?? 0}`);
  for (const c of classes ?? []) {
    console.log(`  ${c.name} ${c.stream ?? ''}, class_teacher: ${c.class_teacher_id ?? 'none'}`);
  }

  console.log('\n=== Student Enrollments ===');
  const { data: enrollments } = await admin.from('student_enrollments')
    .select('id, student_id, class_id, academic_year_id, status, school_id')
    .eq('school_id', schoolId);
  console.log(`Total enrollments: ${enrollments?.length ?? 0}`);
  for (const e of enrollments ?? []) {
    console.log(`  student: ${e.student_id}, class: ${e.class_id}, year: ${e.academic_year_id}, status: ${e.status}`);
  }

  console.log('\n=== Students ===');
  const { data: students } = await admin.from('students').select('id, full_name, admission_no, gender, school_id, is_active').eq('school_id', schoolId);
  console.log(`Total students: ${students?.length ?? 0}`);
  for (const s of students ?? []) {
    console.log(`  ${s.full_name} (${s.admission_no}), active: ${s.is_active}`);
  }

  console.log('\n=== Teacher Profiles ===');
  const { data: profiles } = await admin.from('profiles').select('id, full_name, is_active, is_super_admin').eq('is_super_admin', false).order('full_name');
  console.log(`Total non-superadmin profiles: ${profiles?.length ?? 0}`);
  for (const p of profiles ?? []) {
    console.log(`  ${p.full_name} (${p.id}), active: ${p.is_active}`);
  }

  console.log('\n=== School Memberships ===');
  const { data: memberships } = await admin.from('school_memberships').select('user_id, school_id, role, is_active').eq('school_id', schoolId);
  console.log(`Total memberships: ${memberships?.length ?? 0}`);
  for (const m of memberships ?? []) {
    console.log(`  user: ${m.user_id}, role: ${m.role}, active: ${m.is_active}`);
  }

  console.log('\n=== Sequences ===');
  const { data: sequences } = await admin.from('sequences').select('id, seq_no, label, is_open, school_id, term_id').eq('school_id', schoolId).limit(10);
  console.log(`Total sequences: ${sequences?.length ?? 0}`);
  for (const s of sequences ?? []) {
    console.log(`  seq_no: ${s.seq_no}, label: ${s.label}, open: ${s.is_open}, term: ${s.term_id}`);
  }

  console.log('\n=== Terms ===');
  const { data: terms } = await admin.from('terms').select('id, term_no, academic_year_id, school_id, is_open').eq('school_id', schoolId);
  console.log(`Total terms: ${terms?.length ?? 0}`);
  for (const t of terms ?? []) {
    console.log(`  term_no: ${t.term_no}, year: ${t.academic_year_id}, open: ${t.is_open}`);
  }
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
