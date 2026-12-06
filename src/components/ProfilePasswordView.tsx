import React, { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { TeacherUser } from '../types/sipena';

interface ProfilePasswordViewProps {
  user: TeacherUser;
  forced?: boolean;
  onUserUpdated: (user: TeacherUser) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ProfilePasswordView: React.FC<ProfilePasswordViewProps> = ({
  user,
  forced = false,
  onUserUpdated,
  onNotify,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ user: TeacherUser; message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onUserUpdated(res.user);
      onNotify('success', res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setError(err.message || 'Gagal mengganti password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={forced ? 'flex min-h-screen items-center justify-center bg-slate-50 p-6' : 'max-w-3xl space-y-6'}>
      <div className={`w-full rounded-xl border border-slate-200 bg-white p-6 ${forced ? 'max-w-md shadow-sm' : ''}`}>
        <div className="flex items-start gap-3.5 border-b border-slate-200 pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0F2547] text-[#E7C873]">
            {forced ? <KeyRound className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {forced ? 'Wajib Ganti Password Login Pertama' : 'Profil Akun & Keamanan Password'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {forced
                ? 'Demi keamanan data nilai SMAS Kristen Amahai, Anda wajib mengganti password sementara sebelum menggunakan SIPENA.'
                : 'Kelola informasi akun dan perbarui password login Anda secara berkala.'}
            </p>
          </div>
        </div>

        {!forced && (
          <div className="mt-5 grid gap-4 border-b border-slate-200 pb-5 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Nama Lengkap</p>
              <p className="mt-0.5 font-semibold text-slate-900">{user.name}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Username</p>
              <p className="mt-0.5 font-mono font-medium text-slate-800">{user.username}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Peran Hak Akses</p>
              <p className="mt-0.5 font-medium text-[#0F2547]">
                {user.role === 'ADMIN'
                  ? 'Administrator'
                  : user.role === 'WALI_KELAS'
                    ? `Wali Kelas (${user.waliKelasNames.join(', ')}) & Guru Mapel`
                    : 'Guru Mata Pelajaran'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Penugasan Mengajar</p>
              <p className="mt-0.5 text-slate-700">
                {user.assignments && user.assignments.length > 0
                  ? `${user.assignments.length} kelas-mata pelajaran`
                  : user.role === 'ADMIN'
                    ? 'Akses Penuh Sekolah'
                    : 'Belum ditetapkan'}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Ubah Password Akun</h3>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Password Saat Ini {forced ? '(Password Sementara dari Admin)' : ''}
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F2547] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Password Baru (min. 6 karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F2547] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Konfirmasi Password Baru
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0F2547] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#0F2547] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#183663] disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : forced ? 'Simpan Password Baru & Lanjutkan' : 'Perbarui Password'}
          </button>
        </form>
      </div>
    </div>
  );
};
