import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, User as UserIcon } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { SCHOOL_IDENTITY } from '../lib/gradeCalc';
import { AuthSession } from '../types/sipena';

const SCHOOL_CREST_URL = '/src/assets/images/school_crest_amahai_1796515844724.jpg';
const CAMPUS_BACKDROP_URL = '/src/assets/images/login_campus_backdrop_1796515846621.jpg';

interface LoginPageProps {
  onLoginSuccess: (session: AuthSession) => void;
  sessionMessage?: string | null;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess, sessionMessage }) => {
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [mode, setMode] = useState<'login' | 'setup' | 'forgot'>('login');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run admin setup
  const [adminName, setAdminName] = useState('Administrator SIPENA');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  // Forgot password
  const [forgotUsername, setForgotUsername] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [crestFailed, setCrestFailed] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ needsAdminSetup: boolean }>('/api/auth/setup-status')
      .then((res) => {
        if (!active) return;
        setNeedsAdminSetup(res.needsAdminSetup);
        if (res.needsAdminSetup) {
          setMode('setup');
        }
      })
      .catch(() => {
        // Fallback to login form
      })
      .finally(() => {
        if (active) setCheckingSetup(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const session = await apiFetch<AuthSession>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setAuthToken(session.token);
      onLoginSuccess(session);
    } catch (err: any) {
      setError(err.message || 'Gagal masuk. Periksa kembali username dan password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupPassword.length < 6) {
      setError('Password Administrator minimal 6 karakter.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Konfirmasi password tidak sesuai.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await apiFetch<AuthSession>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ name: adminName.trim(), password: setupPassword }),
      });
      setAuthToken(session.token);
      onLoginSuccess(session);
    } catch (err: any) {
      setError(err.message || 'Gagal mengaktifkan akun Administrator.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!forgotUsername.trim()) {
      setError('Masukkan username akun guru Anda.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/request-reset', {
        method: 'POST',
        body: JSON.stringify({ username: forgotUsername.trim() }),
      });
      setInfo(res.message);
      setForgotUsername('');
    } catch (err: any) {
      setError(err.message || 'Gagal mengirim permintaan reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12 lg:items-stretch">
      {/* Left Institutional Brand Showcase */}
      <div className="relative hidden lg:col-span-7 lg:flex lg:flex-col lg:justify-between overflow-hidden bg-[#0F2547] text-white">
        {!bgFailed && (
          <img
            src={CAMPUS_BACKDROP_URL}
            alt="Lingkungan Kampus SMAS Kristen Amahai"
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09172E]/95 via-[#0F2547]/80 to-[#0F2547]/65" />

        <div className="relative z-10 flex items-center gap-4 px-12 pt-12">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-white p-1 shadow-sm">
            {!crestFailed ? (
              <img
                src={SCHOOL_CREST_URL}
                alt="Lambang SMAS Kristen Amahai"
                referrerPolicy="no-referrer"
                onError={() => setCrestFailed(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <ShieldCheck className="h-7 w-7 text-[#0F2547]" />
            )}
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-[#E7C873]">
              NPSN {SCHOOL_IDENTITY.npsn} · {SCHOOL_IDENTITY.timezoneLabel}
            </p>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              {SCHOOL_IDENTITY.name}
            </h2>
            <p className="text-xs text-slate-300">
              {SCHOOL_IDENTITY.address}, {SCHOOL_IDENTITY.location}
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl px-12 pb-14">
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
            Sistem Informasi Nilai & Leger Digital
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-200">
            Pengelolaan terpadu nilai formatif, sumatif, sumatif akhir semester (SAS), penetapan KKTP mandiri, pemantauan wali kelas, hingga penyusunan leger rapor resmi terhubung Google Sheets.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/15 pt-6 text-sm">
            <div>
              <p className="font-mono text-2xl font-semibold text-[#E7C873] tabular-nums">40 / 40 / 20</p>
              <p className="mt-1 text-xs text-slate-300">Bobot Formatif, Sumatif, SAS</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">6 Kelas</p>
              <p className="mt-1 text-xs text-slate-300">X-1 s.d. XII-IPS (81 Siswa)</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">17 Sheet</p>
              <p className="mt-1 text-xs text-slate-300">Sinkronisasi Google Sheets</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="flex min-h-screen flex-col justify-center px-6 py-12 sm:px-10 lg:col-span-5 lg:px-14 bg-white">
        <div className="mx-auto w-full max-w-md">
          {/* Mobile Header */}
          <div className="mb-8 flex items-center gap-3.5 lg:hidden">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
              {!crestFailed ? (
                <img
                  src={SCHOOL_CREST_URL}
                  alt="Lambang SMAS Kristen Amahai"
                  referrerPolicy="no-referrer"
                  onError={() => setCrestFailed(true)}
                  className="h-full w-full object-contain"
                />
              ) : (
                <ShieldCheck className="h-6 w-6 text-[#0F2547]" />
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-[#9A7214]">SIPENA</p>
              <h2 className="text-base font-bold text-[#0F2547]">SMAS KRISTEN AMAHAI</h2>
            </div>
          </div>

          <div className="mb-6">
            <p className="text-xs font-semibold tracking-wide text-[#9A7214]">
              SIPENA · SMAS KRISTEN AMAHAI
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'setup'
                ? 'Aktivasi Awal Administrator'
                : mode === 'forgot'
                  ? 'Permintaan Reset Password'
                  : 'Masuk ke Akun Anda'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {mode === 'setup'
                ? 'Tetapkan password pertama untuk akun Administrator (username: admin) sebelum mengelola akun guru dan nilai.'
                : mode === 'forgot'
                  ? 'Permintaan reset password dikelola langsung oleh Administrator sekolah demi keamanan data akademik.'
                  : 'Gunakan username dan password pribadi Guru, Wali Kelas, atau Administrator.'}
            </p>
          </div>

          {sessionMessage && (
            <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {sessionMessage}
            </div>
          )}

          {error && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          {info && (
            <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {info}
            </div>
          )}

          {checkingSetup ? (
            <div className="space-y-4 py-6">
              <div className="h-10 w-full rounded-lg bg-slate-100" />
              <div className="h-10 w-full rounded-lg bg-slate-100" />
              <div className="h-10 w-full rounded-lg bg-slate-200" />
            </div>
          ) : mode === 'setup' ? (
            <form onSubmit={handleSetupAdmin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Username Administrator
                </label>
                <input
                  type="text"
                  value="admin"
                  disabled
                  className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-mono text-slate-600"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Nama Administrator
                </label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F2547] focus:outline-none focus:ring-2 focus:ring-[#0F2547]/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Buat Password Administrator (min. 6 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Masukkan password aman"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F2547] focus:outline-none focus:ring-2 focus:ring-[#0F2547]/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Konfirmasi Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="Ulangi password Administrator"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F2547] focus:outline-none focus:ring-2 focus:ring-[#0F2547]/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#183663] disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting ? 'Mengaktifkan...' : 'Aktifkan Administrator & Masuk'}
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('login');
                  }}
                  className="text-sm font-medium text-[#0F2547] hover:underline"
                >
                  Sudah punya akun guru? Masuk di sini
                </button>
              </div>
            </form>
          ) : mode === 'forgot' ? (
            <form onSubmit={handleRequestReset} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Username Akun Guru
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={forgotUsername}
                    onChange={(e) => setForgotUsername(e.target.value)}
                    placeholder="Contoh: l.frans"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#0F2547] focus:outline-none focus:ring-2 focus:ring-[#0F2547]/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#183663] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Mengirim...' : 'Ajukan Reset ke Administrator'}
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setMode('login');
                  }}
                  className="text-sm font-medium text-slate-600 hover:text-[#0F2547] hover:underline"
                >
                  Kembali ke halaman masuk
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-username" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Username
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username (mis. admin atau l.frans)"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#0F2547] focus:outline-none focus:ring-2 focus:ring-[#0F2547]/20"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfo(null);
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-[#0F2547] hover:underline"
                  >
                    Lupa password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password pribadi"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 focus:border-[#0F2547] focus:outline-none focus:ring-2 focus:ring-[#0F2547]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#0F2547] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#183663] disabled:opacity-60"
              >
                {submitting ? 'Memverifikasi...' : 'Masuk ke SIPENA'}
              </button>

              {needsAdminSetup && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('setup');
                    }}
                    className="text-sm font-medium text-[#9A7214] hover:underline"
                  >
                    Aktivasi awal akun Administrator
                  </button>
                </div>
              )}
            </form>
          )}

          <p className="mt-10 border-t border-slate-200 pt-5 text-xs text-slate-500">
            {SCHOOL_IDENTITY.name} (NPSN {SCHOOL_IDENTITY.npsn}) · {SCHOOL_IDENTITY.address}, {SCHOOL_IDENTITY.location}. Akses dilindungi autentikasi terenkripsi dan pemisahan hak akses berbasis peran.
          </p>
        </div>
      </div>
    </div>
  );
};
