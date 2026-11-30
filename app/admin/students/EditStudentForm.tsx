'use client';

import { useRouter } from 'next/navigation';
import { Edit } from 'lucide-react';

interface EditStudentFormProps {
  studentId: string;
  fullName: string;
  admissionNo: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  placeOfBirth: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  classes: Array<{ id: string; name: string; stream: string | null }>;
  years: Array<{ id: string; name: string; is_current?: boolean }>;
}

export default function EditStudentForm({
  studentId,
  fullName,
  admissionNo,
  gender,
  dateOfBirth,
  placeOfBirth,
  guardianName,
  guardianPhone,
  classes,
  years,
}: EditStudentFormProps) {
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    fd.append('id', studentId);

    try {
      const res = await fetch('/admin/students/edit', {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || 'Failed to update student');
      }
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update student');
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={(e) => {
          e.preventDefault();
          const el = document.getElementById(`edit-student-${studentId}`);
          if (el) el.classList.toggle('hidden');
        }}
        className="btn btn-ghost btn-xs !text-indigo-600"
        aria-label="Edit student"
      >
        <Edit className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <div id={`edit-student-${studentId}`} className="hidden mt-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
        <h4 className="text-sm font-semibold text-slate-900 mb-3">Edit student details</h4>
        <form onSubmit={handleSubmit} className="space-y-3" id={`edit-form-${studentId}`}>
          <input type="hidden" name="id" value={studentId} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
              <input name="full_name" defaultValue={fullName} required className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission number</label>
              <input name="admission_no" defaultValue={admissionNo ?? ''} className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
              <select name="gender" defaultValue={gender ?? ''} className="select w-full">
                <option value="">Select gender</option>
                <option value="M">Male</option>
                <option value="F">Female</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of birth</label>
              <input name="date_of_birth" type="date" defaultValue={dateOfBirth ?? ''} className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Place of birth</label>
              <input name="place_of_birth" defaultValue={placeOfBirth ?? ''} className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian name</label>
              <input name="guardian_name" defaultValue={guardianName ?? ''} className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian phone</label>
              <input name="guardian_phone" defaultValue={guardianPhone ?? ''} className="input w-full" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select name="class_id" defaultValue="" className="select w-full">
                <option value="">Select class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} {c.stream}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic year</label>
              <select name="academic_year_id" defaultValue="" className="select w-full">
                {years.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Current)' : ''}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button type="button" onClick={(e) => { e.preventDefault(); document.getElementById(`edit-student-${studentId}`)?.classList.add('hidden'); }} className="btn btn-ghost btn-xs">Cancel</button>
            <button type="submit" className="btn btn-primary btn-xs">Save changes</button>
          </div>
        </form>
      </div>
    </div>
  );
}
