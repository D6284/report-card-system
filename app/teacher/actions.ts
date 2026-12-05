'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSchoolSession } from '@/lib/auth/session';
import { createAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { validateMark } from '@/lib/calculations/engine';
import { marksSchema } from '@/lib/validations/schemas';

export type SaveResult = { ok: true; status: string; saved: number } | { ok: false; error: string };

export async function saveMarks(input: unknown, submit: boolean): Promise<SaveResult> {
  const s = await requireSchoolSession('teacher');
  const parsed = marksSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { class_subject_id, sequence_id, entries } = parsed.data;
  const sb = await createClient();

  const { data: cs } = await sb.from('class_subjects').select('id,class_id,academic_year_id,max_mark').eq('id', class_subject_id).eq('school_id', s.schoolId).single();
  const { data: assigned } = await sb.from('teacher_assignments').select('id').eq('class_subject_id', class_subject_id).eq('teacher_id', s.userId).maybeSingle();
  if (!cs || !assigned) return { ok: false, error: 'You are not assigned to this class and subject.' };

  const { data: seq } = await sb.from('sequences').select('is_open').eq('id', sequence_id).eq('school_id', s.schoolId).single();
  if (!seq?.is_open) return { ok: false, error: 'This sequence is closed.' };

  for (const entry of entries) {
    if (entry.state !== 'entered') continue;
    if (entry.value === null) return { ok: false, error: 'A mark is required when state is "entered".' };
    const result = validateMark(entry.value, Number(cs.max_mark));
    if (!result.ok) return { ok: false, error: result.error };
  }

  const ids = entries.map((e) => e.enrollment_id);
  const { data: activeEnrollments } = await sb.from('student_enrollments')
    .select('id,students!inner(is_active)')
    .eq('class_id', cs.class_id)
    .eq('academic_year_id', cs.academic_year_id)
    .eq('school_id', s.schoolId)
    .eq('status', 'active')
    .eq('students.is_active', true);
  const activeIdSet = new Set((activeEnrollments ?? []).map((e: any) => e.id as string));
  if (ids.some((id) => !activeIdSet.has(id))) {
    return { ok: false, error: 'Some students are inactive or do not belong to this class.' };
  }

  let { data: submission } = await sb.from('mark_submissions').select('id,status,teacher_id')
    .eq('class_subject_id', class_subject_id).eq('sequence_id', sequence_id).maybeSingle();
  if (!submission) {
    // RLS can hide a row owned by a previously assigned teacher; resolve it before insert to avoid unique conflicts.
    if (isSupabaseAdminConfigured()) {
      const admin = createAdminClient();
      const { data: existing } = await admin.from('mark_submissions').select('id,status,teacher_id,school_id')
        .eq('class_subject_id', class_subject_id).eq('sequence_id', sequence_id).maybeSingle();
      if (existing?.school_id === s.schoolId) submission = existing as any;
    }
    if (!submission) {
      try {
        const { data: created, error } = await sb.from('mark_submissions')
          .insert({ school_id: s.schoolId, class_subject_id, sequence_id, teacher_id: s.userId, status: 'draft' })
          .select('id,status,teacher_id').single();
        if (error) throw error;
        submission = created;
      } catch (err: any) {
        if (isSupabaseAdminConfigured()) {
          const admin = createAdminClient();
          const { data: existing } = await admin.from('mark_submissions').select('id,status,teacher_id,school_id')
            .eq('class_subject_id', class_subject_id).eq('sequence_id', sequence_id).maybeSingle();
          if (existing?.school_id === s.schoolId) submission = existing as any;
          else return { ok: false, error: err?.message ?? 'Failed to create submission' };
        } else {
          return { ok: false, error: err?.message ?? 'Failed to create submission' };
        }
      }
    }
  }
  if (!submission) return { ok: false, error: 'Could not find or create submission.' };
  if (!['draft', 'rejected', 'reopened'].includes(submission.status)) {
    return { ok: false, error: `Marks are ${submission.status} and locked for editing.` };
  }
  // If class-subject was reassigned, let the currently assigned teacher take over the editable submission.
  if (submission.teacher_id !== s.userId) {
    if (!isSupabaseAdminConfigured()) return { ok: false, error: 'This mark sheet belongs to another teacher account. Ask an admin to reopen/reassign it.' };
    const admin = createAdminClient();
    const { data: taken, error: takeOverError } = await admin.from('mark_submissions')
      .update({ teacher_id: s.userId })
      .eq('id', submission.id)
      .eq('school_id', s.schoolId)
      .in('status', ['draft', 'rejected', 'reopened'])
      .select('id,teacher_id')
      .maybeSingle();
    if (takeOverError) return { ok: false, error: takeOverError.message };
    if (!taken) return { ok: false, error: 'This mark sheet is no longer editable. Refresh and try again.' };
    submission.teacher_id = taken.teacher_id;
  }

  // Remove stale mark rows in this open submission for students who were deactivated or removed.
  const { data: existingMarks } = await sb.from('marks')
    .select('id,enrollment_id')
    .eq('submission_id', submission!.id);
  const staleMarkIds = (existingMarks ?? [])
    .filter((m: any) => !activeIdSet.has(m.enrollment_id as string))
    .map((m: any) => m.id as string);
  if (staleMarkIds.length > 0) {
    await sb.from('marks').delete().in('id', staleMarkIds);
  }

  const rows = entries.map((e) => ({
    school_id: s.schoolId,
    submission_id: submission!.id,
    enrollment_id: e.enrollment_id,
    state: e.state,
    value: e.state === 'entered' ? e.value : null,
    remark: e.remark ?? null,
  }));
  const { error: upsertError } = await sb.from('marks').upsert(rows, { onConflict: 'submission_id,enrollment_id' });
  if (upsertError) return { ok: false, error: upsertError.message };

  if (!submit) return { ok: true, status: submission!.status, saved: rows.length };

  const total = activeIdSet.size;
  const missing = entries.filter((e) => e.state === 'missing').length;
  if (missing > 0 || total > entries.length) {
    return { ok: false, error: `Cannot submit: ${missing} mark(s) missing. Enter marks, or set the student to Not assessed / Exempted.` };
  }
  const { error: submitError } = await sb.rpc('submit_marks', { p_submission: submission!.id });
  if (submitError) return { ok: false, error: submitError.message };
  return { ok: true, status: 'submitted', saved: rows.length };
}

const classRemarkSchema = z.object({
  term_id: z.string().uuid(),
  enrollment_id: z.array(z.string().uuid()).min(1),
  numbers: z.record(z.string(), z.coerce.number().int().min(0).max(10000)),
  texts: z.record(z.string(), z.string().trim().max(1000)),
});

export async function saveClassRemarks(fd: FormData) {
  const s = await requireSchoolSession('teacher', 'school_admin');
  const enrollmentIds = fd.getAll('enrollment_id').map(String);
  const numbers: Record<string, number> = {};
  const texts: Record<string, string> = {};
  enrollmentIds.forEach((id) => {
    ['abs', 'susp', 'pun', 'warn'].forEach((key) => {
      numbers[`${key}_${id}`] = Number(fd.get(`${key}_${id}`) ?? 0);
    });
    ['rem', 'class_rem', 'principal_rem', 'conduct'].forEach((key) => {
      texts[`${key}_${id}`] = String(fd.get(`${key}_${id}`) ?? '').trim();
    });
  });
  const parsed = classRemarkSchema.safeParse({ term_id: fd.get('term_id'), enrollment_id: enrollmentIds, numbers, texts });
  if (!parsed.success) redirect(`/teacher/class?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const d = parsed.data;

  const sb = await createClient();
  const { data: term } = await sb.from('terms').select('id').eq('id', d.term_id).eq('school_id', s.schoolId).maybeSingle();
  if (!term) redirect('/teacher/class?error=Invalid%20term');

  const allowedIds = new Set<string>();
  if (s.role === 'teacher') {
    const { data: allowedClasses } = await sb.from('classes').select('id')
      .eq('school_id', s.schoolId).eq('class_teacher_id', s.userId);
    (allowedClasses ?? []).forEach((c: any) => allowedIds.add(c.id as string));
    if (allowedIds.size === 0) redirect('/teacher/class?error=You%20are%20not%20a%20class%20teacher');
  }

  const { data: enrollments } = await sb.from('student_enrollments')
    .select('id,class_id,students!inner(is_active)')
    .in('id', d.enrollment_id)
    .eq('school_id', s.schoolId)
    .eq('status', 'active')
    .eq('students.is_active', true);
  if ((enrollments?.length ?? 0) !== d.enrollment_id.length ||
      (s.role === 'teacher' && (enrollments ?? []).some((e: any) => !allowedIds.has(e.class_id)))) {
    redirect('/teacher/class?error=Some%20students%20are%20not%20in%20your%20class');
  }

  const rows = d.enrollment_id.map((eid) => ({
    school_id: s.schoolId,
    enrollment_id: eid,
    term_id: d.term_id,
    total_abs: d.numbers[`abs_${eid}`] ?? 0,
    suspensions: d.numbers[`susp_${eid}`] ?? 0,
    punishments: d.numbers[`pun_${eid}`] ?? 0,
    warnings: d.numbers[`warn_${eid}`] ?? 0,
    remark: d.texts[`rem_${eid}`] ?? '',
    class_teacher_remark: d.texts[`class_rem_${eid}`] ?? '',
    principal_remark: d.texts[`principal_rem_${eid}`] ?? '',
    conduct: d.texts[`conduct_${eid}`] ?? '',
  }));
  const { error } = await sb.from('term_remarks').upsert(rows, { onConflict: 'enrollment_id,term_id' });
  if (error) redirect(`/teacher/class?error=${encodeURIComponent(error.message)}`);

  revalidatePath('/teacher/class');
  redirect('/teacher/class?saved=1');
}
