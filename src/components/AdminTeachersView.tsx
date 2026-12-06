import React, { useEffect, useState } from 'react';
import {
  Copy,
  FileDown,
  KeyRound,
  Pencil,
  Plus,
  Power,
  Printer,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportTeacherAccountsPdf, TeacherAccountPdfEntry } from '../lib/exportDocs';
import { TeacherUser } from '../types/sipena';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminTeachersViewProps {
  kepalaSekolah?: string;
  nipKepalaSekolah?: string;
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface OneTimeCredential extends TeacherAccountPdfEntry {
  id?: string;
}

export const AdminTeachersView: React.FC<AdminTeachersViewProps> = ({
  kepalaSekolah,
  nipKepalaSekolah,
  onDataChanged,
  onNotify,
}) => {
  const [teachers, setTeachers] = useState<TeacherUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Create/Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherUser | null>(null);
  const [formName, setFormName] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formCustomPassword, setFormCustomPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // One-time credential display modal
  const [oneTimeCreds, setOneTimeCreds] = useState<OneTimeCredential[] | null>(null);

  // Confirmation dialogs
  const [deleteTarget, setDeleteTarget] = useState<TeacherUser | null>(null);
  const [resetTarget, setResetTarget] = useState<TeacherUser | null>(null);
  const [bulkMode, setBulkMode] = useState<'UNACTIVATED' | 'ALL' | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadTeachers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ teachers: TeacherUser[] }>('/api/admin/teachers');
      setTeachers(res.teachers);
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memuat daftar akun guru.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeachers();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setFormName('');
    setFormUsername('');
    setFormNotes('');
    setFormCustomPassword('');
    setModalOpen(true);
  };

  const openEdit = (t: TeacherUser) => {
    setEditing(t);
    setFormName(t.name);
    setFormUsername(t.username);
    setFormNotes(t.notes || '');
    setFormCustomPassword('');
    setModalOpen(true);
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const res = await apiFetch<{ message: string }>(`/api/admin/teachers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: formName.trim(),
            username: formUsername.trim().toLowerCase(),
            notes: formNotes.trim(),
          }),
        });
        onNotify('success', res.message);
        setModalOpen(false);
      } else {
        const res = await apiFetch<{
          teacher: TeacherUser;
          temporaryPassword: string;
          credentialMeta?: { subjectsLabel: string; classesLabel: string; waliKelasLabel: string };
          message: string;
        }>('/api/admin/teachers', {
          method: 'POST',
          body: JSON.stringify({
            name: formName.trim(),
            username: formUsername.trim().toLowerCase(),
            notes: formNotes.trim(),
            password: formCustomPassword.trim() || undefined,
          }),
        });
        onNotify('success', res.message);
        setModalOpen(false);
        setOneTimeCreds([
          {
            id: res.teacher.id,
            name: res.teacher.name,
            username: res.teacher.username,
            temporaryPassword: res.temporaryPassword,
            subjectsLabel: res.credentialMeta?.subjectsLabel || 'Belum ditetapkan',
            classesLabel: res.credentialMeta?.classesLabel || '-',
            waliKelasLabel: res.credentialMeta?.waliKelasLabel || '',
          },
        ]);
      }
      await loadTeachers();
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menyimpan data guru.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (t: TeacherUser) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/teachers/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !t.isActive }),
      });
      onNotify('success', res.message);
      await loadTeachers();
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal mengubah status akun.');
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{
        teacher: TeacherUser;
        temporaryPassword: string;
        credentialMeta?: { subjectsLabel: string; classesLabel: string; waliKelasLabel: string };
        message: string;
      }>(`/api/admin/teachers/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify('success', res.message);
      setResetTarget(null);
      setOneTimeCreds([
        {
          id: res.teacher.id,
          name: res.teacher.name,
          username: res.teacher.username,
          temporaryPassword: res.temporaryPassword,
          subjectsLabel: res.credentialMeta?.subjectsLabel || 'Belum ditetapkan',
          classesLabel: res.credentialMeta?.classesLabel || '-',
          waliKelasLabel: res.credentialMeta?.waliKelasLabel || '',
        },
      ]);
      await loadTeachers();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal mereset password.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkGenerate = async () => {
    if (!bulkMode) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{
        credentials: OneTimeCredential[];
        message: string;
      }>('/api/admin/teachers/bulk-generate-passwords', {
        method: 'POST',
        body: JSON.stringify({ onlyUnactivated: bulkMode === 'UNACTIVATED' }),
      });
      const currentMode = bulkMode;
      setBulkMode(null);
      if (res.credentials.length === 0) {
        onNotify('info', 'Semua akun guru sudah pernah login. Gunakan opsi "Reset 4 Digit & Unduh PDF" atau "Download PDF Daftar Guru".');
      } else {
        setOneTimeCreds(res.credentials);
        if (currentMode === 'ALL') {
          exportTeacherAccountsPdf(res.credentials, {
            mode: 'ALL',
            includeCredentials: true,
            kepalaSekolah,
            nipKepalaSekolah,
          });
          onNotify(
            'success',
            `PDF seluruh ${res.credentials.length} akun guru (password awal 4 digit) otomatis diunduh.`
          );
        } else {
          onNotify('success', res.message);
        }
      }
      await loadTeachers();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal membuat password massal.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDownloadAllTeachersDirectoryPdf = () => {
    const teacherAccounts = teachers.filter((t) => t.role !== 'ADMIN');
    if (teacherAccounts.length === 0) {
      onNotify('info', 'Belum ada data akun guru untuk diunduh.');
      return;
    }
    const entries: TeacherAccountPdfEntry[] = teacherAccounts.map((t) => {
      const subjects = Array.from(new Set((t.assignments || []).map((a) => a.subjectName)));
      const classes = Array.from(new Set((t.assignments || []).map((a) => a.className)));
      return {
        name: t.name,
        username: t.username,
        temporaryPassword: !t.isActive
          ? 'Nonaktif'
          : t.mustChangePassword
            ? 'Aktif (Wajib Ganti)'
            : 'Aktif',
        subjectsLabel: subjects.length > 0 ? subjects.join(', ') : 'Belum ditetapkan',
        classesLabel: classes.length > 0 ? classes.join(', ') : '-',
        waliKelasLabel: t.waliKelasNames.join(', '),
      };
    });
    exportTeacherAccountsPdf(entries, {
      mode: 'ALL',
      includeCredentials: false,
      kepalaSekolah,
      nipKepalaSekolah,
    });
    onNotify('success', `PDF daftar seluruh ${entries.length} akun guru berhasil diunduh.`);
  };

  const handleDeleteTeacher = async () => {
    if (!deleteTarget) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/teachers/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.message);
      setDeleteTarget(null);
      await loadTeachers();
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menghapus akun guru.');
    } finally {
      setBusyAction(false);
    }
  };

  const copyCredentialsText = () => {
    if (!oneTimeCreds) return;
    const text = oneTimeCreds
      .map((c) => `${c.name}\tUsername: ${c.username}\tPassword Sementara: ${c.temporaryPassword}`)
      .join('\n');
    navigator.clipboard.writeText(text).then(() => {
      onNotify('success', 'Daftar akun & password sementara berhasil disalin ke clipboard.');
    });
  };

  const filtered = teachers.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.username.toLowerCase().includes(q) ||
      t.waliKelasNames.some((w) => w.toLowerCase().includes(q)) ||
      (t.assignments || []).some((a) => a.subjectName.toLowerCase().includes(q))
    );
  });

  const resetRequestsCount = teachers.filter((t) => t.passwordResetRequested).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold text-[#9A7214]">MANAJEMEN PENGGUNA & AKUN GURU</p>
          <h1 className="mt-0.5 text-lg font-bold text-slate-900">
            Tabel Akun Guru SMAS Kristen Amahai ({teachers.filter((t) => t.role !== 'ADMIN').length} Guru)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Seluruh password disimpan terenkripsi (scrypt hash) dan guru wajib mengganti password pada login pertama.
            {resetRequestsCount > 0 && (
              <span className="ml-2 font-semibold text-amber-700">
                · {resetRequestsCount} permintaan reset password menunggu tindakan
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadAllTeachersDirectoryPdf}
            disabled={loading || teachers.filter((t) => t.role !== 'ADMIN').length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5 text-[#0F2547]" />
            Download PDF Semua Akun
          </button>
          <button
            type="button"
            onClick={() => setBulkMode('UNACTIVATED')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#9A7214]" />
            Password 4 Digit Guru Baru
          </button>
          <button
            type="button"
            onClick={() => setBulkMode('ALL')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5 text-red-700" />
            Reset 4 Digit & Unduh PDF Semua
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Tambah Akun Guru
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama guru, username, kelas, atau mapel..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-[#0F2547] focus:outline-none"
          />
        </div>
      </div>

      {/* Teachers Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Memuat data akun guru...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">Nama Guru</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Role / Wali Kelas</th>
                  <th className="px-4 py-3">Mata Pelajaran & Kelas yang Diajar</th>
                  <th className="px-4 py-3 text-center">Status Akun</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => {
                  // Group assignments by subject name
                  const grouped = new Map<string, string[]>();
                  for (const a of t.assignments || []) {
                    const arr = grouped.get(a.subjectName) || [];
                    arr.push(a.className);
                    grouped.set(a.subjectName, arr);
                  }
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{t.name}</div>
                        {t.notes && <div className="text-[11px] text-slate-500">{t.notes}</div>}
                        {t.passwordResetRequested && (
                          <div className="mt-0.5 text-[11px] font-semibold text-amber-700">
                            Meminta reset password
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{t.username}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#0F2547]">
                          {t.role === 'ADMIN'
                            ? 'Administrator'
                            : t.role === 'WALI_KELAS'
                              ? 'Wali Kelas & Guru'
                              : 'Guru Mapel'}
                        </div>
                        {t.waliKelasNames.length > 0 && (
                          <div className="text-[11px] text-slate-500">
                            Wali: {t.waliKelasNames.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {t.role === 'ADMIN' ? (
                          <span className="text-slate-400">Akses penuh sistem</span>
                        ) : grouped.size === 0 ? (
                          <span className="text-slate-400">Belum ada penugasan</span>
                        ) : (
                          <div className="space-y-0.5">
                            {Array.from(grouped.entries()).map(([subj, clss]) => (
                              <div key={subj}>
                                <strong className="font-medium text-slate-800">{subj}:</strong>{' '}
                                {clss.join(', ')}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className={t.isActive ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                          {t.isActive ? 'Aktif' : 'Nonaktif'}
                        </div>
                        {t.mustChangePassword && t.role !== 'ADMIN' && (
                          <div className="text-[10px] text-slate-400">Wajib ganti password</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            title="Edit akun"
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {t.id !== 'USR-ADMIN' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setResetTarget(t)}
                                title="Reset password"
                                className="rounded border border-slate-200 p-1.5 text-[#9A7214] hover:bg-amber-50"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(t)}
                                title={t.isActive ? 'Nonaktifkan akun' : 'Aktifkan akun'}
                                className={`rounded border border-slate-200 p-1.5 ${
                                  t.isActive ? 'text-emerald-700 hover:bg-emerald-50' : 'text-red-700 hover:bg-red-50'
                                }`}
                              >
                                <Power className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(t)}
                                title="Hapus akun"
                                className="rounded border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Teacher Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Akun Guru' : 'Tambah Akun Guru Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTeacher} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Nama Lengkap & Gelar</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: J. Pattiwael, S.Pd"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2547] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Username {editing ? '' : '(Kosongkan untuk buat otomatis dari nama)'}
                </label>
                <input
                  type="text"
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  placeholder="Contoh: j.pattiwael"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#0F2547] focus:outline-none"
                />
              </div>
              {!editing && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Password Awal 4 Digit (Opsional — kosongkan untuk dibuat otomatis acak)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    value={formCustomPassword}
                    onChange={(e) => setFormCustomPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4 digit angka (mis. 4829) atau biarkan kosong"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tracking-widest focus:border-[#0F2547] focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Catatan Tugas (Opsional)</label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Misal: Pengembangan Diri / BK"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2547] focus:outline-none"
                />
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Time Temporary Credentials Modal with Confidential A4 PDF Export */}
      {oneTimeCreds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Daftar Akun & Password Awal Guru (Rahasia · Tampil Satu Kali)
                </h3>
                <p className="mt-0.5 text-xs text-amber-800">
                  Password tidak pernah disimpan dalam teks biasa di database maupun Google Sheets. Unduh dokumen PDF A4 resmi (semua guru atau per guru) sekarang sebelum menutup jendela ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOneTimeCreds(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[420px] overflow-y-auto p-6">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-3 py-2">Nama Guru</th>
                    <th className="px-3 py-2">Username</th>
                    <th className="px-3 py-2">Password Awal</th>
                    <th className="px-3 py-2">Mapel & Kelas</th>
                    <th className="px-3 py-2 text-right">PDF Per Guru</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {oneTimeCreds.map((c) => (
                    <tr key={c.username}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        <div>{c.name}</div>
                        {c.waliKelasLabel && (
                          <div className="text-[10px] text-[#9A7214]">Wali Kelas: {c.waliKelasLabel}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">{c.username}</td>
                      <td className="px-3 py-2 font-mono font-bold text-[#0F2547] select-all">
                        {c.temporaryPassword}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">
                        <div>{c.subjectsLabel || 'Belum ditetapkan'}</div>
                        <div className="font-mono text-[10px] text-slate-400">{c.classesLabel || '-'}</div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            exportTeacherAccountsPdf([c], {
                              mode: 'SINGLE',
                              kepalaSekolah,
                              nipKepalaSekolah,
                            });
                            onNotify('success', `Kartu PDF akun ${c.name} berhasil diunduh.`);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <FileDown className="h-3 w-3 text-red-700" />
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={copyCredentialsText}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" />
                Salin Teks
              </button>
              <button
                type="button"
                onClick={() => {
                  exportTeacherAccountsPdf(oneTimeCreds, {
                    mode: oneTimeCreds.length === 1 ? 'SINGLE' : 'ALL',
                    kepalaSekolah,
                    nipKepalaSekolah,
                  });
                  onNotify('success', `Dokumen PDF ${oneTimeCreds.length} akun guru (A4) berhasil diunduh.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                <FileDown className="h-3.5 w-3.5" />
                Download PDF {oneTimeCreds.length === 1 ? 'Akun Guru (A4)' : `Semua ${oneTimeCreds.length} Akun (A4)`}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Cetak
              </button>
              <button
                type="button"
                onClick={() => setOneTimeCreds(null)}
                className="rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(resetTarget)}
        title="Reset Password Guru?"
        description={`Password awal baru berupa 4 digit angka acak akan dibuat untuk ${resetTarget?.name} (${resetTarget?.username}). Anda dapat langsung mengunduh kartu PDF A4 setelah reset selesai.`}
        confirmLabel="Reset Password"
        busy={busyAction}
        onConfirm={handleResetPassword}
        onCancel={() => setResetTarget(null)}
      />

      <ConfirmDialog
        open={bulkMode !== null}
        title={
          bulkMode === 'ALL'
            ? 'Reset & Buat PDF untuk Seluruh Akun Guru?'
            : 'Buat Password Awal untuk Guru Belum Login?'
        }
        description={
          bulkMode === 'ALL'
            ? 'Sistem akan membuat password awal 4 digit angka acak yang unik untuk SELURUH akun guru (termasuk yang pernah login) agar Anda dapat mengunduh dokumen PDF A4 lengkap. Guru yang sudah login sebelumnya wajib masuk kembali dengan password baru.'
            : 'Sistem akan menghasilkan password awal 4 digit angka acak yang unik untuk seluruh akun guru yang belum pernah login, lalu menampilkannya untuk diunduh sebagai PDF A4.'
        }
        confirmLabel={bulkMode === 'ALL' ? 'Ya, Reset Semua & Siapkan PDF' : 'Buat Password Sementara'}
        variant={bulkMode === 'ALL' ? 'danger' : 'primary'}
        busy={busyAction}
        onConfirm={handleBulkGenerate}
        onCancel={() => setBulkMode(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Akun Guru?"
        description={`Anda yakin ingin menghapus akun ${deleteTarget?.name} (${deleteTarget?.username})? Mata pelajaran yang diampu guru ini akan berubah menjadi BELUM DITETAPKAN.`}
        confirmLabel="Ya, Hapus Akun"
        variant="danger"
        busy={busyAction}
        onConfirm={handleDeleteTeacher}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
