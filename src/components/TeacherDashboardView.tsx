import React, { useEffect, useState } from 'react';
import { ArrowRight, BarChart3, BookOpen, CheckCircle2, Clock, Lock, Sliders, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { AcademicPeriod, TeacherUser } from '../types/sipena';

interface TeacherAssignmentSummary {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectCategory: string;
  classId: string;
  className: string;
  teacherId: string | null;
  teacherName: string | null;
  studentCount: number;
  completedCount: number;
  incompleteCount: number;
  tuntasCount: number;
  averageScore: number | null;
  completionPercent: number;
  kktpBatas: number;
}

interface TeacherDashboardResponse {
  period: {
    id: string;
    tahunPelajaran: string;
    semester: string;
    statusPenginputan: 'DIBUKA' | 'DITUTUP';
    kktpLocked: boolean;
  };
  summary: {
    totalSubjects: number;
    totalClasses: number;
    totalUniqueStudents: number;
    totalTargetEntries: number;
    totalComplete: number;
    totalIncomplete: number;
    overallCompletion: number;
  };
  assignments: TeacherAssignmentSummary[];
}

interface TeacherDashboardViewProps {
  user: TeacherUser;
  selectedPeriod: AcademicPeriod;
  onOpenGradeInput: (classId: string, subjectId: string) => void;
  onOpenKktp: (classId: string, subjectId: string) => void;
  onOpenHomeroom?: () => void;
}

function getInitials(name: string): string {
  return name
    .replace(/,.*$/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export const TeacherDashboardView: React.FC<TeacherDashboardViewProps> = ({
  user,
  selectedPeriod,
  onOpenGradeInput,
  onOpenKktp,
  onOpenHomeroom,
}) => {
  const [data, setData] = useState<TeacherDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [classFilter, setClassFilter] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<TeacherDashboardResponse>(`/api/dashboard/teacher?periodId=${encodeURIComponent(selectedPeriod.id)}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: any) => {
        if (active) setError(err.message || 'Gagal memuat ringkasan dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPeriod.id]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 rounded-xl border border-slate-200 bg-white p-6" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-slate-200 bg-white p-6" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error || 'Data dashboard tidak tersedia.'}
      </div>
    );
  }

  const classOptions = Array.from(
    new Map(data.assignments.map((a) => [a.classId, a.className])).entries()
  );
  const filteredAssignments =
    classFilter === 'ALL'
      ? data.assignments
      : data.assignments.filter((a) => a.classId === classFilter);

  const isClosed = data.period.statusPenginputan === 'DITUTUP';

  return (
    <div className="space-y-6">
      {/* Teacher Identity & Period Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 md:flex-row md:items-center">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#0F2547] font-display text-lg font-bold text-[#E7C873]">
            {getInitials(user.name)}
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">{user.name}</h1>
            <p className="mt-0.5 text-sm text-slate-600">
              <span>{user.role === 'ADMIN' ? 'Administrator Utama' : user.role === 'WALI_KELAS' ? `Wali Kelas ${user.waliKelasNames.join(', ')} · Guru Mata Pelajaran` : 'Guru Mata Pelajaran'}</span>
              <span className="mx-2 text-slate-300">·</span>
              <span className="font-mono text-xs text-slate-500">@{user.username}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Tahun Pelajaran {data.period.tahunPelajaran} · Semester {data.period.semester} · Status Penginputan:{' '}
              <span className={isClosed ? 'font-semibold text-red-700' : 'font-semibold text-emerald-700'}>
                {isClosed ? 'DITUTUP (Terkunci)' : 'DIBUKA'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user.waliKelasIds.length > 0 && onOpenHomeroom && (
            <button
              type="button"
              onClick={onOpenHomeroom}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Pantau Kelas Perwalian ({user.waliKelasNames.join(', ')})
            </button>
          )}
          {data.assignments.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenGradeInput(data.assignments[0].classId, data.assignments[0].subjectId)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-semibold text-white hover:bg-[#183663] whitespace-nowrap"
            >
              Mulai Input Nilai
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Key Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Beban Mengajar</span>
            <BookOpen className="h-4 w-4 text-[#0F2547]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data.summary.totalSubjects} Mapel
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.summary.totalClasses} kelas · {data.summary.totalUniqueStudents} siswa aktif
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Nilai Lengkap (Rapor)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {data.summary.totalComplete}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            dari {data.summary.totalTargetEntries} target nilai siswa-mapel
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Belum Lengkap</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {data.summary.totalIncomplete}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Memerlukan input Formatif, Sumatif, atau SAS
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Penyelesaian Penginputan</span>
            {isClosed ? <Lock className="h-4 w-4 text-red-600" /> : <Users className="h-4 w-4 text-[#9A7214]" />}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[#0F2547] tabular-nums">
            {data.summary.overallCompletion}%
          </p>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#0F2547] transition-all"
              style={{ width: `${data.summary.overallCompletion}%` }}
            />
          </div>
        </div>
      </div>

      {/* Visual Chart: Perkembangan Rata-rata Nilai vs KKTP & Kelengkapan */}
      {filteredAssignments.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#0F2547]" />
              <h2 className="text-base font-semibold text-slate-900">
                Grafik Perkembangan Nilai & Kelengkapan Penginputan
              </h2>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0F2547]" />
                Rata-rata &ge; KKTP
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                Di bawah KKTP
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-0.5 bg-[#C59B27]" />
                Batas KKTP
              </span>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {filteredAssignments.slice(0, 12).map((a) => {
              const avg = a.averageScore;
              const barWidth = avg !== null ? Math.min(100, Math.max(0, avg)) : 0;
              const isAbove = avg !== null && avg >= a.kktpBatas;
              return (
                <div key={`chart-${a.id}`} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-800">
                      <span className="font-mono font-semibold text-[#0F2547]">{a.className}</span> · {a.subjectName}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                      {avg !== null ? `Rata ${avg.toFixed(2)}` : 'Belum ada nilai'} ({a.completionPercent}%)
                    </span>
                  </div>
                  <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all ${
                        avg === null ? 'bg-slate-300' : isAbove ? 'bg-[#0F2547]' : 'bg-amber-500'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                    <div
                      title={`KKTP: ${a.kktpBatas}`}
                      className="absolute top-0 bottom-0 w-0.5 bg-[#C59B27]"
                      style={{ left: `${Math.min(100, Math.max(0, a.kktpBatas))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {filteredAssignments.length > 12 && (
            <p className="mt-3 text-[11px] text-slate-500">
              Menampilkan 12 penugasan pertama. Gunakan filter kelas di bawah untuk meninjau kelas tertentu.
            </p>
          )}
        </div>
      )}

      {/* Teaching Assignments Progress Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {user.role === 'ADMIN'
                ? 'Progres Penginputan Seluruh Mata Pelajaran & Kelas'
                : 'Daftar Mata Pelajaran dan Kelas yang Diampu'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Pilih mata pelajaran untuk langsung mengisi nilai formatif, sumatif, SAS, atau mengatur KKTP.
            </p>
          </div>
          {classOptions.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="dash-class-filter" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Filter Kelas:
              </label>
              <select
                id="dash-class-filter"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0F2547] focus:outline-none"
              >
                <option value="ALL">Semua Kelas ({data.assignments.length})</option>
                {classOptions.map(([cid, cname]) => (
                  <option key={cid} value={cid}>
                    Kelas {cname}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {filteredAssignments.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Belum ada penugasan mata pelajaran yang ditetapkan untuk akun ini. Hubungi Administrator untuk pembagian jadwal mengajar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Mata Pelajaran</th>
                  <th className="px-4 py-3">Kelas</th>
                  {user.role === 'ADMIN' && <th className="px-4 py-3">Guru Pengampu</th>}
                  <th className="px-4 py-3 text-right">KKTP</th>
                  <th className="px-4 py-3 text-right">Siswa</th>
                  <th className="px-4 py-3 text-right">Lengkap</th>
                  <th className="px-4 py-3 text-right">Rata-rata</th>
                  <th className="px-4 py-3">Progres</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAssignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{a.subjectName}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0F2547]">{a.className}</td>
                    {user.role === 'ADMIN' && (
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {a.teacherName || <span className="font-semibold text-amber-700">BELUM DITETAPKAN</span>}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {a.kktpBatas}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {a.studentCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      <span className="font-semibold text-emerald-700">{a.completedCount}</span>
                      <span className="text-slate-400"> / {a.studentCount}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-800 tabular-nums">
                      {a.averageScore !== null ? a.averageScore.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              a.completionPercent === 100
                                ? 'bg-emerald-600'
                                : a.completionPercent > 0
                                  ? 'bg-[#C59B27]'
                                  : 'bg-slate-300'
                            }`}
                            style={{ width: `${a.completionPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                          {a.completionPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenGradeInput(a.classId, a.subjectId)}
                          className="rounded-md bg-[#0F2547] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#183663] whitespace-nowrap"
                        >
                          Input Nilai
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenKktp(a.classId, a.subjectId)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          title="Pengaturan KKTP"
                        >
                          <Sliders className="h-3.5 w-3.5" />
                          KKTP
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
    </div>
  );
};
