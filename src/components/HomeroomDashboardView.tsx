import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  FileSpreadsheet,
  FileText,
  Printer,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  exportIndividualLegerToExcel,
  exportIndividualLegerToPdf,
  LegerExportData,
} from '../lib/exportDocs';
import { formatScoreDisplay, SCHOOL_IDENTITY } from '../lib/gradeCalc';
import { subscribeRealtime } from '../lib/realtime';
import { AcademicPeriod, SchoolClass, TeacherUser } from '../types/sipena';

export interface LegerApiResponse {
  schoolClass: SchoolClass;
  period: {
    id: string;
    tahunPelajaran: string;
    semester: string;
    statusPenginputan: string;
    kepalaSekolah: string;
    nipKepalaSekolah: string;
  };
  demographics: {
    total: number;
    male: number;
    female: number;
    classAverage: number | null;
  };
  subjects: Array<{
    subjectId: string;
    code: string;
    subjectName: string;
    category: string;
    teacherId: string | null;
    teacherName: string | null;
    kktpBatas: number;
    studentCount: number;
    filledCount: number;
    missingCount: number;
    tuntasCount: number;
    belumTuntasCount: number;
    average: number | null;
    highest: number | null;
    lowest: number | null;
  }>;
  rows: Array<{
    student: { id: string; nis: string; name: string; gender: 'L' | 'P'; class_id: string };
    gradesBySubject: Record<
      string,
      {
        rataFormatif: number | null;
        rataSumatif: number | null;
        sas: number | null;
        nilaiAkhir: number | null;
        nilaiAkhirBulat: number | null;
        predikat: string;
        deskripsiPredikat: string;
        ketuntasan: 'TUNTAS' | 'BELUM TUNTAS' | 'BELUM LENGKAP';
        missingCategories: string[];
        kktpBatas: number;
        updatedAt: string | null;
      }
    >;
    jumlahNilai: number | null;
    rataRataAkhir: number | null;
    completedSubjects: number;
    totalSubjects: number;
    tuntasSubjects: number;
    belumTuntasSubjects: number;
    statusAkhir: 'TUNTAS' | 'BELUM TUNTAS' | 'BELUM LENGKAP';
    rank?: number | null;
  }>;
}

interface HomeroomDashboardViewProps {
  user: TeacherUser;
  selectedPeriod: AcademicPeriod;
  classes: SchoolClass[];
  onOpenLeger: (classId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const HomeroomDashboardView: React.FC<HomeroomDashboardViewProps> = ({
  user,
  selectedPeriod,
  classes,
  onOpenLeger,
  onNotify,
}) => {
  const allowedClasses =
    user.role === 'ADMIN' ? classes : classes.filter((c) => user.waliKelasIds.includes(c.id));

  const [selectedClassId, setSelectedClassId] = useState<string>(allowedClasses[0]?.id || '');
  const [data, setData] = useState<LegerApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
  const [roundFinal, setRoundFinal] = useState(false);
  const [detailStudentFilter, setDetailStudentFilter] = useState<string>('ALL');
  const [detailSubjectFilter, setDetailSubjectFilter] = useState<string>('ALL');
  const [detailStatusFilter, setDetailStatusFilter] = useState<'ALL' | 'TUNTAS' | 'BELUM TUNTAS' | 'BELUM LENGKAP'>('ALL');

  useEffect(() => {
    if (!selectedClassId && allowedClasses.length > 0) {
      setSelectedClassId(allowedClasses[0].id);
    }
  }, [allowedClasses, selectedClassId]);

  const loadHomeroomData = useCallback(
    async (silent = false) => {
      if (!selectedClassId) return;
      if (!silent) {
        setLoading(true);
        setError(null);
        setActiveStudentId(null);
        setDetailStudentFilter('ALL');
        setDetailSubjectFilter('ALL');
        setDetailStatusFilter('ALL');
      }
      try {
        const res = await apiFetch<LegerApiResponse>(
          `/api/leger?periodId=${encodeURIComponent(selectedPeriod.id)}&classId=${encodeURIComponent(selectedClassId)}`
        );
        setData(res);
      } catch (err: any) {
        if (!silent) setError(err.message || 'Gagal memuat data wali kelas.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedClassId, selectedPeriod.id]
  );

  useEffect(() => {
    loadHomeroomData(false);
  }, [loadHomeroomData]);

  useEffect(() => {
    if (!selectedClassId) return;
    return subscribeRealtime((event) => {
      if (
        (event.type === 'grade:updated' &&
          event.periodId === selectedPeriod.id &&
          event.classId === selectedClassId) ||
        (event.type === 'kktp:updated' && event.classIds.includes(selectedClassId))
      ) {
        loadHomeroomData(true);
      }
    });
  }, [selectedClassId, selectedPeriod.id, loadHomeroomData]);

  const detailedMonitoringRows = useMemo(() => {
    if (!data) return [];
    const list: Array<{
      key: string;
      studentId: string;
      studentName: string;
      subjectId: string;
      subjectName: string;
      rataFormatif: number | null;
      rataSumatif: number | null;
      sas: number | null;
      nilaiAkhir: number | null;
      kktp: number;
      predikat: string;
      ketuntasan: 'TUNTAS' | 'BELUM TUNTAS' | 'BELUM LENGKAP';
    }> = [];
    for (const r of data.rows) {
      if (detailStudentFilter !== 'ALL' && r.student.id !== detailStudentFilter) continue;
      for (const s of data.subjects) {
        if (detailSubjectFilter !== 'ALL' && s.subjectId !== detailSubjectFilter) continue;
        const g = r.gradesBySubject[s.subjectId];
        const status = g?.ketuntasan || 'BELUM LENGKAP';
        if (detailStatusFilter !== 'ALL' && status !== detailStatusFilter) continue;
        list.push({
          key: `${r.student.id}|${s.subjectId}`,
          studentId: r.student.id,
          studentName: r.student.name,
          subjectId: s.subjectId,
          subjectName: s.subjectName,
          rataFormatif: g?.rataFormatif ?? null,
          rataSumatif: g?.rataSumatif ?? null,
          sas: g?.sas ?? null,
          nilaiAkhir: g?.nilaiAkhir ?? null,
          kktp: s.kktpBatas,
          predikat: g?.predikat || '-',
          ketuntasan: status,
        });
      }
    }
    return list;
  }, [data, detailStudentFilter, detailSubjectFilter, detailStatusFilter]);

  if (allowedClasses.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Akun Anda tidak ditetapkan sebagai Wali Kelas.
      </div>
    );
  }

  const buildExportPayload = (): LegerExportData | null => {
    if (!data) return null;
    return {
      className: data.schoolClass.name,
      waliKelasName: data.schoolClass.waliKelasName || 'Belum Ditetapkan',
      tahunPelajaran: data.period.tahunPelajaran,
      semester: data.period.semester,
      kepalaSekolah: data.period.kepalaSekolah,
      nipKepalaSekolah: data.period.nipKepalaSekolah,
      roundFinal,
      subjects: data.subjects.map((s) => ({
        subjectId: s.subjectId,
        code: s.code,
        subjectName: s.subjectName,
      })),
      rows: data.rows,
    };
  };

  // Student Academic Profile Sub-View
  if (activeStudentId && data) {
    const studentRow = data.rows.find((r) => r.student.id === activeStudentId);
    if (studentRow) {
      const exportPayload = buildExportPayload()!;
      return (
        <div className="space-y-5 print-container">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveStudentId(null)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Daftar Siswa Kelas {data.schoolClass.name}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <label className="mr-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={roundFinal}
                  onChange={(e) => setRoundFinal(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                />
                Pembulatan Rapor
              </label>
              <button
                type="button"
                onClick={() => {
                  exportIndividualLegerToExcel(studentRow, exportPayload);
                  onNotify('success', `Rekap Excel ${studentRow.student.name} berhasil diunduh.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Ekspor Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  exportIndividualLegerToPdf(studentRow, exportPayload);
                  onNotify('success', `Rekap PDF ${studentRow.student.name} berhasil diunduh.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-red-700" />
                Ekspor PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#183663]"
              >
                <Printer className="h-3.5 w-3.5" />
                Cetak Profil Nilai
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-4">
              <p className="text-xs font-semibold tracking-wide text-[#9A7214]">
                SMAS KRISTEN AMAHAI · PROFIL AKADEMIK SISWA
              </p>
              <h1 className="mt-1 text-xl font-bold text-slate-900">{studentRow.student.name}</h1>
              <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-400">NIS / Jenis Kelamin:</span>{' '}
                  <strong className="font-mono text-slate-800">
                    {studentRow.student.nis} ({studentRow.student.gender === 'L' ? 'Laki-laki' : 'Perempuan'})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400">Kelas:</span>{' '}
                  <strong className="text-slate-900">{data.schoolClass.name}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Tahun Pelajaran:</span>{' '}
                  <strong className="text-slate-900">{data.period.tahunPelajaran}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Semester:</span>{' '}
                  <strong className="text-slate-900">{data.period.semester}</strong>
                </div>
              </div>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#0F2547] text-white">
                    <th className="px-3 py-2.5 text-center w-10">No</th>
                    <th className="px-3 py-2.5">Mata Pelajaran</th>
                    <th className="px-3 py-2.5 text-right">KKTP</th>
                    <th className="px-3 py-2.5 text-right">Rata-rata Formatif</th>
                    <th className="px-3 py-2.5 text-right">Rata-rata Sumatif</th>
                    <th className="px-3 py-2.5 text-right">SAS</th>
                    <th className="px-3 py-2.5 text-right">Nilai Akhir</th>
                    <th className="px-3 py-2.5 text-center">Predikat</th>
                    <th className="px-3 py-2.5 text-center">Ketuntasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.subjects.map((subj, idx) => {
                    const g = studentRow.gradesBySubject[subj.subjectId];
                    return (
                      <tr key={subj.subjectId} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">{subj.subjectName}</div>
                          <div className="text-[11px] text-slate-500">
                            {subj.teacherName || 'Guru belum ditetapkan'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                          {subj.kktpBatas}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                          {formatScoreDisplay(g?.rataFormatif ?? null)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                          {formatScoreDisplay(g?.rataSumatif ?? null)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                          {formatScoreDisplay(g?.sas ?? null)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-sm font-bold text-[#0F2547] tabular-nums">
                          {formatScoreDisplay(g?.nilaiAkhir ?? null, roundFinal)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-medium text-slate-800">
                          {g?.predikat || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {g?.ketuntasan === 'TUNTAS' ? (
                            <span className="font-semibold text-emerald-700">TUNTAS</span>
                          ) : g?.ketuntasan === 'BELUM TUNTAS' ? (
                            <span className="font-semibold text-red-700">BELUM TUNTAS</span>
                          ) : (
                            <span className="font-semibold text-amber-700">
                              BELUM LENGKAP
                              {g?.missingCategories?.length ? ` (${g.missingCategories.join(', ')})` : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-600">
              <span>
                Rata-rata Keseluruhan:{' '}
                <strong className="font-mono text-sm text-[#0F2547]">
                  {formatScoreDisplay(studentRow.rataRataAkhir, roundFinal)}
                </strong>
              </span>
              <span>
                Kelengkapan: <strong className="font-mono">{studentRow.completedSubjects}/{studentRow.totalSubjects}</strong> mapel ·
                Tuntas: <strong className="font-mono text-emerald-700">{studentRow.tuntasSubjects}</strong> ·
                Belum Tuntas: <strong className="font-mono text-red-700">{studentRow.belumTuntasSubjects}</strong>
              </span>
            </div>

            {/* Print Signatures */}
            <div className="hidden print-only mt-10 grid grid-cols-2 text-xs">
              <div className="text-center">
                <p>Mengetahui,</p>
                <p>Kepala Sekolah,</p>
                <p className="mt-14 font-bold underline">{data.period.kepalaSekolah}</p>
                <p>NIP. {data.period.nipKepalaSekolah}</p>
              </div>
              <div className="text-center">
                <p>Haruru, ............................................</p>
                <p>Wali Kelas {data.schoolClass.name},</p>
                <p className="mt-14 font-bold underline">{data.schoolClass.waliKelasName}</p>
              </div>
            </div>
          </div>
        </div>
      );
    }
  }

  const incompleteSubjects = data ? data.subjects.filter((s) => s.missingCount > 0) : [];

  return (
    <div className="space-y-6">
      {/* Header & Class Switcher */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold text-[#9A7214]">PEMANTAUAN WALI KELAS</p>
          <h1 className="mt-0.5 text-xl font-bold text-slate-900">
            Dashboard Kelas {data?.schoolClass.name || '—'}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Wali Kelas: <strong className="text-slate-800">{data?.schoolClass.waliKelasName || 'Belum Ditetapkan'}</strong>
            <span className="mx-2 text-slate-300">·</span>
            Tahun Pelajaran {selectedPeriod.tahunPelajaran} ({selectedPeriod.semester})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {allowedClasses.length > 1 && (
            <select
              aria-label="Pilih Kelas Perwalian"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-[#0F2547] focus:outline-none"
            >
              {allowedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onOpenLeger(selectedClassId)}
            className="rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-semibold text-white hover:bg-[#183663] whitespace-nowrap"
          >
            Buka Leger Kelas
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Memuat pemantauan akademik kelas...
        </div>
      ) : (
        <>
          {/* Class KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Siswa</span>
                <Users className="h-4 w-4 text-[#0F2547]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {data.demographics.total} Siswa
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Laki-laki: {data.demographics.male} · Perempuan: {data.demographics.female}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Rata-rata Nilai Kelas</span>
                <BookOpen className="h-4 w-4 text-[#9A7214]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-[#0F2547] tabular-nums">
                {data.demographics.classAverage !== null
                  ? data.demographics.classAverage.toFixed(2)
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Dari seluruh nilai rapor yang telah lengkap
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Mata Pelajaran Berlaku</span>
                <BookOpen className="h-4 w-4 text-slate-500" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {data.subjects.length} Mapel
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Sesuai kurikulum kelas {data.schoolClass.name}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Mapel Belum Lengkap</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {incompleteSubjects.length} Mapel
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {incompleteSubjects.length === 0
                  ? 'Seluruh mata pelajaran telah lengkap'
                  : 'Masih ada siswa tanpa nilai rapor lengkap'}
              </p>
            </div>
          </div>

          {/* Visual Chart: Rata-rata Nilai per Mata Pelajaran */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#0F2547]" />
                <h2 className="text-base font-semibold text-slate-900">
                  Grafik Rata-rata Nilai per Mata Pelajaran — Kelas {data.schoolClass.name}
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">
                Garis emas menandai batas KKTP tiap mata pelajaran ({SCHOOL_IDENTITY.name})
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.subjects.map((s) => {
                const avg = s.average;
                const widthPct = avg !== null ? Math.min(100, Math.max(0, avg)) : 0;
                const passed = avg !== null && avg >= s.kktpBatas;
                return (
                  <div key={`hr-chart-${s.subjectId}`} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-800">{s.subjectName}</span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-[#0F2547] tabular-nums">
                        {avg !== null ? avg.toFixed(2) : '-'}
                      </span>
                    </div>
                    <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${avg === null ? 'bg-slate-300' : passed ? 'bg-[#0F2547]' : 'bg-red-500'}`}
                        style={{ width: `${widthPct}%` }}
                      />
                      <div
                        title={`KKTP ${s.kktpBatas}`}
                        className="absolute top-0 bottom-0 w-0.5 bg-[#C59B27]"
                        style={{ left: `${Math.min(100, Math.max(0, s.kktpBatas))}%` }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-slate-500 font-mono">
                      <span>Terisi {s.filledCount}/{s.studentCount}</span>
                      <span>KKTP {s.kktpBatas}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Per-Subject Monitoring Table */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Rekap & Kelengkapan Nilai per Mata Pelajaran
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Pantau mata pelajaran yang belum menginput nilai, nilai tertinggi, terendah, dan rata-rata kelas.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-5 py-3">Mata Pelajaran</th>
                    <th className="px-4 py-3">Guru Pengampu</th>
                    <th className="px-3 py-3 text-right">KKTP</th>
                    <th className="px-3 py-3 text-right">Terisi</th>
                    <th className="px-3 py-3 text-right">Tertinggi</th>
                    <th className="px-3 py-3 text-right">Terendah</th>
                    <th className="px-3 py-3 text-right">Rata-rata</th>
                    <th className="px-4 py-3 text-center">Status Penginputan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.subjects.map((s) => (
                    <tr key={s.subjectId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-medium text-slate-900">{s.subjectName}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {s.teacherName || <span className="font-semibold text-amber-700">BELUM DITETAPKAN</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{s.kktpBatas}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {s.filledCount}/{s.studentCount}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                        {s.highest !== null ? s.highest.toFixed(2) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-red-700 tabular-nums">
                        {s.lowest !== null ? s.lowest.toFixed(2) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#0F2547] tabular-nums">
                        {s.average !== null ? s.average.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {s.missingCount === 0 ? (
                          <span className="font-semibold text-emerald-700">Lengkap</span>
                        ) : s.filledCount === 0 ? (
                          <span className="font-semibold text-red-700">Belum Diinput</span>
                        ) : (
                          <span className="font-semibold text-amber-700">
                            Kurang {s.missingCount} siswa
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Student List (Click for Profil Akademik Siswa) */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Daftar Siswa Kelas {data.schoolClass.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Klik nama siswa untuk membuka Profil Akademik Siswa lengkap beserta nilai formatif, sumatif, SAS, rapor, dan unduh rekap individual.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-4 py-3 text-center w-12">No</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-3 py-3 text-center">L/P</th>
                    <th className="px-3 py-3 text-right">Mapel Lengkap</th>
                    <th className="px-3 py-3 text-right">Tuntas</th>
                    <th className="px-3 py-3 text-right">Belum Tuntas</th>
                    <th className="px-4 py-3 text-right">Rata-rata Akhir</th>
                    <th className="px-4 py-3 text-center">Status Ketuntasan</th>
                    <th className="px-5 py-3 text-right">Profil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.map((r, idx) => (
                    <tr key={r.student.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => setActiveStudentId(r.student.id)}
                          className="text-left font-semibold text-[#0F2547] hover:underline"
                        >
                          {r.student.name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-slate-600">{r.student.gender}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {r.completedSubjects}/{r.totalSubjects}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                        {r.tuntasSubjects}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-red-700 tabular-nums">
                        {r.belumTuntasSubjects}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-sm font-bold text-[#0F2547] tabular-nums">
                        {formatScoreDisplay(r.rataRataAkhir)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {r.statusAkhir === 'TUNTAS' ? (
                          <span className="font-semibold text-emerald-700">TUNTAS</span>
                        ) : r.statusAkhir === 'BELUM TUNTAS' ? (
                          <span className="font-semibold text-red-700">BELUM TUNTAS</span>
                        ) : (
                          <span className="font-semibold text-amber-700">BELUM LENGKAP</span>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveStudentId(r.student.id)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          Lihat Profil
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detailed Monitoring Table: No | Nama Siswa | Mata Pelajaran | Formatif | Sumatif | SAS | Nilai Akhir | KKTP | Predikat | Status */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 lg:flex-row lg:items-center">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Tabel Pemantauan Nilai Lengkap (Siswa × Mata Pelajaran)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Menampilkan rincian Formatif, Sumatif, SAS, Nilai Akhir, KKTP, Predikat, dan Status ketuntasan ({detailedMonitoringRows.length} baris).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter Siswa Pemantauan"
                  value={detailStudentFilter}
                  onChange={(e) => setDetailStudentFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="ALL">Semua Siswa ({data.rows.length})</option>
                  {data.rows.map((r) => (
                    <option key={r.student.id} value={r.student.id}>
                      {r.student.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter Mapel Pemantauan"
                  value={detailSubjectFilter}
                  onChange={(e) => setDetailSubjectFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="ALL">Semua Mapel ({data.subjects.length})</option>
                  {data.subjects.map((s) => (
                    <option key={s.subjectId} value={s.subjectId}>
                      {s.subjectName}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter Status Ketuntasan"
                  value={detailStatusFilter}
                  onChange={(e) => setDetailStatusFilter(e.target.value as any)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="TUNTAS">Tuntas</option>
                  <option value="BELUM TUNTAS">Belum Tuntas</option>
                  <option value="BELUM LENGKAP">Belum Lengkap</option>
                </select>
              </div>
            </div>

            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50">
                  <tr className="border-b border-slate-200 font-semibold text-slate-600">
                    <th className="w-10 px-3 py-2.5 text-center">No</th>
                    <th className="px-3 py-2.5">Nama Siswa</th>
                    <th className="px-3 py-2.5">Mata Pelajaran</th>
                    <th className="px-3 py-2.5 text-right">Formatif</th>
                    <th className="px-3 py-2.5 text-right">Sumatif</th>
                    <th className="px-3 py-2.5 text-right">SAS</th>
                    <th className="px-3 py-2.5 text-right">Nilai Akhir</th>
                    <th className="px-3 py-2.5 text-right">KKTP</th>
                    <th className="px-3 py-2.5 text-center">Predikat</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailedMonitoringRows.slice(0, 150).map((item, idx) => (
                    <tr key={item.key} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2 text-center font-mono text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.studentName}</td>
                      <td className="px-3 py-2 text-slate-700">{item.subjectName}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatScoreDisplay(item.rataFormatif)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatScoreDisplay(item.rataSumatif)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatScoreDisplay(item.sas)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#0F2547] tabular-nums">
                        {formatScoreDisplay(item.nilaiAkhir, roundFinal)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-600 tabular-nums">{item.kktp}</td>
                      <td className="px-3 py-2 text-center text-slate-700">{item.predikat}</td>
                      <td className="px-3 py-2 text-center">
                        {item.ketuntasan === 'TUNTAS' ? (
                          <span className="font-semibold text-emerald-700">TUNTAS</span>
                        ) : item.ketuntasan === 'BELUM TUNTAS' ? (
                          <span className="font-semibold text-red-700">BELUM TUNTAS</span>
                        ) : (
                          <span className="font-semibold text-amber-700">BELUM LENGKAP</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {detailedMonitoringRows.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                        Tidak ada data nilai yang sesuai dengan filter yang dipilih.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {detailedMonitoringRows.length > 150 && (
              <div className="border-t border-slate-100 px-5 py-2.5 text-[11px] text-slate-500">
                Menampilkan 150 dari {detailedMonitoringRows.length} baris. Gunakan filter Siswa atau Mata Pelajaran di atas untuk mempersempit tampilan.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
