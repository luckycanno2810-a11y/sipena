import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  History,
  Link2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Unlock,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  downloadGasCodeGs,
  downloadGasDeploymentGuideMd,
  downloadGasIndexHtml,
} from '../lib/gasBundle';
import {
  createSipenaSpreadsheet,
  getGoogleAccessToken,
  initGoogleWorkspaceAuth,
  signInGoogleSheets,
  signOutGoogleSheets,
  SIPENA_SHEET_NAMES,
  syncSnapshotToGoogleSheets,
  verifySpreadsheetMetadata,
} from '../lib/googleSheets';
import { formatWitDateTime } from '../lib/gradeCalc';
import { AcademicPeriod, ActivityLog, Semester, SheetConfig } from '../types/sipena';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminSettingsSheetsViewProps {
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  sheetConfig: SheetConfig;
  initialSection?: 'PERIODE' | 'SPREADSHEET' | 'LOG';
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export const AdminSettingsSheetsView: React.FC<AdminSettingsSheetsViewProps> = ({
  periods,
  activePeriod,
  sheetConfig,
  initialSection = 'PERIODE',
  onDataChanged,
  onNotify,
}) => {
  const [section, setSection] = useState<'PERIODE' | 'SPREADSHEET' | 'LOG'>(initialSection);

  // Period form
  const [newTahun, setNewTahun] = useState('2026/2027');
  const [newSemester, setNewSemester] = useState<Semester>('Ganjil');
  const [kepalaSekolah, setKepalaSekolah] = useState(activePeriod.kepalaSekolah);
  const [nipKepalaSekolah, setNipKepalaSekolah] = useState(activePeriod.nipKepalaSekolah);

  // Google Sheets OAuth state
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(() => getGoogleAccessToken());
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [manualSheetInput, setManualSheetInput] = useState(sheetConfig.spreadsheetId || '');
  const [syncPeriodId, setSyncPeriodId] = useState(activePeriod.id);
  const [syncing, setSyncing] = useState(false);

  // Explicit user confirmation dialog for Google Sheets mutations (Mandatory)
  const [confirmAction, setConfirmAction] = useState<
    | null
    | { type: 'CREATE_SHEET' }
    | { type: 'SYNC_ALL'; targetId: string; targetTitle: string }
  >(null);

  // Logs
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setKepalaSekolah(activePeriod.kepalaSekolah);
    setNipKepalaSekolah(activePeriod.nipKepalaSekolah);
  }, [activePeriod.id, activePeriod.kepalaSekolah, activePeriod.nipKepalaSekolah]);

  useEffect(() => {
    setManualSheetInput(sheetConfig.spreadsheetId || '');
  }, [sheetConfig.spreadsheetId]);

  useEffect(() => {
    const unsub = initGoogleWorkspaceAuth(
      (user, token) => {
        setGoogleEmail(user.email || user.displayName || 'Akun Google Terhubung');
        setGoogleToken(token);
      },
      () => {
        setGoogleEmail(null);
        setGoogleToken(null);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (section === 'LOG') {
      setLoadingLogs(true);
      apiFetch<{ logs: ActivityLog[] }>('/api/admin/logs?limit=100')
        .then((res) => setLogs(res.logs))
        .catch(() => {})
        .finally(() => setLoadingLogs(false));
    }
  }, [section]);

  const handleAddPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/periods', {
        method: 'POST',
        body: JSON.stringify({
          tahunPelajaran: newTahun.trim(),
          semester: newSemester,
          kepalaSekolah: kepalaSekolah.trim(),
          nipKepalaSekolah: nipKepalaSekolah.trim(),
        }),
      });
      onNotify('success', res.message);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menambah periode.');
    }
  };

  const handleUpdatePeriod = async (id: string, patch: Record<string, any>) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/periods/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      onNotify('success', res.message);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memperbarui periode.');
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningInGoogle(true);
    try {
      const res = await signInGoogleSheets();
      setGoogleEmail(res.user.email || res.user.displayName || 'Akun Google');
      setGoogleToken(res.accessToken);
      onNotify('success', `Berhasil terhubung dengan Google Sheets (${res.user.email || 'Google'}).`);
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal masuk dengan akun Google.');
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleSheets();
    setGoogleEmail(null);
    setGoogleToken(null);
    onNotify('info', 'Koneksi akun Google telah dilepaskan.');
  };

  const handleLinkExistingSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(manualSheetInput);
    if (!id) {
      onNotify('error', 'Masukkan ID atau URL Google Spreadsheet terlebih dahulu.');
      return;
    }
    if (!googleToken) {
      onNotify('error', 'Silakan masuk dengan akun Google terlebih dahulu untuk memverifikasi spreadsheet.');
      return;
    }
    setSyncing(true);
    try {
      const meta = await verifySpreadsheetMetadata(googleToken, id);
      await apiFetch('/api/admin/sheet-config', {
        method: 'PUT',
        body: JSON.stringify({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetTitle: meta.title,
          spreadsheetUrl: meta.spreadsheetUrl,
        }),
      });
      onNotify('success', `Spreadsheet "${meta.title}" berhasil dihubungkan.`);
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memverifikasi spreadsheet.');
    } finally {
      setSyncing(false);
    }
  };

  const executeConfirmedSheetAction = async () => {
    if (!confirmAction || !googleToken) return;
    setSyncing(true);
    try {
      const snapshot = await apiFetch<{ periodLabel: string; sheets: Record<string, any[][]> }>(
        `/api/sheets/snapshot?periodId=${encodeURIComponent(syncPeriodId)}`
      );

      let targetId = '';
      let targetTitle = '';
      let targetUrl = '';

      if (confirmAction.type === 'CREATE_SHEET') {
        const created = await createSipenaSpreadsheet(
          googleToken,
          `SIPENA SMAS Kristen Amahai — ${snapshot.periodLabel}`
        );
        targetId = created.spreadsheetId;
        targetTitle = created.title;
        targetUrl = created.spreadsheetUrl;
      } else {
        targetId = confirmAction.targetId;
        targetTitle = confirmAction.targetTitle;
        targetUrl = sheetConfig.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${targetId}`;
      }

      const result = await syncSnapshotToGoogleSheets(googleToken, targetId, snapshot.sheets);

      await apiFetch('/api/sheets/mark-synced', {
        method: 'POST',
        body: JSON.stringify({
          spreadsheetId: targetId,
          spreadsheetTitle: targetTitle,
          spreadsheetUrl: targetUrl,
        }),
      });

      setConfirmAction(null);
      onNotify(
        'success',
        `Sinkronisasi berhasil! ${result.sheetCount} sheet (${result.updatedCells} sel) diperbarui di Google Sheets.`
      );
      onDataChanged();
    } catch (err: any) {
      onNotify('error', err.message || 'Sinkronisasi ke Google Sheets gagal.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const backup = await apiFetch<any>('/api/admin/backup');
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SIPENA_BACKUP_SMAS_KRISTEN_AMAHAI_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Salinan backup database berhasil diunduh.');
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal mengunduh backup database.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold text-[#9A7214]">PENGATURAN SISTEM & DATABASE</p>
          <h1 className="mt-0.5 text-lg font-bold text-slate-900">
            Tahun Pelajaran, Google Sheets & Log Aktivitas
          </h1>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          {(
            [
              ['PERIODE', 'Tahun & Semester'],
              ['SPREADSHEET', 'Google Spreadsheet'],
              ['LOG', 'Backup & Log Aktivitas'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                section === key ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: ACADEMIC PERIODS */}
      {section === 'PERIODE' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Daftar Tahun Pelajaran & Semester</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Nilai disimpan terpisah berdasarkan tahun pelajaran dan semester agar arsip tahun sebelumnya tetap terjaga.
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {periods.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {p.tahunPelajaran} — Semester {p.semester}
                        </span>
                        {p.isActive && (
                          <span className="text-xs font-semibold text-[#9A7214]">· Periode Aktif</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Penginputan Nilai:{' '}
                        <strong className={p.statusPenginputan === 'DIBUKA' ? 'text-emerald-700' : 'text-red-700'}>
                          {p.statusPenginputan}
                        </strong>
                        <span className="mx-2 text-slate-300">·</span>
                        KKTP:{' '}
                        <strong className={p.kktpLocked ? 'text-amber-700' : 'text-slate-700'}>
                          {p.kktpLocked ? 'Dikunci' : 'Terbuka untuk Guru'}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!p.isActive && (
                        <button
                          type="button"
                          onClick={() => handleUpdatePeriod(p.id, { isActive: true })}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Jadikan Aktif
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdatePeriod(p.id, {
                            statusPenginputan: p.statusPenginputan === 'DIBUKA' ? 'DITUTUP' : 'DIBUKA',
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                          p.statusPenginputan === 'DIBUKA'
                            ? 'bg-red-600 hover:bg-red-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {p.statusPenginputan === 'DIBUKA' ? (
                          <>
                            <Lock className="h-3 w-3" /> Tutup Penginputan
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3 w-3" /> Buka Penginputan
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdatePeriod(p.id, { kktpLocked: !p.kktpLocked })}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {p.kktpLocked ? 'Buka Kunci KKTP' : 'Kunci KKTP'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Penandatangan Dokumen */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Identitas Kepala Sekolah untuk Cetak Leger ({activePeriod.tahunPelajaran} {activePeriod.semester})
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Nama Kepala Sekolah</label>
                  <input
                    type="text"
                    value={kepalaSekolah}
                    onChange={(e) => setKepalaSekolah(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">NIP Kepala Sekolah</label>
                  <input
                    type="text"
                    value={nipKepalaSekolah}
                    onChange={(e) => setNipKepalaSekolah(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdatePeriod(activePeriod.id, {
                      kepalaSekolah: kepalaSekolah.trim(),
                      nipKepalaSekolah: nipKepalaSekolah.trim(),
                    })
                  }
                  className="rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
                >
                  Simpan Identitas Kepala Sekolah
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
            <h3 className="text-sm font-semibold text-slate-900">Buat Periode Baru</h3>
            <p className="mt-1 text-xs text-slate-500">
              Tambahkan tahun pelajaran atau semester baru tanpa menghapus data sebelumnya.
            </p>
            <form onSubmit={handleAddPeriod} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tahun Pelajaran</label>
                <input
                  type="text"
                  required
                  value={newTahun}
                  onChange={(e) => setNewTahun(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Semester</label>
                <select
                  value={newSemester}
                  onChange={(e) => setNewSemester(e.target.value as Semester)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Tahun & Semester
              </button>
            </form>
          </div>
        </div>
      )}

      {/* SECTION 2: GOOGLE SPREADSHEET INTEGRATION */}
      {section === 'SPREADSHEET' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            {/* Step 1: Google Sign-In */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-semibold text-slate-900">
                1. Koneksi Akun Google Sheets
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Masuk dengan akun Google sekolah/administrator untuk membuat atau memperbarui database 17 sheet pada Google Spreadsheet. Token akses disimpan aman di memori sesi (tidak disimpan di localStorage).
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3.5">
                {googleToken ? (
                  <>
                    <div className="flex items-center gap-2.5 text-sm">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      <div>
                        <p className="font-semibold text-slate-900">Terhubung ke Google Sheets</p>
                        <p className="text-xs text-slate-600">{googleEmail}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleGoogleSignOut}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Putuskan Koneksi
                    </button>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                    <span className="text-xs text-slate-600">
                      Belum terhubung ke akun Google untuk sinkronisasi Spreadsheet.
                    </span>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={signingInGoogle}
                      className="gsi-material-button"
                    >
                      <div className="gsi-material-button-content-wrapper">
                        <div className="gsi-material-button-icon">
                          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                            <path fill="none" d="M0 0h48v48H0z" />
                          </svg>
                        </div>
                        <span className="gsi-material-button-contents">
                          {signingInGoogle ? 'Menghubungkan...' : 'Sign in with Google'}
                        </span>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Create or Link Spreadsheet & Sync */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  2. Konfigurasi & Sinkronisasi Google Spreadsheet
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Buat spreadsheet baru secara otomatis lengkap dengan 17 tab SIPENA, atau hubungkan ID Spreadsheet yang sudah ada.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Periode Nilai yang Disinkronkan
                </label>
                <select
                  value={syncPeriodId}
                  onChange={(e) => setSyncPeriodId(e.target.value)}
                  className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.tahunPelajaran} — Semester {p.semester}
                    </option>
                  ))}
                </select>
              </div>

              {sheetConfig.spreadsheetId && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-emerald-900">
                        Spreadsheet Terhubung: {sheetConfig.spreadsheetTitle || sheetConfig.spreadsheetId}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-emerald-800 break-all">
                        ID: {sheetConfig.spreadsheetId}
                      </p>
                      {sheetConfig.lastSyncedAt && (
                        <p className="mt-1 text-emerald-700">
                          Terakhir disinkronkan: {formatWitDateTime(sheetConfig.lastSyncedAt)}
                        </p>
                      )}
                    </div>
                  </div>
                  {sheetConfig.spreadsheetUrl && (
                    <div className="mt-2 font-mono text-[11px] text-slate-700 break-all select-all">
                      {sheetConfig.spreadsheetUrl}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!googleToken || syncing}
                  onClick={() => setConfirmAction({ type: 'CREATE_SHEET' })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Buat Spreadsheet SIPENA Baru
                </button>

                {sheetConfig.spreadsheetId && (
                  <button
                    type="button"
                    disabled={!googleToken || syncing}
                    onClick={() =>
                      setConfirmAction({
                        type: 'SYNC_ALL',
                        targetId: sheetConfig.spreadsheetId,
                        targetTitle: sheetConfig.spreadsheetTitle || sheetConfig.spreadsheetId,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    {syncing ? 'Menyinkronkan...' : 'Sinkronkan 17 Sheet Sekarang'}
                  </button>
                )}
              </div>

              <form onSubmit={handleLinkExistingSheet} className="border-t border-slate-200 pt-4">
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Atau Hubungkan Spreadsheet yang Sudah Ada (Tempel ID atau URL)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualSheetInput}
                    onChange={(e) => setManualSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/... atau Spreadsheet ID"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!googleToken || syncing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Hubungkan
                  </button>
                </div>
              </form>
            </div>

            {/* Step 3: Downloadable Google Apps Script Bundle */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-[#0F2547]" />
                <h2 className="text-base font-semibold text-slate-900">
                  3. Paket Google Apps Script (Opsional untuk Hosting GAS)
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Unduh berkas backend <span className="font-mono">Code.gs</span> (dengan LockService, hash SHA-256 + salt, dan 17 sheet otomatis), antarmuka <span className="font-mono">Index.html</span>, serta panduan pemasangan Web App pada Google Spreadsheet sekolah.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    downloadGasCodeGs();
                    onNotify('success', 'Berkas Code.gs berhasil diunduh.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-[#0F2547]" />
                  Unduh Code.gs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadGasIndexHtml();
                    onNotify('success', 'Berkas Index.html berhasil diunduh.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Code2 className="h-3.5 w-3.5 text-[#9A7214]" />
                  Unduh Index.html
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadGasDeploymentGuideMd();
                    onNotify('success', 'Panduan Deployment Google Apps Script berhasil diunduh.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-700" />
                  Panduan Deploy GAS
                </button>
              </div>
            </div>
          </div>

          {/* 17-Sheet Structure Reference */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Struktur 17 Sheet Database SIPENA
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Setiap catatan menggunakan ID unik (ID Siswa, ID Guru, ID Mapel). Password biasa tidak pernah ditulis ke spreadsheet.
            </p>
            <ol className="mt-4 divide-y divide-slate-100 text-xs">
              {SIPENA_SHEET_NAMES.map((name, idx) => {
                const descMap: Record<string, string> = {
                  USERS: 'Referensi auth terenkripsi',
                  GURU: '21 guru & penugasan',
                  SISWA: '81 siswa aktif',
                  KELAS: '6 rombongan belajar',
                  MAPEL: '19 mata pelajaran',
                  PENUGASAN_GURU: 'Pembagian guru × kelas',
                  WALI_KELAS: 'Wali kelas tiap rombel',
                  TAHUN_PELAJARAN: 'Daftar tahun pelajaran',
                  SEMESTER: 'Semester & status buka/tutup',
                  NILAI_FORMATIF: 'F1–F8 & rata-rata',
                  NILAI_SUMATIF: 'S1–S6 & rata-rata',
                  NILAI_SAS: 'Sumatif Akhir Semester',
                  KKTP: 'Batas tuntas & predikat',
                  NILAI_AKHIR: 'Hasil bobot 40/40/20',
                  LEGER: 'Rekap leger per siswa',
                  LOG_AKTIVITAS: 'Audit perubahan data',
                  PENGATURAN: 'Identitas sekolah & WIT',
                };
                return (
                  <li key={name} className="flex items-center justify-between py-1.5">
                    <span className="font-mono font-semibold text-[#0F2547]">
                      {String(idx + 1).padStart(2, '0')}. {name}
                    </span>
                    <span className="text-slate-500">{descMap[name] || 'Data SIPENA'}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {/* SECTION 3: BACKUP & ACTIVITY LOGS */}
      {section === 'LOG' && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F2547]/10 text-[#0F2547]">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Backup Database Lengkap (JSON)</h2>
                <p className="text-xs text-slate-500">
                  Unduh cadangan seluruh data siswa, guru, pembagian mapel, nilai, KKTP, dan periode secara berkala.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh Backup Data
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4">
              <History className="h-4 w-4 text-[#0F2547]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Riwayat Perubahan & Log Aktivitas (LOG_AKTIVITAS)
              </h2>
            </div>
            {loadingLogs ? (
              <div className="p-8 text-center text-xs text-slate-500">Memuat riwayat aktivitas...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-3">Waktu</th>
                      <th className="px-4 py-3">Pengguna</th>
                      <th className="px-4 py-3">Aktivitas</th>
                      <th className="px-4 py-3">Data yang Diubah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatWitDateTime(l.createdAt + (l.createdAt.endsWith('Z') ? '' : 'Z'))}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {l.userName}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[#0F2547]">
                          {l.activity}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{l.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog for Google Sheets Mutations */}
      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'CREATE_SHEET'
            ? 'Buat & Isi Google Spreadsheet SIPENA Baru?'
            : 'Perbarui Data pada Google Spreadsheet?'
        }
        description={
          confirmAction?.type === 'CREATE_SHEET'
            ? 'Tindakan ini akan membuat file Google Spreadsheet baru di akun Google Anda dan menuliskan seluruh data SIPENA ke dalam 17 sheet terstruktur.'
            : `Tindakan ini akan menimpa dan memperbarui 17 sheet data pada Google Spreadsheet "${confirmAction?.type === 'SYNC_ALL' ? confirmAction.targetTitle : ''}" sesuai data SIPENA terkini.`
        }
        details={[
          `17 Sheet: ${SIPENA_SHEET_NAMES.join(', ')}.`,
          'Password teks biasa tidak pernah ditulis ke Google Sheets. Pastikan periode semester sudah sesuai.',
        ]}
        confirmLabel={confirmAction?.type === 'CREATE_SHEET' ? 'Ya, Buat & Sinkronkan' : 'Ya, Perbarui Spreadsheet'}
        busy={syncing}
        onConfirm={executeConfirmedSheetAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
