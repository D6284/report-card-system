import { NextResponse } from 'next/server';
import { requireSchoolSession } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isLocalAuthEnabled } from '@/lib/auth/local';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const session = await requireSchoolSession('school_admin');
  const form = await req.formData();
  const id = String(form.get('id') ?? '');
  if (!id) {
    return NextResponse.json({ error: 'Missing student' }, { status: 400 });
  }

  const local = isLocalAuthEnabled();
  const sb = local ? createAdminClient() : await createClient();

  const d = {
    full_name: String(form.get('full_name') ?? '').trim(),
    admission_no: String(form.get('admission_no') ?? '').trim() || undefined,
    gender: String(form.get('gender') ?? ''),
    date_of_birth: String(form.get('date_of_birth') ?? '') || undefined,
    place_of_birth: String(form.get('place_of_birth') ?? '').trim() || undefined,
    guardian_name: String(form.get('guardian_name') ?? '').trim() || undefined,
    guardian_phone: String(form.get('guardian_phone') ?? '').trim() || undefined,
  };

  if (!d.full_name || d.full_name.length < 2 || d.full_name.length > 120) {
    return NextResponse.json({ error: 'Full name must be between 2 and 120 characters.' }, { status: 400 });
  }
  if (!d.gender || !['M', 'F'].includes(d.gender)) {
    return NextResponse.json({ error: 'Select a valid gender.' }, { status: 400 });
  }

  if (d.admission_no) {
    const { data: dup } = await sb.from('students').select('id').eq('school_id', session.schoolId).eq('admission_no', d.admission_no).neq('id', id).maybeSingle();
    if (dup) {
      return NextResponse.json({ error: 'Admission number already in use by another student.' }, { status: 400 });
    }
  }

  const { error } = await sb.from('students').update({
    full_name: d.full_name,
    admission_no: d.admission_no ?? null,
    gender: d.gender,
    date_of_birth: d.date_of_birth || null,
    place_of_birth: d.place_of_birth || null,
    guardian_name: d.guardian_name || null,
    guardian_phone: d.guardian_phone || null,
  }).eq('id', id).eq('school_id', session.schoolId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
