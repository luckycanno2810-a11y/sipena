import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  exportIndividualLegerToExcel,
  exportIndividualLegerToPdf,
  exportLegerClassToExcel,
  exportLegerClassToPdf,
  LegerExportData,
} from '../lib/exportDocs';
import { formatScoreDisplay, SCHOOL_IDENTITY } from '../lib/gradeCalc';
import { subscribeRealtime } from '../lib/realtime';
import { AcademicPeriod, SchoolClass, TeacherUser } from '../types/sipena';
import { LegerApiResponse } from './HomeroomDashboardView';

interface LegerViewProps {
  user: TeacherUser;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  classes: SchoolClass[];
  initialClassId?: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const LegerView: React.FC<LegerViewProps> = ({
  user,
  periods,
  activePeriod,
  classes,
  initialClassId,
  onNotify,
}) => {
  const allowedClasses =
    user.role === 'ADMIN' ? classes : classes.filter((c) => user.waliKelasIds.includes(c.id));

  const [selectedPeriodId, setSelectedPeriodId] = useState(activePeriod.id);
  const [selectedClassId, setSelectedClassId] = useState(
    initialClassId && allowedClasses.some((c) => c.id === initialClassId)
      ? initialClassId
      : allowedClasses[0]?.id || ''
  );
  const [viewMode, setViewMode] = useState<'KELAS' | 'INDIVIDUAL'>('KELAS');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'NAME_ASC' | 'NAME_DESC' | 'SCORE_DESC' | 'SCORE_ASC'>('NAME_ASC');
  const [roundFinal, setRoundFinal] = useState(false);
  const [showPredikatDetail, setShowPredikatDetail] = useState(true);
  const [showRank, setShowRank] = useState(false);

  const [data, setData] = useState<LegerApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialClassId && allowedClasses.some((c) => c.id === initialClassId)) {
      setSelectedClassId(initialClassId);
    }
  }, [initialClassId]);

  const loadLeger = useCallback(
    async (silent = false) => {
      if (!selectedClassId || !selectedPeriodId) return;
      if (!silent) {
        setLoading(true);
        setError(null);
        setSubjectFilter('ALL');
      }
      try {
        const res = await apiFetch<LegerApiResponse>(
          `/api/leger?periodId=${encodeURIComponent(selectedPeriodId)}&classId=${encodeURIComponent(selectedClassId)}`
        );
        setData(res);
        setSelectedStudentId((prev) => {
          if (prev && res.rows.some((r) => r.student.id === prev)) return prev;
          return res.rows[0]?.student.id || '';
        });
      } catch (err: any) {
        if (!silent) setError(err.message || 'Gagal memuat leger nilai.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedClassId, selectedPeriodId]
  );

  useEffect(() => {
    loadLeger(false);
  }, [loadLeger]);

  useEffect(() => {
    if (!selectedClassId || !selectedPeriodId) return;
    return subscribeRealtime((event) => {
      if (
        (event.type === 'grade:updated' &&
          event.periodId === selectedPeriodId &&
          event.classId === selectedClassId) ||
        (event.type === 'kktp:updated' && event.classIds.includes(selectedClassId))
      ) {
        loadLeger(true);
      }
    });
  }, [selectedClassId, selectedPeriodId, loadLeger]);

  const visibleSubjects = useMemo(() => {
    if (!data) return [];
    if (subjectFilter === 'ALL') return data.subjects;
    return data.subjects.filter((s) => s.subjectId === subjectFilter);
  }, [data, subjectFilter]);

  const sortedRows = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? data.rows.filter(
          (r) =>
            r.student.name.toLowerCase().includes(q) || r.student.nis.toLowerCase().includes(q)
        )
      : [...data.rows];

    filtered.sort((a, b) => {
      if (sortBy === 'NAME_ASC') return a.student.name.localeCompare(b.student.name);
      if (sortBy === 'NAME_DESC') return b.student.name.localeCompare(a.student.name);
      const valA =
        subjectFilter !== 'ALL'
          ? (a.gradesBySubject[subjectFilter]?.nilaiAkhir ?? -1)
          : (a.rataRataAkhir ?? -1);
      const valB =
        subjectFilter !== 'ALL'
          ? (b.gradesBySubject[subjectFilter]?.nilaiAkhir ?? -1)
          : (b.rataRataAkhir ?? -1);
      return sortBy === 'SCORE_DESC' ? valB - valA : valA - valB;
    });
    return filtered;
  }, [data, searchQuery, sortBy, subjectFilter]);

  if (allowedClasses.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Leger nilai hanya dapat diakses oleh Administrator dan Wali Kelas.
      </div>
    );
  }

  const buildExportData = (): LegerExportData | null => {
    if (!data) return null;
    return {
      className: data.schoolClass.name,
      waliKelasName: data.schoolClass.waliKelasName || 'Belum Ditetapkan',
      tahunPelajaran: data.period.tahunPelajaran,
      semester: data.period.semester,
      kepalaSekolah: data.period.kepalaSekolah,
      nipKepalaSekolah: data.period.nipKepalaSekolah,
      roundFinal,
      includeRank: showRank,
      subjects: visibleSubjects.map((s) => ({
        subjectId: s.subjectId,
        code: s.code,
        subjectName: s.subjectName,
        highest: s.highest,
        lowest: s.lowest,
        average: s.average,
      })),
      rows: sortedRows,
    };
  };

  const activeIndividualRow = data?.rows.find((r) => r.student.id === selectedStudentId) || data?.rows[0];

  return (
    <div className="space-y-5 print-container">
      {/* Print-Only Official School Header */}
      {data && (
        <div className="hidden print-only mb-4 border-b-2 border-slate-900 pb-3">
          <h1 className="text-lg font-bold">{SCHOOL_IDENTITY.name}</h1>
          <p className="text-[11px] text-slate-600">
            NPSN: {SCHOOL_IDENTITY.npsn} · {SCHOOL_IDENTITY.address}, {SCHOOL_IDENTITY.location}
          </p>
          <p className="mt-1 text-sm font-semibold">
            {viewMode === 'KELAS'
              ? `LEGER NILAI RAPOR KELAS ${data.schoolClass.name}`
              : `LEGER INDIVIDUAL SISWA — ${activeIndividualRow?.student.name || ''}`}
          </p>
          <p className="mt-1 text-xs">
            Tahun Pelajaran: {data.period.tahunPelajaran} · Semester: {data.period.semester} · Wali Kelas:{' '}
            {data.schoolClass.waliKelasName}
          </p>
        </div>
      )}

      {/* Filter & Actions Bar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-semibold text-[#9A7214]">LEGER NILAI RAPOR</p>
            <h1 className="text-lg font-bold text-slate-900">
              Leger Kelas & Leger Individual SMAS Kristen Amahai
            </h1>
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('KELAS')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'KELAS' ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Leger Kelas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('INDIVIDUAL')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'INDIVIDUAL'
                  ? 'bg-white text-[#0F2547] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Leger Individual
            </button>
          </div>
        </div>

        <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Tahun Pelajaran & Semester</label>
            <select
              value={selectedPeriodId}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.tahunPelajaran} — {p.semester}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Kelas</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              {allowedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
            </select>
          </div>

          {viewMode === 'KELAS' ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Filter Mata Pelajaran</label>
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="ALL">Semua Mapel ({data?.subjects.length || 0})</option>
                  {data?.subjects.map((s) => (
                    <option key={s.subjectId} value={s.subjectId}>
                      {s.subjectName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Urutkan</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="NAME_ASC">Nama Siswa (A–Z)</option>
                  <option value="NAME_DESC">Nama Siswa (Z–A)</option>
                  <option value="SCORE_DESC">Nilai Tertinggi</option>
                  <option value="SCORE_ASC">Nilai Terendah</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Cari Siswa</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Nama / NIS..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-800"
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-500">Pilih Siswa</label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {data?.rows.map((r, i) => (
                  <option key={r.student.id} value={r.student.id}>
                    {i + 1}. {r.student.name} ({r.student.gender}) — {r.student.nis}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Display toggles & Export buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={roundFinal}
                onChange={(e) => setRoundFinal(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
              />
              Pembulatan Bilangan Bulat
            </label>
            {viewMode === 'KELAS' && (
              <>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={showPredikatDetail}
                    onChange={(e) => setShowPredikatDetail(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                  />
                  Tampilkan Predikat & Ketuntasan di Sel
                </label>
                <label
                  className="inline-flex cursor-pointer items-center gap-1.5"
                  title="Peringkat hanya dihitung untuk siswa yang seluruh nilai mata pelajarannya telah lengkap"
                >
                  <input
                    type="checkbox"
                    checked={showRank}
                    onChange={(e) => setShowRank(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                  />
                  Tampilkan Peringkat Kelas (Opsional)
                </label>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!data}
              onClick={() => {
                const payload = buildExportData();
                if (!payload) return;
                if (viewMode === 'KELAS') {
                  exportLegerClassToExcel(payload);
                  onNotify('success', `Leger Excel kelas ${payload.className} berhasil diunduh.`);
                } else if (activeIndividualRow) {
                  exportIndividualLegerToExcel(activeIndividualRow, payload);
                  onNotify('success', `Leger Individual Excel ${activeIndividualRow.student.name} berhasil diunduh.`);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor Excel
            </button>
            <button
              type="button"
              disabled={!data}
              onClick={() => {
                const payload = buildExportData();
                if (!payload) return;
                if (viewMode === 'KELAS') {
                  exportLegerClassToPdf(payload);
                  onNotify('success', `Leger PDF kelas ${payload.className} berhasil diunduh.`);
                } else if (activeIndividualRow) {
                  exportIndividualLegerToPdf(activeIndividualRow, payload);
                  onNotify('success', `Leger Individual PDF ${activeIndividualRow.student.name} berhasil diunduh.`);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-red-700" />
              Ekspor PDF
            </button>
            <button
              type="button"
              disabled={!data}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2547] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#183663]"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Leger
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      )}

      {loading || !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Menyusun leger nilai...
        </div>
      ) : viewMode === 'KELAS' ? (
        /* CLASS LEGER MATRIX TABLE */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#0F2547] text-white">
                  <th className="sticky left-0 z-20 w-10 border-r border-white/15 bg-[#0F2547] px-2.5 py-2.5 text-center">
                    No
                  </th>
                  <th className="sticky left-10 z-20 min-w-[190px] border-r border-white/15 bg-[#0F2547] px-3 py-2.5">
                    Nama Siswa
                  </th>
                  {visibleSubjects.map((s) => (
                    <th
                      key={s.subjectId}
                      title={`${s.subjectName} (KKTP ${s.kktpBatas})`}
                      className="min-w-[82px] border-r border-white/15 px-2 py-2.5 text-center font-medium"
                    >
                      <div className="leading-tight">{s.subjectName}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#E7C873]">KKTP {s.kktpBatas}</div>
                    </th>
                  ))}
                  <th className="min-w-[86px] border-r border-white/15 bg-[#183663] px-2.5 py-2.5 text-center font-semibold">
                    Rata-rata
                  </th>
                  {showRank && (
                    <th className="min-w-[74px] border-r border-white/15 bg-[#183663] px-2 py-2.5 text-center font-semibold text-[#E7C873]">
                      Peringkat
                    </th>
                  )}
                  <th className="min-w-[115px] px-2.5 py-2.5 text-center font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedRows.map((row, idx) => (
                  <tr key={row.student.id} className="hover:bg-slate-50">
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2.5 py-2 text-center font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="sticky left-10 z-10 border-r border-slate-200 bg-white px-3 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStudentId(row.student.id);
                          setViewMode('INDIVIDUAL');
                        }}
                        className="text-left font-medium text-slate-900 hover:text-[#0F2547] hover:underline"
                      >
                        {row.student.name}
                      </button>
                    </td>
                    {visibleSubjects.map((subj) => {
                      const cell = row.gradesBySubject[subj.subjectId];
                      if (!cell || cell.nilaiAkhir === null) {
                        return (
                          <td
                            key={subj.subjectId}
                            className="border-r border-slate-200 bg-slate-50/60 px-2 py-2 text-center"
                          >
                            <span className="font-mono text-xs text-slate-400">-</span>
                          </td>
                        );
                      }
                      const isTuntas = cell.ketuntasan === 'TUNTAS';
                      return (
                        <td
                          key={subj.subjectId}
                          className={`border-r border-slate-200 px-2 py-1.5 text-center ${
                            !isTuntas ? 'bg-red-50/50' : ''
                          }`}
                        >
                          <div
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              isTuntas ? 'text-slate-900' : 'text-red-700'
                            }`}
                          >
                            {formatScoreDisplay(cell.nilaiAkhir, roundFinal)}
                          </div>
                          {showPredikatDetail && (
                            <div className="text-[10px] text-slate-500">
                              {cell.predikat} · {isTuntas ? 'Tuntas' : 'BT'}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="border-r border-slate-200 bg-slate-50 px-2.5 py-2 text-center font-mono text-xs font-bold text-[#0F2547] tabular-nums">
                      {formatScoreDisplay(row.rataRataAkhir, roundFinal)}
                    </td>
                    {showRank && (
                      <td className="border-r border-slate-200 bg-slate-50 px-2 py-2 text-center font-mono text-xs font-bold text-[#9A7214] tabular-nums">
                        {row.rank ?? '-'}
                      </td>
                    )}
                    <td className="px-2.5 py-2 text-center">
                      {row.statusAkhir === 'TUNTAS' ? (
                        <span className="font-semibold text-emerald-700">TUNTAS</span>
                      ) : row.statusAkhir === 'BELUM TUNTAS' ? (
                        <span className="font-semibold text-red-700">BELUM TUNTAS</span>
                      ) : (
                        <span className="font-semibold text-amber-700">BELUM LENGKAP</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 text-[11px] font-semibold">
                <tr>
                  <td colSpan={2} className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-3 py-2 text-slate-800">
                    NILAI TERTINGGI
                  </td>
                  {visibleSubjects.map((s) => (
                    <td key={`hi-${s.subjectId}`} className="border-r border-slate-200 px-2 py-2 text-center font-mono text-emerald-700 tabular-nums">
                      {s.highest !== null ? formatScoreDisplay(s.highest, roundFinal) : '-'}
                    </td>
                  ))}
                  <td colSpan={showRank ? 3 : 2} className="px-2 py-2 text-center font-mono text-slate-500">
                    Rata-rata Kelas: {data.demographics.classAverage !== null ? formatScoreDisplay(data.demographics.classAverage, roundFinal) : '-'}
                  </td>
                </tr>
                <tr className="border-t border-slate-200">
                  <td colSpan={2} className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-3 py-2 text-slate-800">
                    NILAI TERENDAH
                  </td>
                  {visibleSubjects.map((s) => (
                    <td key={`lo-${s.subjectId}`} className="border-r border-slate-200 px-2 py-2 text-center font-mono text-red-700 tabular-nums">
                      {s.lowest !== null ? formatScoreDisplay(s.lowest, roundFinal) : '-'}
                    </td>
                  ))}
                  <td colSpan={showRank ? 3 : 2} className="px-2 py-2 text-center text-[10px] font-normal text-slate-500">
                    {showRank ? 'Peringkat hanya untuk siswa dengan mapel lengkap' : 'Nilai kosong ditampilkan "-"'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Official Signature Footer (visible in both preview footer & print) */}
          <div className="grid grid-cols-2 gap-8 border-t border-slate-200 bg-slate-50/60 px-8 py-6 text-xs text-slate-700">
            <div>
              <p>Mengetahui,</p>
              <p className="font-medium">Kepala {SCHOOL_IDENTITY.name}</p>
              <p className="mt-14 font-bold text-slate-900 underline">{data.period.kepalaSekolah}</p>
              <p className="text-slate-500">NIP. {data.period.nipKepalaSekolah}</p>
            </div>
            <div className="text-right">
              <p>Haruru, ............................................</p>
              <p className="font-medium">Wali Kelas {data.schoolClass.name}</p>
              <p className="mt-14 font-bold text-slate-900 underline">{data.schoolClass.waliKelasName}</p>
            </div>
          </div>
        </div>
      ) : activeIndividualRow ? (
        /* INDIVIDUAL LEGER VIEW */
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-lg font-bold text-slate-900">{activeIndividualRow.student.name}</h2>
            <p className="mt-1 text-xs text-slate-600">
              NIS: <span className="font-mono">{activeIndividualRow.student.nis}</span> · Kelas{' '}
              <strong>{data.schoolClass.name}</strong> · Tahun Pelajaran{' '}
              <strong>{data.period.tahunPelajaran}</strong> ({data.period.semester})
            </p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#0F2547] text-white">
                  <th className="w-10 px-3 py-2.5 text-center">No</th>
                  <th className="px-3 py-2.5">Mata Pelajaran</th>
                  <th className="px-3 py-2.5 text-right">KKTP</th>
                  <th className="px-3 py-2.5 text-right">Rata Formatif</th>
                  <th className="px-3 py-2.5 text-right">Rata Sumatif</th>
                  <th className="px-3 py-2.5 text-right">SAS</th>
                  <th className="px-3 py-2.5 text-right">Nilai Akhir</th>
                  <th className="px-3 py-2.5 text-center">Predikat</th>
                  <th className="px-3 py-2.5 text-center">Ketuntasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.subjects.map((s, idx) => {
                  const g = activeIndividualRow.gradesBySubject[s.subjectId];
                  return (
                    <tr key={s.subjectId} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{s.subjectName}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{s.kktpBatas}</td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {formatScoreDisplay(g?.rataFormatif ?? null)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {formatScoreDisplay(g?.rataSumatif ?? null)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {formatScoreDisplay(g?.sas ?? null)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-sm font-bold text-[#0F2547]">
                        {formatScoreDisplay(g?.nilaiAkhir ?? null, roundFinal)}
                      </td>
                      <td className="px-3 py-2.5 text-center">{g?.predikat || '—'}</td>
                      <td className="px-3 py-2.5 text-center">
                        {g?.ketuntasan === 'TUNTAS' ? (
                          <span className="font-semibold text-emerald-700">TUNTAS</span>
                        ) : g?.ketuntasan === 'BELUM TUNTAS' ? (
                          <span className="font-semibold text-red-700">BELUM TUNTAS</span>
                        ) : (
                          <span className="font-semibold text-amber-700">BELUM LENGKAP</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-8 border-t border-slate-200 pt-6 text-xs text-slate-700">
            <div>
              <p>Mengetahui,</p>
              <p className="font-medium">Kepala SMAS Kristen Amahai</p>
              <p className="mt-14 font-bold text-slate-900 underline">{data.period.kepalaSekolah}</p>
              <p className="text-slate-500">NIP. {data.period.nipKepalaSekolah}</p>
            </div>
            <div className="text-right">
              <p>Haruru, ............................................</p>
              <p className="font-medium">Wali Kelas {data.schoolClass.name}</p>
              <p className="mt-14 font-bold text-slate-900 underline">{data.schoolClass.waliKelasName}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
