import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SchoolClass, Subject, SubjectAssignment, TeacherUser } from '../types/sipena';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminCurriculumViewProps {
  classes: SchoolClass[];
  subjects: Subject[];
  assignments: SubjectAssignment[];
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AdminCurriculumView: React.FC<AdminCurriculumViewProps> = ({
  classes,
  subjects,
  assignments,
  onDataChanged,
  onNotify,
}) => {
  const [tab, setTab] = useState<'PEMBAGIAN' | 'KELAS' | 'MAPEL'>('PEMBAGIAN');
  const [teachers, setTeachers] = useState<TeacherUser[]>([]);
  const [classFilter, setClassFilter] = useState('ALL');
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);

  // Add class form
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState(10);
  const [newClassTrack, setNewClassTrack] = useState<'UMUM' | 'IPA' | 'IPS'>('UMUM');

  // Add subject form
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');
  const [newSubjectCategory, setNewSubjectCategory] = useState<'WAJIB' | 'PEMINATAN'>('PEMINATAN');
  const [newSubjectClasses, setNewSubjectClasses] = useState<string[]>(classes.map((c) => c.id));

  const [deleteClassTarget, setDeleteClassTarget] = useState<SchoolClass | null>(null);
  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<Subject | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ teachers: TeacherUser[] }>('/api/admin/teachers')
      .then((res) => setTeachers(res.teachers.filter((t) => t.role !== 'ADMIN' && t.isActive)))
      .catch(() => {});
  }, []);

  const handleAssignTeacher = async (subjectId: string, classId: string, teacherId: string) => {
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/assignments', {
        method: 'PUT',
        body: JSON.stringify({ subjectId, classId, teacherId: teacherId || null }),
      });
      onNotify('success', res.message);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memperbarui pembagian guru.');
    }
  };

  const handleUpdateWaliKelas = async (cls: SchoolClass, waliKelasUserId: string) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/classes/${cls.id}`, {
        method: 'PUT',
        body: JSON.stringify({ waliKelasUserId: waliKelasUserId || null }),
      });
      onNotify('success', res.message);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memperbarui wali kelas.');
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: newClassName.trim().toUpperCase(),
          gradeLevel: newClassGrade,
          track: newClassTrack,
        }),
      });
      onNotify('success', res.message);
      setNewClassName('');
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menambah kelas.');
    }
  };

  const handleDeleteClass = async () => {
    if (!deleteClassTarget) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/classes/${deleteClassTarget.id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.message);
      setDeleteClassTarget(null);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menghapus kelas.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: newSubjectName.trim().toUpperCase(),
          code: newSubjectCode.trim().toUpperCase() || undefined,
          category: newSubjectCategory,
          classIds: newSubjectClasses,
        }),
      });
      onNotify('success', res.message);
      setNewSubjectName('');
      setNewSubjectCode('');
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menambahkan mata pelajaran.');
    }
  };

  const handleToggleSubjectClass = async (subj: Subject, classId: string) => {
    const currentClassIds = assignments
      .filter((a) => a.subjectId === subj.id)
      .map((a) => a.classId);
    const nextClassIds = currentClassIds.includes(classId)
      ? currentClassIds.filter((c) => c !== classId)
      : [...currentClassIds, classId];

    try {
      await apiFetch(`/api/admin/subjects/${subj.id}`, {
        method: 'PUT',
        body: JSON.stringify({ classIds: nextClassIds }),
      });
      onNotify('success', `Pembagian kelas untuk ${subj.name} diperbarui.`);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memperbarui kelas mata pelajaran.');
    }
  };

  const handleDeleteSubject = async () => {
    if (!deleteSubjectTarget) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/subjects/${deleteSubjectTarget.id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.message);
      setDeleteSubjectTarget(null);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menghapus mata pelajaran.');
    } finally {
      setBusy(false);
    }
  };

  const unassignedCount = assignments.filter((a) => !a.teacherId).length;
  const filteredAssignments = assignments.filter((a) => {
    if (classFilter !== 'ALL' && a.classId !== classFilter) return false;
    if (onlyUnassigned && a.teacherId) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold text-[#9A7214]">KURIKULUM, KELAS & PENUGASAN</p>
          <h1 className="mt-0.5 text-lg font-bold text-slate-900">
            Kelola Kelas, Wali Kelas, Mata Pelajaran & Pembagian Guru
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {classes.length} kelas · {subjects.length} mata pelajaran ·{' '}
            <span className={unassignedCount > 0 ? 'font-semibold text-amber-700' : 'text-emerald-700'}>
              {unassignedCount} penugasan berstatus BELUM DITETAPKAN
            </span>
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          {(
            [
              ['PEMBAGIAN', 'Pembagian Guru'],
              ['KELAS', 'Kelas & Wali Kelas'],
              ['MAPEL', 'Mata Pelajaran'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === key ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'PEMBAGIAN' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">Semua Kelas ({assignments.length} penugasan)</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.name}
                  </option>
                ))}
              </select>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={onlyUnassigned}
                  onChange={(e) => setOnlyUnassigned(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                />
                Hanya tampilkan BELUM DITETAPKAN ({unassignedCount})
              </label>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Mata Pelajaran</th>
                    <th className="px-4 py-3">Kelompok</th>
                    <th className="px-4 py-3">Guru Pengampu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssignments.map((a) => (
                    <tr key={a.id} className={!a.teacherId ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2547]">{a.className}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{a.subjectName}</td>
                      <td className="px-4 py-2.5 text-slate-500">{a.subjectCategory}</td>
                      <td className="px-4 py-2.5">
                        <select
                          aria-label={`Guru ${a.subjectName} ${a.className}`}
                          value={a.teacherId || ''}
                          onChange={(e) => handleAssignTeacher(a.subjectId, a.classId, e.target.value)}
                          className={`w-full max-w-xs rounded-lg border px-3 py-1.5 text-xs font-medium ${
                            !a.teacherId
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        >
                          <option value="">— BELUM DITETAPKAN —</option>
                          {teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'KELAS' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">Daftar Kelas & Penugasan Wali Kelas</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Wali kelas XII-IPA dan XII-IPS dapat diatur secara terpisah kapan saja sesuai kebutuhan sekolah.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Tingkat / Jurusan</th>
                    <th className="px-4 py-3">Wali Kelas</th>
                    <th className="px-4 py-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classes.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-sm font-bold text-[#0F2547]">{c.name}</td>
                      <td className="px-4 py-3 text-slate-600">
                        Kelas {c.gradeLevel} · {c.track}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Wali kelas ${c.name}`}
                          value={c.waliKelasUserId || ''}
                          onChange={(e) => handleUpdateWaliKelas(c, e.target.value)}
                          className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                        >
                          <option value="">— Belum Ditetapkan —</option>
                          {teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteClassTarget(c)}
                          className="rounded border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                          title="Hapus kelas"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
            <h3 className="text-sm font-semibold text-slate-900">Tambah Kelas Baru</h3>
            <form onSubmit={handleAddClass} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Nama Kelas</label>
                <input
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="Contoh: X-3"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Tingkat</label>
                  <select
                    value={newClassGrade}
                    onChange={(e) => setNewClassGrade(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value={10}>Kelas X (10)</option>
                    <option value={11}>Kelas XI (11)</option>
                    <option value={12}>Kelas XII (12)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Peminatan</label>
                  <select
                    value={newClassTrack}
                    onChange={(e) => setNewClassTrack(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="UMUM">UMUM</option>
                    <option value="IPA">IPA</option>
                    <option value="IPS">IPS</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Kelas
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'MAPEL' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">Matriks Mata Pelajaran & Kelas Berlaku</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Centang kelas yang mengampu setiap mata pelajaran.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3">Mata Pelajaran</th>
                    {classes.map((c) => (
                      <th key={c.id} className="px-2 py-3 text-center font-mono">
                        {c.name}
                      </th>
                    ))}
                    <th className="px-3 py-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjects.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{s.name}</div>
                        <div className="text-[10px] text-slate-400">{s.category}</div>
                      </td>
                      {classes.map((c) => {
                        const checked = assignments.some((a) => a.subjectId === s.id && a.classId === c.id);
                        return (
                          <td key={c.id} className="px-2 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleSubjectClass(s, c.id)}
                              className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                              aria-label={`${s.name} di kelas ${c.name}`}
                            />
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteSubjectTarget(s)}
                          className="rounded border border-slate-200 p-1 text-red-600 hover:bg-red-50"
                          title="Hapus mata pelajaran"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
            <h3 className="text-sm font-semibold text-slate-900">Tambah Mata Pelajaran Baru</h3>
            <form onSubmit={handleAddSubject} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Nama Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="Contoh: PRAKARYA"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Kode Singkat</label>
                  <input
                    type="text"
                    value={newSubjectCode}
                    onChange={(e) => setNewSubjectCode(e.target.value)}
                    placeholder="PRK"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Kategori</label>
                  <select
                    value={newSubjectCategory}
                    onChange={(e) => setNewSubjectCategory(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="WAJIB">WAJIB</option>
                    <option value="PEMINATAN">PEMINATAN</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Berlaku di Kelas</label>
                <div className="grid grid-cols-3 gap-2">
                  {classes.map((c) => {
                    const checked = newSubjectClasses.includes(c.id);
                    return (
                      <label key={c.id} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewSubjectClasses((prev) =>
                              checked ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-[#0F2547]"
                        />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Mata Pelajaran
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteClassTarget)}
        title="Hapus Kelas?"
        description={`Yakin menghapus kelas ${deleteClassTarget?.name}? Kelas hanya dapat dihapus jika sudah tidak memiliki siswa aktif.`}
        confirmLabel="Hapus Kelas"
        variant="danger"
        busy={busy}
        onConfirm={handleDeleteClass}
        onCancel={() => setDeleteClassTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteSubjectTarget)}
        title="Hapus Mata Pelajaran?"
        description={`Yakin menghapus mata pelajaran ${deleteSubjectTarget?.name}? Seluruh penugasan dan nilai pada mata pelajaran ini akan ikut terhapus.`}
        confirmLabel="Hapus Mapel"
        variant="danger"
        busy={busy}
        onConfirm={handleDeleteSubject}
        onCancel={() => setDeleteSubjectTarget(null)}
      />
    </div>
  );
};
