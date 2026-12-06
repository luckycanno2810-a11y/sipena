import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { normalizeClassCode } from '../lib/gradeCalc';
import { Gender, SchoolClass, Student } from '../types/sipena';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminStudentsViewProps {
  classes: SchoolClass[];
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AdminStudentsView: React.FC<AdminStudentsViewProps> = ({
  classes,
  onDataChanged,
  onNotify,
}) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [formName, setFormName] = useState('');
  const [formNis, setFormNis] = useState('');
  const [formGender, setFormGender] = useState<Gender>('L');
  const [formClassId, setFormClassId] = useState(classes[0]?.id || '');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  // Import CSV / Excel paste modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const loadStudents = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ students: Student[] }>('/api/admin/students');
      setStudents(res.students);
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memuat data siswa.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setFormName('');
    setFormNis('');
    setFormGender('L');
    setFormClassId(classFilter !== 'ALL' ? classFilter : classes[0]?.id || '');
    setModalOpen(true);
  };

  const openEdit = (st: Student) => {
    setEditing(st);
    setFormName(st.name);
    setFormNis(st.nis);
    setFormGender(st.gender);
    setFormClassId(st.classId);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const res = await apiFetch<{ message: string }>(`/api/admin/students/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: formName.trim(),
            nis: formNis.trim(),
            gender: formGender,
            classId: formClassId,
          }),
        });
        onNotify('success', res.message);
      } else {
        const res = await apiFetch<{ message: string }>('/api/admin/students', {
          method: 'POST',
          body: JSON.stringify({
            name: formName.trim(),
            nis: formNis.trim() || undefined,
            gender: formGender,
            classId: formClassId,
          }),
        });
        onNotify('success', res.message);
      }
      setModalOpen(false);
      await loadStudents();
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menyimpan data siswa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/students/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.message);
      setDeleteTarget(null);
      await loadStudents();
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menghapus data siswa.');
    } finally {
      setBusyDelete(false);
    }
  };

  const parsedImportRows = useMemo(() => {
    const classNames = new Set(classes.map((c) => normalizeClassCode(c.name)));
    const lines = importText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    return lines
      .map((line) => {
        const delim = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
        const parts = line.split(delim).map((p) => p.trim().replace(/^"|"$/g, ''));
        // Skip header line
        if (parts[0]?.toLowerCase() === 'nama' || parts[0]?.toLowerCase() === 'nama siswa') {
          return null;
        }
        const name = (parts[0] || '').toUpperCase();
        const rawG = (parts[1] || '').toUpperCase();
        const gender = rawG.startsWith('L') ? 'L' : rawG.startsWith('P') ? 'P' : '';
        const className = normalizeClassCode(parts[2] || '');
        const nis = parts[3] || '';
        const valid = Boolean(name && gender && classNames.has(className));
        return { name, gender, className, nis, valid };
      })
      .filter((x): x is { name: string; gender: string; className: string; nis: string; valid: boolean } => x !== null);
  }, [importText, classes]);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleSubmitImport = async () => {
    const validRows = parsedImportRows.filter((r) => r.valid);
    if (validRows.length === 0) {
      onNotify('error', 'Tidak ada baris siswa valid untuk diimpor. Periksa format: Nama, L/P, Kelas.');
      return;
    }
    setImporting(true);
    try {
      const res = await apiFetch<{ insertedCount: number; skippedDuplicate: number; message: string }>(
        '/api/admin/students/import',
        {
          method: 'POST',
          body: JSON.stringify({ students: validRows }),
        }
      );
      onNotify('success', res.message);
      setImportOpen(false);
      setImportText('');
      await loadStudents();
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal mengimpor data siswa.');
    } finally {
      setImporting(false);
    }
  };

  const filtered = students.filter((s) => {
    if (classFilter !== 'ALL' && s.classId !== classFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q);
  });

  const maleCount = filtered.filter((s) => s.gender === 'L').length;
  const femaleCount = filtered.filter((s) => s.gender === 'P').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold text-[#9A7214]">MANAJEMEN DATA SISWA</p>
          <h1 className="mt-0.5 text-lg font-bold text-slate-900">
            Daftar Siswa SMAS Kristen Amahai ({students.length} Siswa Aktif)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Menampilkan {filtered.length} siswa (Laki-laki: {maleCount} · Perempuan: {femaleCount}). Tambah, edit, hapus, atau pindahkan siswa ke kelas lain.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportText('');
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-[#0F2547]" />
            Import Excel / CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Siswa
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setClassFilter('ALL')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              classFilter === 'ALL' ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua ({students.length})
          </button>
          {classes.map((c) => {
            const cnt = students.filter((s) => s.classId === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setClassFilter(c.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  classFilter === c.id ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c.name} ({cnt})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau NIS..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-800"
          />
        </div>
      </div>

      {/* Students Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Memuat daftar siswa...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="w-12 px-4 py-3 text-center">No</th>
                  <th className="px-4 py-3">ID / NIS</th>
                  <th className="px-4 py-3">Nama Siswa</th>
                  <th className="px-4 py-3 text-center">Jenis Kelamin</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      <div>{s.id}</div>
                      <div className="text-[10px] text-slate-400">NIS {s.nis}</div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-4 py-2.5 text-center text-slate-700">
                      {s.gender === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#0F2547]">{s.className}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          title="Edit atau pindahkan kelas"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit / Pindah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          title="Hapus siswa"
                          className="rounded border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit / Move Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit & Pindahkan Kelas Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Nama Lengkap Siswa</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: JOHAN LESIELA"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-[#0F2547] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">NIS (Opsional)</label>
                  <input
                    type="text"
                    value={formNis}
                    onChange={(e) => setFormNis(e.target.value)}
                    placeholder="Otomatis jika kosong"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Jenis Kelamin</label>
                  <select
                    value={formGender}
                    onChange={(e) => setFormGender(e.target.value as Gender)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[#0F2547]" />
                  Kelas {editing ? '(Ubah untuk memindahkan siswa)' : ''}
                </label>
                <select
                  value={formClassId}
                  onChange={(e) => setFormClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Kelas {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Students CSV / Excel Paste Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Import Data Siswa (Excel / CSV)</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Unggah berkas CSV atau tempel baris dari Excel dengan urutan kolom: <strong>Nama Siswa, L/P, Kelas, NIS (opsional)</strong>. Kode kelas seperti <span className="font-mono">X.1</span> otomatis dinormalisasi menjadi <span className="font-mono">X-1</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Unggah File CSV / TSV</label>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={handleImportFile}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Atau Tempel Data Langsung dari Excel (Tab / Koma / Titik Koma)
                </label>
                <textarea
                  rows={5}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={'JOHAN LESIELA, L, X-1, 24250101\nMARIA PATTIWAEL, P, XI-IPA'}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#0F2547] focus:outline-none"
                />
              </div>

              {parsedImportRows.length > 0 && (
                <div className="max-h-44 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-600">
                      <tr className="border-b border-slate-200">
                        <th className="px-3 py-1.5">Nama Siswa</th>
                        <th className="px-3 py-1.5 text-center">L/P</th>
                        <th className="px-3 py-1.5">Kelas</th>
                        <th className="px-3 py-1.5">Status Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedImportRows.slice(0, 30).map((r, i) => (
                        <tr key={i} className={r.valid ? '' : 'bg-red-50/60'}>
                          <td className="px-3 py-1.5 font-medium text-slate-900">{r.name || '-'}</td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.gender || '-'}</td>
                          <td className="px-3 py-1.5 font-mono">{r.className || '-'}</td>
                          <td className="px-3 py-1.5">
                            {r.valid ? (
                              <span className="font-semibold text-emerald-700">Siap Diimpor</span>
                            ) : (
                              <span className="font-semibold text-red-700">Format / Kelas tidak ditemukan</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                <span className="text-xs text-slate-500">
                  Valid: <strong className="font-mono text-emerald-700">{parsedImportRows.filter((r) => r.valid).length}</strong> / {parsedImportRows.length} baris
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImportOpen(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={importing || parsedImportRows.filter((r) => r.valid).length === 0}
                    onClick={handleSubmitImport}
                    className="rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] disabled:opacity-50"
                  >
                    {importing ? 'Mengimpor...' : 'Impor Siswa Sekarang'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Siswa?"
        description={`Anda yakin ingin menghapus ${deleteTarget?.name} dari kelas ${deleteTarget?.className}? Seluruh catatan nilai siswa tersebut pada database akan ikut terhapus.`}
        confirmLabel="Ya, Hapus Siswa"
        variant="danger"
        busy={busyDelete}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
