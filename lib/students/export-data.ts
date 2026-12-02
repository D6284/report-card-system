import { createClient } from '@/lib/supabase/server';
import { createAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/admin';
import { isLocalAuthEnabled, readLocalSession } from '@/lib/auth/local';
import { localClasses, localStudents, localYears } from '@/lib/local-preview';

export interface StudentExportRow {
  admission_no: string | null;
  full_name: string | null;
  gender: string | null;
  date_of_birth: string | null;
  place_of_birth: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  is_active: boolean;
  created_at: string | null;
  class_name: string | null;
  class_stream: string | null;
  academic_year_name: string | null;
  enrollment_status: string | null;
}

export async function fetchStudentExportRows(params: URLSearchParams): Promise<StudentExportRow[]> {
  const localAuth = isLocalAuthEnabled();
  const hasAdminDb = isSupabaseAdminConfigured();
  const localSession = await readLocalSession();
  if (localAuth && !localSession) throw new Error('Unauthorized');

  const sb = (localAuth && hasAdminDb) ? createAdminClient() : await createClient();
  if (!localAuth) {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) throw new Error('Unauthorized');
  }

  const year = params.get('year') ?? '';
  const q = params.get('q')?.replace(/[%,]/g, '').toLowerCase() ?? '';
  const classId = params.get('class');
  const gender = params.get('gender');
  const status = params.get('status');
  let rows: StudentExportRow[] = [];

  if (localAuth && !hasAdminDb) {
    const [students, classes, years] = await Promise.all([localStudents(), localClasses(), localYears()]);
    const classMap = new Map(classes.map((c: any) => [c.id, c]));
    const yearMap = new Map(years.map((y: any) => [y.id, y]));
    rows = students
      .filter((s: any) => !year || s.academic_year_id === year)
      .filter((s: any) => !classId || s.class_id === classId)
      .filter((s: any) => !gender || s.gender === gender)
      .filter((s: any) => status !== 'active' || s.is_active)
      .filter((s: any) => status !== 'inactive' || !s.is_active)
      .filter((s: any) => !q || s.full_name.toLowerCase().includes(q) || s.admission_no.toLowerCase().includes(q))
      .map((s: any) => ({
        admission_no: s.admission_no,
        full_name: s.full_name,
        gender: s.gender,
        date_of_birth: s.date_of_birth,
        place_of_birth: s.place_of_birth,
        guardian_name: s.guardian_name,
        guardian_phone: s.guardian_phone,
        is_active: s.is_active,
        created_at: s.created_at,
        class_name: classMap.get(s.class_id)?.name ?? null,
        class_stream: classMap.get(s.class_id)?.stream ?? null,
        academic_year_name: yearMap.get(s.academic_year_id)?.name ?? null,
        enrollment_status: 'active',
      }));
  } else {
    let query = sb.from('student_enrollments').select('id,status,classes(name,stream),academic_years(name),students!inner(full_name,admission_no,gender,is_active,guardian_name,guardian_phone,date_of_birth,place_of_birth,created_at)');
    if (localSession?.schoolId) query = query.eq('school_id', localSession.schoolId);
    if (year) query = query.eq('academic_year_id', year);
    if (classId) query = query.eq('class_id', classId);
    if (q) query = query.or(`full_name.ilike.%${q}%,admission_no.ilike.%${q}%`, { referencedTable: 'students' });
    if (gender) query = query.eq('students.gender', gender);
    if (status === 'active') query = query.eq('students.is_active', true);
    if (status === 'inactive') query = query.eq('students.is_active', false);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows = (data ?? [])
      .sort((a: any, b: any) => String(b.students?.created_at ?? '').localeCompare(String(a.students?.created_at ?? '')))
      .map((r: any) => ({
        admission_no: r.students?.admission_no,
        full_name: r.students?.full_name,
        gender: r.students?.gender,
        date_of_birth: r.students?.date_of_birth,
        place_of_birth: r.students?.place_of_birth,
        guardian_name: r.students?.guardian_name,
        guardian_phone: r.students?.guardian_phone,
        is_active: r.students?.is_active,
        created_at: r.students?.created_at,
        class_name: r.classes?.name ?? null,
        class_stream: r.classes?.stream ?? null,
        academic_year_name: r.academic_years?.name ?? null,
        enrollment_status: r.status,
      }));
  }
  return rows;
}
