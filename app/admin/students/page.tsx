import Link from 'next/link';
import { Download, FileSpreadsheet, Search, SlidersHorizontal, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createStudent, deleteStudent, moveStudentEnrollment, toggleStudentStatus } from '../actions';
import ConfirmButton from '../../components/ConfirmButton';
import PhotoUpload from './PhotoUpload';
import EditStudentForm from './EditStudentForm';
import { Alert, EmptyState, PageHeading, SectionCard, StatusBadge } from '../../components/ui';
import { isLocalAuthEnabled } from '@/lib/auth/local';
import { localClasses, localStudents, localYears, resolveClasses, resolveYears, syncLocalTeachingStructure, syncStudentsFromSupabaseToLocal } from '@/lib/local-preview';
import { requireSchoolSession } from '@/lib/auth/session';

type Params = { error?: string; q?: string; class?: string; year?: string; gender?: string; status?: string; saved?: string };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { error, q, class: classId, year, gender, status, saved } = await searchParams;
  const localAuth = isLocalAuthEnabled();
  const session = await requireSchoolSession('school_admin');
  const syncError = localAuth ? await syncLocalTeachingStructure(session.schoolId) : null;
  let syncResult: { synced: number; total: number } | null = null;
  if (localAuth) {
    try {
      syncResult = await syncStudentsFromSupabaseToLocal(session.schoolId);
    } catch {
      // Sync failure must not break the students page; students can still be managed manually.
    }
  }
  const sb = localAuth ? createAdminClient() : await createClient();
  const [{ data: classRows }, { data: yearRows }] = await Promise.all([
    sb.from('classes').select('id,name,stream').eq('school_id', session.schoolId).order('name'),
    sb.from('academic_years').select('id,name,is_current').eq('school_id', session.schoolId).order('name', { ascending: false }),
  ]);
  const classes = localAuth ? await localClasses() : await resolveClasses(classRows);
  const years = localAuth ? await localYears() : await resolveYears(yearRows);
  // Real DB class/year rows for display lookups (cookie stub IDs don't match
  // Supabase student class_id/academic_year_id for students synced from DB).
  const dbClassMap = new Map((classRows ?? []).map((c: any) => [c.id, c]));
  const dbYearMap = new Map((yearRows ?? []).map((y: any) => [y.id, y]));
  const selectedYear = year || '';  // No default year filter - show all years
  let rows: any[] = [];
  if (isLocalAuthEnabled()) {
    const localClassMap = new Map(classes.map((c: any) => [c.id, c]));
    const localYearMap = new Map(years.map((y: any) => [y.id, y]));
    const term = q?.replace(/[%,]/g, '').toLowerCase() ?? '';
    let localStudentsList = await localStudents();
    // Fallback: if local cookie is empty, fetch students directly from Supabase
    if (localStudentsList.length === 0) {
      const { data: supabaseEnrollments, error: supabaseError } = await sb
        .from('student_enrollments')
        .select('id,status,classes(name,stream),academic_years(name),students!inner(id,full_name,admission_no,gender,is_active,guardian_name,guardian_phone,date_of_birth,place_of_birth,created_at,photo_path)')
        .eq('school_id', session.schoolId)
        .eq('status', 'active');
      if (!supabaseError && supabaseEnrollments) {
        localStudentsList = (supabaseEnrollments as any[]).map((e: any) => ({
          id: e.students.id,
          full_name: e.students.full_name,
          admission_no: e.students.admission_no,
          gender: e.students.gender,
          date_of_birth: e.students.date_of_birth,
          place_of_birth: e.students.place_of_birth,
          guardian_name: e.students.guardian_name,
          guardian_phone: e.students.guardian_phone,
          class_id: e.class_id,
          academic_year_id: e.academic_year_id,
          is_active: e.students.is_active,
          photo_path: e.students.photo_path,
        }));
      }
    }
    rows = localStudentsList
      .filter((s) => !selectedYear || s.academic_year_id === selectedYear)
      .filter((s) => !classId || s.class_id === classId)
      .filter((s) => !gender || s.gender === gender)
      .filter((s) => status !== 'active' || s.is_active)
      .filter((s) => status !== 'inactive' || !s.is_active)
      .filter((s) => !term || s.full_name.toLowerCase().includes(term) || s.admission_no.toLowerCase().includes(term))
      .map((s) => ({
        id: s.id,
        status: 'active',
        classes: dbClassMap.get(s.class_id) ?? localClassMap.get(s.class_id),
        academic_years: dbYearMap.get(s.academic_year_id) ?? localYearMap.get(s.academic_year_id),
        students: {
          ...s,
          id: s.id,
          full_name: s.full_name,
          admission_no: s.admission_no,
          gender: s.gender,
          date_of_birth: s.date_of_birth,
          place_of_birth: s.place_of_birth,
          guardian_name: s.guardian_name,
          guardian_phone: s.guardian_phone,
          photo_path: s.photo_path,
          created_at: new Date().toISOString(),
          is_active: s.is_active,
        },
      }));
  } else {
    let query = sb.from('student_enrollments').select('id,status,classes(name,stream),academic_years(name),students!inner(id,full_name,admission_no,gender,is_active,guardian_name,guardian_phone,date_of_birth,place_of_birth,created_at,photo_path)');
    if (selectedYear) query = query.eq('academic_year_id', selectedYear);
    if (classId) query = query.eq('class_id', classId);
    if (gender) query = query.eq('students.gender', gender);
    if (status === 'active') query = query.eq('students.is_active', true);
    if (status === 'inactive') query = query.eq('students.is_active', false);
    if (q) {
      const term = q.replace(/[%,]/g, '');
      query = query.or(`students.full_name.ilike.%${term}%,students.admission_no.ilike.%${term}%`);
    }
    const { data, error: queryError } = await query.order('created_at', { ascending: false });
    if (queryError) throw queryError;
    rows = (data ?? []) as any[];
  }
  const totalStudents = rows.length;
  const paths = rows.map((r: any) => r.students.photo_path).filter(Boolean);
  const { data: signed } = paths.length ? await sb.storage.from('student-photos').createSignedUrls(paths, 3600) : { data: [] as any[] };
  const url = new Map((signed ?? []).map((s: any) => [s.path, s.signedUrl]));

  // Build export params preserving current filters
  const exportParams = new URLSearchParams();
  if (selectedYear) exportParams.set('year', selectedYear);
  if (classId) exportParams.set('class', classId);
  if (gender) exportParams.set('gender', gender);
  if (status) exportParams.set('status', status);
  const qTerm = q?.replace(/[%,]/g, '');
  if (qTerm) exportParams.set('q', qTerm);

  return (
    <div className="stack">
      <PageHeading
        eyebrow="People"
        title="Students"
        subtitle="Register students, manage enrolments and keep official photos up to date."
        actions={<div className="toolbar flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-500">Export:</label>
            <Link href={`/api/students/export/csv?${exportParams}`} className="btn btn-secondary btn-sm"><Download className="h-3 w-3" aria-hidden="true" /> CSV</Link>
            <Link href={`/api/students/export/xlsx?${exportParams}`} className="btn btn-secondary btn-sm"><FileSpreadsheet className="h-3 w-3" aria-hidden="true" /> Excel</Link>
            <Link href={`/api/students/export/pdf?${exportParams}`} className="btn btn-secondary btn-sm"><span className="h-3 w-3 inline-block border-2 border-current rounded-full">PDF</span></Link>
          </div>
          <Link href="/admin/students/import" className="btn btn-secondary btn-sm"><FileSpreadsheet className="h-3 w-3" aria-hidden="true" /> Bulk import</Link>
        </div>}
      />

      {saved && <Alert tone="success">{saved}</Alert>}
      {error && <Alert tone="error" role="alert">{error}</Alert>}
      {syncError && <Alert tone="error" role="alert">Could not sync students for teacher mark entry: {syncError}</Alert>}
      {syncResult?.synced && syncResult.synced > 0 && <Alert tone="info" role="status">Synced {syncResult.synced} student(s) from the school database.</Alert>}

      <SectionCard title="Register a student" subtitle="Admission numbers are generated automatically when left blank.">
        <form action={createStudent}>
          <div className="card-body grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="field"><label className="label" htmlFor="full_name">Full name</label><input id="full_name" name="full_name" placeholder="Student full name" required className="input" /></div>
            <div className="field"><label className="label" htmlFor="admission_no">Admission number</label><input id="admission_no" name="admission_no" placeholder="Auto-generated if blank" className="input" /></div>
            <div className="field"><label className="label" htmlFor="gender">Gender</label><select id="gender" name="gender" required className="select"><option value="">Select gender</option><option value="M">Male</option><option value="F">Female</option></select></div>
            <div className="field"><label className="label" htmlFor="date_of_birth">Date of birth</label><input id="date_of_birth" name="date_of_birth" type="date" className="input" /></div>
            <div className="field"><label className="label" htmlFor="place_of_birth">Place of birth</label><input id="place_of_birth" name="place_of_birth" placeholder="City" className="input" /></div>
            <div className="field"><label className="label" htmlFor="guardian_name">Parent / guardian</label><input id="guardian_name" name="guardian_name" placeholder="Full name" className="input" /></div>
            <div className="field"><label className="label" htmlFor="guardian_phone">Guardian phone</label><input id="guardian_phone" name="guardian_phone" placeholder="Phone number" className="input" /></div>
            <div className="field"><label className="label" htmlFor="class_id">Class</label><select id="class_id" name="class_id" required className="select"><option value="">Select class</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name} {c.stream}</option>)}</select></div>
            <div className="field"><label className="label" htmlFor="academic_year_id">Academic year</label><select id="academic_year_id" name="academic_year_id" required defaultValue={selectedYear || years?.find((y: any) => y.is_current)?.id || ''} className="select">{years?.map((y) => <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Current)' : ''}</option>)}</select></div>
          </div>
          <div className="card-footer"><button className="btn btn-primary btn-sm" type="submit">Register student</button></div>
        </form>
      </SectionCard>

      <form method="get" className="filter-bar">
        <div className="field min-w-[200px] flex-1">
          <label className="label" htmlFor="filter-q">Name or admission number</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="filter-q" name="q" defaultValue={q} placeholder="Name or admission number" className="input pl-10" />
          </div>
        </div>
        <div className="field min-w-[180px]">
          <label className="label" htmlFor="filter-class">Class</label>
          <select id="filter-class" name="class" defaultValue={classId ?? ''} className="select"><option value="">All classes</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name} {c.stream}</option>)}</select>
        </div>
        <div className="field min-w-[160px]">
          <label className="label" htmlFor="filter-year">Academic year</label>
          <select id="filter-year" name="year" defaultValue={selectedYear} className="select"><option value="">All academic years</option>{years?.map((y) => <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Current)' : ''}</option>)}</select>
        </div>
        <div className="field min-w-[130px]">
          <label className="label" htmlFor="filter-gender">Gender</label>
          <select id="filter-gender" name="gender" defaultValue={gender ?? ''} className="select"><option value="">All</option><option value="M">Male</option><option value="F">Female</option></select>
        </div>
        <div className="field min-w-[130px]">
          <label className="label" htmlFor="filter-status">Status</label>
          <select id="filter-status" name="status" defaultValue={status ?? ''} className="select"><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        </div>
        <div className="field flex items-end">
          <button className="btn btn-secondary" type="submit"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Filter</button>
          <a href="/admin/students" className="btn btn-outline btn-xs ml-2">Clear</a>
        </div>
      </form>

      <SectionCard title="Student register" subtitle={`${totalStudents} registered student${totalStudents === 1 ? '' : 's'}`}>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Student ID</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Full Name</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Gender</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Class</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Date of Birth</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Parent / Guardian</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Guardian Phone</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Registered</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Status</th>
                  <th className="px-4 py-3 text-xs font-medium text-slate-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r: any) => {
                  const s = r.students;
                  const regDate = s.created_at ? new Date(s.created_at).toLocaleDateString() : '—';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/60 transition">
                      <td className="px-4 py-3 text-sm text-slate-900">{s.admission_no}</td>
                      <td className="px-4 py-3 text-sm font-medium">{s.full_name}</td>
                      <td className="px-4 py-3 text-sm">{s.gender === 'M' ? 'Male' : 'Female'}</td>
                      <td className="px-4 py-3 text-sm">{r.classes?.name ?? '—'}{r.classes?.stream ? ` ${r.classes.stream}` : ''}</td>
                      <td className="px-4 py-3 text-sm">{s.date_of_birth ? new Date(s.date_of_birth).toLocaleDateString() : '—'}</td>
                      <td className="px-4 py-3 text-sm">{s.guardian_name || '—'}</td>
                      <td className="px-4 py-3 text-sm">{s.guardian_phone || '—'}</td>
                      <td className="px-4 py-3 text-sm text-slate-500">{regDate}</td>
                      <td className="px-4 py-3"><StatusBadge status={s.is_active ? 'active' : 'inactive'} /></td>
                      <td className="px-4 py-3 flex flex-wrap items-center gap-2">
                        <PhotoUpload studentId={s.id} currentUrl={url.get(s.photo_path ?? null) ?? null} />
                        <EditStudentForm
                          studentId={s.id}
                          fullName={s.full_name}
                          admissionNo={s.admission_no}
                          gender={s.gender}
                          dateOfBirth={s.date_of_birth}
                          placeOfBirth={s.place_of_birth}
                          guardianName={s.guardian_name}
                          guardianPhone={s.guardian_phone}
                          classes={classes ?? []}
                          years={years ?? []}
                        />
                        <form action={toggleStudentStatus}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="admission_no" value={s.admission_no} />
                          <input type="hidden" name="active" value={String(s.is_active)} />
                          <ConfirmButton message={s.is_active ? 'Deactivate this student?' : 'Reactivate this student?'} className="btn btn-ghost btn-xs">
                            {s.is_active ? 'Deactivate' : 'Reactivate'}
                          </ConfirmButton>
                        </form>
                        <form action={deleteStudent}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="admission_no" value={s.admission_no} />
                          <ConfirmButton message="Are you sure you want to permanently delete this student?" className="btn btn-ghost btn-xs !text-red-600">Delete</ConfirmButton>
                        </form>
                        {localAuth && (
                          <details className="basis-full">
                            <summary className="cursor-pointer text-xs font-semibold text-indigo-600">Move class</summary>
                            <form action={moveStudentEnrollment} className="mt-3 flex flex-wrap items-end gap-2">
                              <input type="hidden" name="admission_no" value={s.admission_no} />
                              <div className="field min-w-[150px] flex-1">
                                <label className="label" htmlFor={`move-class-${s.id}`}>Class</label>
                                <select id={`move-class-${s.id}`} name="class_id" required className="select">
                                  <option value="">Select class</option>
                                  {(classes ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name} {c.stream}</option>)}
                                </select>
                              </div>
                              <div className="field min-w-[150px] flex-1">
                                <label className="label" htmlFor={`move-year-${s.id}`}>Academic year</label>
                                <select id={`move-year-${s.id}`} name="academic_year_id" required defaultValue={years?.find((y: any) => y.is_current)?.id ?? ''} className="select">
                                  <option value="">Select year</option>
                                  {(years ?? []).map((y: any) => <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Current)' : ''}</option>)}
                                </select>
                              </div>
                              <button className="btn btn-secondary btn-xs" type="submit">Move enrollment</button>
                            </form>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card-body"><EmptyState icon={Users} title="No students found" description="Try another search, or register a new student using the form above." /></div>
        )}
      </SectionCard>
    </div>
  );
}
