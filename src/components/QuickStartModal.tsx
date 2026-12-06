import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Calculator,
  CheckCircle2,
  ClipboardList,
  History,
  X,
} from 'lucide-react';
import { TeacherUser } from '../types/sipena';

interface QuickStartModalProps {
  open: boolean;
  user: TeacherUser;
  isFirstTime: boolean;
  onClose: (markAsSeen: boolean) => void;
  onNavigateToInput?: () => void;
}

interface GuideStep {
  id: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  points: Array<{ label: string; detail: string }>;
  tip: string;
}

export const QuickStartModal: React.FC<QuickStartModalProps> = ({
  open,
  user,
  isFirstTime,
  onClose,
  onNavigateToInput,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setStepIdx(0);
    }
  }, [open]);

  if (!open) return null;

  const isWaliKelas = user.waliKelasIds.length > 0;
  const firstAssignment = user.assignments?.[0];

  const steps: GuideStep[] = [
    {
      id: 1,
      shortTitle: 'Pilih Kelas & Mapel',
      title: '1. Pilih Mata Pelajaran dan Kelas yang Diampu',
      subtitle:
        'SIPENA otomatis menampilkan hanya mata pelajaran dan kelas yang menjadi tanggung jawab Anda.',
      icon: BookOpenCheck,
      points: [
        {
          label: 'Tahun Pelajaran & Semester',
          detail:
            'Pastikan pilihan Tahun Pelajaran dan Semester di pojok kanan atas sudah sesuai sebelum mulai mengisi nilai.',
        },
        {
          label: 'Buka Menu Input Nilai',
          detail: firstAssignment
            ? `Klik menu "Input Nilai" di bilah kiri atau langsung pilih ${firstAssignment.subjectName} (${firstAssignment.className}) dari Dashboard.`
            : 'Klik menu "Input Nilai" di bilah kiri lalu pilih kombinasi Kelas dan Mata Pelajaran dari daftar.',
        },
        {
          label: 'Hak Akses Terisolasi',
          detail:
            'Nilai mata pelajaran guru lain tidak dapat diakses atau diubah, sehingga data setiap guru tetap aman.',
        },
      ],
      tip: 'Jika status periode bertanda "Ditutup", tabel nilai beralih ke mode baca saja hingga dibuka kembali oleh Administrator.',
    },
    {
      id: 2,
      shortTitle: 'Input Nilai Cepat',
      title: '2. Penginputan Formatif, Sumatif, dan SAS',
      subtitle:
        'Tabel nilai dirancang menyerupai lembar kerja agar proses input berjalan cepat dan bebas kesalahan.',
      icon: ClipboardList,
      points: [
        {
          label: 'Tiga Komponen Penilaian',
          detail:
            'Isi nilai Formatif (F1–F8), Sumatif (S1–S6), dan SAS dengan rentang angka 0 sampai 100. Gunakan tab filter kolom agar layar lebih ringkas.',
        },
        {
          label: 'Navigasi Keyboard & Tempel dari Excel',
          detail:
            'Gunakan tombol Tab, Enter, Panah Atas/Bawah untuk berpindah sel, atau salin langsung kolom nilai dari Microsoft Excel lalu tempel (Ctrl+V) ke sel awal.',
        },
        {
          label: 'Simpan Otomatis & Sinkronisasi Langsung',
          detail:
            'Saat opsi "Simpan Otomatis" aktif, setiap nilai valid tersimpan ke database dalam 1,5 detik dan langsung terbaca secara real-time oleh Wali Kelas.',
        },
      ],
      tip: 'Nilai yang sengaja dibiarkan kosong tidak akan dihitung sebagai nol (0), melainkan diabaikan dari pembagi rata-rata.',
    },
    {
      id: 3,
      shortTitle: 'Rumus & KKTP',
      title: '3. Rumus Nilai Rapor dan Pengaturan KKTP',
      subtitle:
        'Nilai Akhir, Predikat, dan Status Ketuntasan dihitung otomatis oleh sistem tanpa perlu rumus manual.',
      icon: Calculator,
      points: [
        {
          label: 'Formula Bobot 40 / 40 / 20',
          detail:
            'Nilai Akhir = (Rata-rata Formatif × 40%) + (Rata-rata Sumatif × 40%) + (Nilai SAS × 20%) dengan presisi penuh pada perhitungan antara.',
        },
        {
          label: 'Status Belum Lengkap',
          detail:
            'Nilai Akhir dan ketuntasan baru terbit apabila siswa memiliki minimal 1 nilai Formatif, 1 nilai Sumatif, dan 1 nilai SAS.',
        },
        {
          label: 'Atur KKTP Mata Pelajaran',
          detail:
            'Buka menu "Pengaturan KKTP" untuk menyesuaikan batas ketuntasan dan rentang predikat. Perubahan KKTP tidak mengubah nilai mentah siswa.',
        },
      ],
      tip: 'Aktifkan centang "Pembulatan Rapor" di tabel nilai jika Anda ingin melihat atau mencetak Nilai Akhir dalam bilangan bulat.',
    },
    {
      id: 4,
      shortTitle: 'Riwayat & Ekspor',
      title: '4. Audit Perubahan Nilai, Pemulihan, dan Unduh Laporan',
      subtitle:
        'Setiap perubahan angka terekam dalam riwayat audit lengkap sehingga kesalahan ketik dapat dibatalkan kapan saja.',
      icon: History,
      points: [
        {
          label: 'Riwayat Nilai & Pemulihan 1-Klik',
          detail:
            'Klik tombol "Riwayat Nilai" di atas tabel (atau ikon jam di baris nama siswa) untuk melihat angka sebelum dan sesudah diubah, lalu tekan "Pulihkan" jika keliru.',
        },
        {
          label: 'Ekspor Excel, PDF & Cetak Resmi',
          detail:
            'Pilih kategori dokumen (Nilai Rapor, Formatif, Sumatif, atau SAS), lalu klik tombol Excel, PDF, atau Cetak dengan kop resmi SMAS Kristen Amahai.',
        },
        ...(isWaliKelas
          ? [
              {
                label: `Pemantauan Wali Kelas (${user.waliKelasNames.join(', ')})`,
                detail:
                  'Buka "Dashboard Wali Kelas" dan "Leger Nilai" untuk memantau kelengkapan seluruh mapel kelas perwalian Anda secara langsung dan mengunduh leger resmi.',
              },
            ]
          : [
              {
                label: 'Buka Panduan Kapan Saja',
                detail:
                  'Anda selalu dapat membuka kembali panduan ini melalui tombol "Panduan Cepat" di bagian bawah bilah navigasi kiri.',
              },
            ]),
      ],
      tip: 'Semua waktu pencatatan riwayat perubahan nilai menggunakan zona waktu lokal WIT (Asia/Jayapura).',
    },
  ];

  const current = steps[stepIdx];
  const StepIcon = current.icon;
  const isLastStep = stepIdx === steps.length - 1;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quickstart-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Top Navy Header */}
        <div className="bg-[#0F2547] px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#E7C873]">
                PANDUAN CEPAT · SIPENA SMAS KRISTEN AMAHAI
              </p>
              <h2 id="quickstart-title" className="mt-1 font-display text-lg font-bold text-white">
                {isFirstTime ? `Selamat Datang, ${user.name}` : 'Alur Penginputan Nilai Akademik'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">
                {isFirstTime
                  ? 'Ikuti 4 langkah singkat berikut untuk mulai mengolah nilai siswa dengan cepat dan aman.'
                  : 'Ringkasan fitur utama input nilai, KKTP, riwayat audit, dan ekspor laporan.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onClose(true)}
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Tutup panduan"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Stepper Tabs */}
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {steps.map((s, idx) => {
              const active = idx === stepIdx;
              const completed = idx < stepIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStepIdx(idx)}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#E7C873] bg-white/15 text-white'
                      : completed
                        ? 'border-white/15 bg-white/8 text-slate-200 hover:bg-white/12'
                        : 'border-white/10 bg-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                      active
                        ? 'bg-[#E7C873] text-[#0F2547]'
                        : completed
                          ? 'bg-emerald-400/20 text-emerald-300'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : s.id}
                  </span>
                  <span className="truncate">{s.shortTitle}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F2547]/8 text-[#0F2547]">
              <StepIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{current.title}</h3>
              <p className="mt-0.5 text-sm text-slate-600">{current.subtitle}</p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {current.points.map((pt, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
              >
                <p className="text-xs font-bold text-[#0F2547]">{pt.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{pt.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-[#E7C873]/60 bg-[#FBF5E2]/70 px-4 py-3 text-xs text-slate-800">
            <span className="font-bold text-[#9A7214]">Catatan Penting: </span>
            {current.tip}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={() => onClose(true)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            {isFirstTime ? 'Lewati Panduan' : 'Tutup'}
          </button>

          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Sebelumnya
              </button>
            )}

            {!isLastStep ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                Berikutnya
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose(true);
                  if (onNavigateToInput) onNavigateToInput();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#E7C873]" />
                {onNavigateToInput ? 'Mengerti & Mulai Input Nilai' : 'Selesai & Mengerti'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
