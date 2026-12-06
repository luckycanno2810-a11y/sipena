import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Printer,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  exportGradebookToExcel,
  exportGradebookToPdf,
  GradeExportCategory,
} from '../lib/exportDocs';
import {
  computeGrade,
  formatScoreDisplay,
  formatWitDateTime,
  isValidScore,
  parseScore,
  SCHOOL_IDENTITY,
} from '../lib/gradeCalc';
import { subscribeRealtime } from '../lib/realtime';
import {
  AcademicPeriod,
  GradeAuditEntry,
  KktpConfig,
  SubjectAssignment,
  TeacherUser,
} from '../types/sipena';
import { ConfirmDialog } from './ConfirmDialog';

interface GradeRowItem {
  student: { id: string; nis: string; name: string; gender: 'L' | 'P'; class_id: string };
  grade: {
    id?: string;
    studentId: string;
    subjectId: string;
    classId: string;
    periodId: string;
    formatif: (number | null)[];
    sumatif: (number | null)[];
    sas: number | null;
    updatedBy?: string | null;
    updatedAt?: string | null;
  };
}

interface GradesApiResponse {
  assignment: {
    subjectId: string;
    subjectName: string;
    classId: string;
    className: string;
    teacherId: string | null;
    teacherName: string | null;
  };
  period: {
    id: string;
    tahunPelajaran: string;
    semester: string;
    statusPenginputan: 'DIBUKA' | 'DITUTUP';
    kktpLocked: boolean;
    kepalaSekolah: string;
  };
  kktp: KktpConfig;
  canEdit: boolean;
  records: GradeRowItem[];
}

interface GradeInputViewProps {
  user: TeacherUser;
  selectedPeriod: AcademicPeriod;
  assignments: SubjectAssignment[];
  initialClassId?: string;
  initialSubjectId?: string;
  mode?: 'input' | 'rekap';
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

// 15 editable columns in spreadsheet order: F1..F8 (0..7), S1..S6 (8..13), SAS (14)
const TOTAL_EDITABLE_COLS = 15;

export const GradeInputView: React.FC<GradeInputViewProps> = ({
  user,
  selectedPeriod,
  assignments,
  initialClassId,
  initialSubjectId,
  mode = 'input',
  onNotify,
}) => {
  const editableAssignments = useMemo(() => {
    if (user.role === 'ADMIN') return assignments;
    const own = assignments.filter((a) => a.teacherId === user.id);
    if (own.length > 0) return own;
    return assignments;
  }, [assignments, user.id, user.role]);

  const [selectedKey, setSelectedKey] = useState<string>(() => {
    if (initialSubjectId && initialClassId) {
      return `${initialSubjectId}|${initialClassId}`;
    }
    if (editableAssignments.length > 0) {
      return `${editableAssignments[0].subjectId}|${editableAssignments[0].classId}`;
    }
    return '';
  });

  useEffect(() => {
    if (initialSubjectId && initialClassId) {
      setSelectedKey(`${initialSubjectId}|${initialClassId}`);
    } else if (!selectedKey && editableAssignments.length > 0) {
      setSelectedKey(`${editableAssignments[0].subjectId}|${editableAssignments[0].classId}`);
    }
  }, [initialSubjectId, initialClassId, editableAssignments, selectedKey]);

  const [data, setData] = useState<GradesApiResponse | null>(null);
  const [rows, setRows] = useState<GradeRowItem[]>([]);
  const [draftStrings, setDraftStrings] = useState<Record<string, string>>({});
  const [invalidCells, setInvalidCells] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sectionTab, setSectionTab] = useState<'ALL' | 'FORMATIF' | 'SUMATIF' | 'SAS'>(
    mode === 'rekap' ? 'SAS' : 'ALL'
  );
  const [roundFinal, setRoundFinal] = useState(false);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [exportCategory, setExportCategory] = useState<GradeExportCategory>('RAPOR');
  const [searchQuery, setSearchQuery] = useState('');

  // Field-level Grade Audit Log drawer state
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditEntries, setAuditEntries] = useState<GradeAuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditStudentFilter, setAuditStudentFilter] = useState<string>('ALL');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<'ALL' | 'FORMATIF' | 'SUMATIF' | 'SAS'>('ALL');
  const [restoreTarget, setRestoreTarget] = useState<GradeAuditEntry | null>(null);
  const [restoring, setRestoring] = useState(false);

  const autoSaveTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const auditOpenRef = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    auditOpenRef.current = auditOpen;
  }, [auditOpen]);

  const [selectedSubjectId, selectedClassId] = selectedKey ? selectedKey.split('|') : ['', ''];

  const loadAuditHistory = useCallback(
    async (overrideStudentId?: string) => {
      if (!selectedSubjectId || !selectedClassId) return;
      setAuditLoading(true);
      try {
        const studentParam =
          overrideStudentId !== undefined ? overrideStudentId : auditStudentFilter;
        const query = new URLSearchParams({
          periodId: selectedPeriod.id,
          classId: selectedClassId,
          subjectId: selectedSubjectId,
          limit: '150',
        });
        if (studentParam && studentParam !== 'ALL') {
          query.set('studentId', studentParam);
        }
        const res = await apiFetch<{ entries: GradeAuditEntry[] }>(`/api/grades/audit?${query.toString()}`);
        setAuditEntries(res.entries);
      } catch (err: any) {
        onNotify('error', err.message || 'Gagal memuat riwayat perubahan nilai.');
      } finally {
        setAuditLoading(false);
      }
    },
    [selectedPeriod.id, selectedClassId, selectedSubjectId, auditStudentFilter, onNotify]
  );

  const openAuditDrawer = (studentId: string = 'ALL') => {
    setAuditStudentFilter(studentId);
    setAuditCategoryFilter('ALL');
    setAuditOpen(true);
    loadAuditHistory(studentId);
  };

  const loadGrades = useCallback(
    async (silent = false) => {
      if (!selectedSubjectId || !selectedClassId) return;
      if (!silent) setLoading(true);
      setError(null);
      setDirty(false);
      setDraftStrings({});
      setInvalidCells({});
      try {
        const res = await apiFetch<GradesApiResponse>(
          `/api/grades?periodId=${encodeURIComponent(selectedPeriod.id)}&classId=${encodeURIComponent(selectedClassId)}&subjectId=${encodeURIComponent(selectedSubjectId)}`
        );
        setData(res);
        setRows(res.records);
        const latest = res.records
          .map((r) => r.grade.updatedAt)
          .filter(Boolean)
          .sort()
          .pop();
        setLastSavedAt(latest || null);
      } catch (err: any) {
        setError(err.message || 'Gagal memuat tabel nilai.');
        setData(null);
        setRows([]);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedPeriod.id, selectedClassId, selectedSubjectId]
  );

  useEffect(() => {
    loadGrades();
    setAuditOpen(false);
    setAuditEntries([]);
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [loadGrades]);

  // Real-time WebSocket sync for grades, KKTP, and period status
  useEffect(() => {
    if (!selectedSubjectId || !selectedClassId) return;
    return subscribeRealtime((event) => {
      if (
        event.type === 'grade:updated' &&
        event.periodId === selectedPeriod.id &&
        event.classId === selectedClassId &&
        event.subjectId === selectedSubjectId
      ) {
        if (event.updatedById !== user.id) {
          if (!dirtyRef.current) {
            loadGrades(true);
            if (auditOpenRef.current) loadAuditHistory();
            onNotify('info', `Nilai diperbarui langsung oleh ${event.updatedByName}.`);
          } else {
            onNotify(
              'info',
              `${event.updatedByName} baru saja memperbarui nilai kelas ini. Simpan atau muat ulang agar data selaras.`
            );
          }
        } else if (auditOpenRef.current) {
          loadAuditHistory();
        }
      } else if (
        event.type === 'kktp:updated' &&
        event.subjectId === selectedSubjectId &&
        event.classIds.includes(selectedClassId)
      ) {
        if (!dirtyRef.current) {
          loadGrades(true);
        }
      } else if (event.type === 'period:updated' && event.periodId === selectedPeriod.id) {
        if (!dirtyRef.current) {
          loadGrades(true);
        }
      }
    });
  }, [selectedPeriod.id, selectedClassId, selectedSubjectId, user.id, loadGrades, loadAuditHistory, onNotify]);

  const handleRestoreEntry = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      const res = await apiFetch<{ message: string; updatedAt: string }>(
        `/api/grades/audit/${restoreTarget.id}/restore`,
        { method: 'POST' }
      );
      setRestoreTarget(null);
      await loadGrades(true);
      await loadAuditHistory();
      setLastSavedAt(res.updatedAt);
      onNotify('success', res.message);
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memulihkan nilai sebelumnya.');
    } finally {
      setRestoring(false);
    }
  };

  const filteredAuditEntries = useMemo(() => {
    return auditEntries.filter((entry) => {
      if (auditCategoryFilter === 'FORMATIF') return entry.fieldKey.startsWith('F');
      if (auditCategoryFilter === 'SUMATIF') return entry.fieldKey.startsWith('S') && entry.fieldKey !== 'SAS';
      if (auditCategoryFilter === 'SAS') return entry.fieldKey === 'SAS';
      return true;
    });
  }, [auditEntries, auditCategoryFilter]);

  const saveAllGrades = useCallback(
    async (currentRows: GradeRowItem[], silent = false) => {
      if (!data || !data.canEdit) return;
      if (Object.keys(invalidCells).length > 0) {
        if (!silent) {
          onNotify('error', 'Terdapat nilai tidak valid di luar rentang 0–100. Perbaiki sel berwarna merah terlebih dahulu.');
        }
        return;
      }
      setSaving(true);
      try {
        const payload = {
          periodId: selectedPeriod.id,
          classId: data.assignment.classId,
          subjectId: data.assignment.subjectId,
          items: currentRows.map((r) => ({
            studentId: r.student.id,
            formatif: r.grade.formatif,
            sumatif: r.grade.sumatif,
            sas: r.grade.sas,
          })),
        };
        const res = await apiFetch<{ savedCount: number; changedCellsCount?: number; updatedAt: string; message: string }>(
          '/api/grades/bulk',
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          }
        );
        setDirty(false);
        setLastSavedAt(res.updatedAt);
        if (auditOpenRef.current) {
          loadAuditHistory();
        }
        if (!silent) {
          onNotify('success', res.message);
        }
      } catch (err: any) {
        onNotify('error', err.message || 'Gagal menyimpan perubahan nilai.');
      } finally {
        setSaving(false);
      }
    },
    [data, invalidCells, onNotify, selectedPeriod.id, loadAuditHistory]
  );

  const scheduleAutoSave = useCallback(
    (nextRows: GradeRowItem[], hasErrors: boolean) => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      if (!autoSaveEnabled || hasErrors || !data?.canEdit) return;
      autoSaveTimerRef.current = window.setTimeout(() => {
        saveAllGrades(nextRows, true);
      }, 1500);
    },
    [autoSaveEnabled, data?.canEdit, saveAllGrades]
  );

  const getCellValue = (row: GradeRowItem, colIdx: number): number | null => {
    if (colIdx < 8) return row.grade.formatif[colIdx];
    if (colIdx < 14) return row.grade.sumatif[colIdx - 8];
    return row.grade.sas;
  };

  const applyCellChange = (studentId: string, colIdx: number, rawInput: string) => {
    const cellKey = `${studentId}|${colIdx}`;
    const trimmed = rawInput.trim();
    setDraftStrings((prev) => ({ ...prev, [cellKey]: rawInput }));

    const nextInvalid = { ...invalidCells };
    let parsed: number | null = null;

    if (trimmed === '') {
      delete nextInvalid[cellKey];
      parsed = null;
    } else {
      const num = parseScore(trimmed);
      if (num === null || !isValidScore(num)) {
        nextInvalid[cellKey] = true;
        setInvalidCells(nextInvalid);
        return;
      }
      delete nextInvalid[cellKey];
      parsed = num;
    }

    setInvalidCells(nextInvalid);
    setDirty(true);

    setRows((prevRows) => {
      const updated = prevRows.map((r) => {
        if (r.student.id !== studentId) return r;
        const nextFormatif = [...r.grade.formatif];
        const nextSumatif = [...r.grade.sumatif];
        let nextSas = r.grade.sas;
        if (colIdx < 8) nextFormatif[colIdx] = parsed;
        else if (colIdx < 14) nextSumatif[colIdx - 8] = parsed;
        else nextSas = parsed;
        return {
          ...r,
          grade: {
            ...r.grade,
            formatif: nextFormatif,
            sumatif: nextSumatif,
            sas: nextSas,
          },
        };
      });
      scheduleAutoSave(updated, Object.keys(nextInvalid).length > 0);
      return updated;
    });
  };

  // Excel multi-cell paste support
  const handleCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startRowIdx: number,
    startColIdx: number
  ) => {
    if (!data?.canEdit) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text || (!text.includes('\t') && !text.includes('\n'))) return;

    e.preventDefault();
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((l, idx, arr) => !(idx === arr.length - 1 && l === ''));

    let invalidCount = 0;
    let pastedCount = 0;

    setRows((prevRows) => {
      const clone = prevRows.map((r) => ({
        ...r,
        grade: {
          ...r.grade,
          formatif: [...r.grade.formatif],
          sumatif: [...r.grade.sumatif],
        },
      }));

      const nextDrafts = { ...draftStrings };

      lines.forEach((line, rOffset) => {
        const targetRow = visibleRows[startRowIdx + rOffset];
        if (!targetRow) return;
        const actualIdx = clone.findIndex((x) => x.student.id === targetRow.student.id);
        if (actualIdx === -1) return;

        const cells = line.split('\t');
        cells.forEach((rawCell, cOffset) => {
          const targetCol = startColIdx + cOffset;
          if (targetCol >= TOTAL_EDITABLE_COLS) return;
          const trimmed = rawCell.trim();
          const cellKey = `${targetRow.student.id}|${targetCol}`;

          if (trimmed === '' || trimmed === '-') {
            delete nextDrafts[cellKey];
            if (targetCol < 8) clone[actualIdx].grade.formatif[targetCol] = null;
            else if (targetCol < 14) clone[actualIdx].grade.sumatif[targetCol - 8] = null;
            else clone[actualIdx].grade.sas = null;
            return;
          }

          const val = parseScore(trimmed);
          if (val !== null && isValidScore(val)) {
            delete nextDrafts[cellKey];
            if (targetCol < 8) clone[actualIdx].grade.formatif[targetCol] = val;
            else if (targetCol < 14) clone[actualIdx].grade.sumatif[targetCol - 8] = val;
            else clone[actualIdx].grade.sas = val;
            pastedCount++;
          } else {
            invalidCount++;
          }
        });
      });

      setDraftStrings(nextDrafts);
      setDirty(true);
      scheduleAutoSave(clone, Object.keys(invalidCells).length > 0);
      return clone;
    });

    if (invalidCount > 0) {
      onNotify(
        'info',
        `${pastedCount} nilai ditempel dari clipboard. ${invalidCount} sel diabaikan karena di luar rentang 0–100.`
      );
    } else if (pastedCount > 0) {
      onNotify('success', `${pastedCount} nilai berhasil ditempel dari Excel.`);
    }
  };

  // Keyboard arrow & Enter spreadsheet navigation
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    let nextR = rowIdx;
    let nextC = colIdx;
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      nextR = Math.min(visibleRows.length - 1, rowIdx + 1);
    } else if (e.key === 'ArrowUp') {
      nextR = Math.max(0, rowIdx - 1);
    } else {
      return;
    }
    e.preventDefault();
    const target = document.querySelector<HTMLInputElement>(
      `input[data-grid-cell="${nextR}-${nextC}"]`
    );
    if (target) {
      target.focus();
      target.select();
    }
  };

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.student.name.toLowerCase().includes(q) || r.student.nis.toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const stats = useMemo(() => {
    if (!data) return { complete: 0, tuntas: 0, belumTuntas: 0, belumLengkap: 0, avg: null as number | null };
    let complete = 0;
    let tuntas = 0;
    let belumTuntas = 0;
    let belumLengkap = 0;
    let sum = 0;
    for (const r of rows) {
      const c = computeGrade(r.grade, data.kktp);
      if (c.isComplete && c.nilaiAkhir !== null) {
        complete++;
        sum += c.nilaiAkhir;
        if (c.ketuntasan === 'TUNTAS') tuntas++;
        else belumTuntas++;
      } else {
        belumLengkap++;
      }
    }
    return {
      complete,
      tuntas,
      belumTuntas,
      belumLengkap,
      avg: complete > 0 ? Number((sum / complete).toFixed(2)) : null,
    };
  }, [rows, data]);

  const handleExport = (format: 'excel' | 'pdf') => {
    if (!data) return;
    const meta = {
      tahunPelajaran: data.period.tahunPelajaran,
      semester: data.period.semester,
      className: data.assignment.className,
      subjectName: data.assignment.subjectName,
      teacherName: data.assignment.teacherName || 'Belum Ditetapkan',
      kepalaSekolah: data.period.kepalaSekolah,
      roundFinal,
    };
    if (format === 'excel') {
      exportGradebookToExcel(exportCategory, meta, rows, data.kktp);
      onNotify('success', `Berkas Excel (${exportCategory}) berhasil diunduh.`);
    } else {
      exportGradebookToPdf(exportCategory, meta, rows, data.kktp);
      onNotify('success', `Berkas PDF (${exportCategory}) berhasil diunduh.`);
    }
  };

  if (editableAssignments.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-base font-semibold text-slate-900">Belum Ada Mata Pelajaran yang Ditugaskan</p>
        <p className="mt-1 text-sm text-slate-500">
          Hubungi Administrator SMAS Kristen Amahai untuk menetapkan pembagian mata pelajaran dan kelas Anda.
        </p>
      </div>
    );
  }

  const showFormatif = sectionTab === 'ALL' || sectionTab === 'FORMATIF';
  const showSumatif = sectionTab === 'ALL' || sectionTab === 'SUMATIF';
  const showSasFinal = sectionTab === 'ALL' || sectionTab === 'SAS';

  return (
    <div className="space-y-5 print-container">
      {/* Official Print-Only Header */}
      {data && (
        <div className="hidden print-only mb-4 border-b-2 border-slate-900 pb-3">
          <h1 className="text-lg font-bold">{SCHOOL_IDENTITY.name}</h1>
          <p className="text-[11px] text-slate-600">
            NPSN: {SCHOOL_IDENTITY.npsn} · {SCHOOL_IDENTITY.address}, {SCHOOL_IDENTITY.location}
          </p>
          <p className="mt-1 text-sm font-semibold">
            DAFTAR NILAI MATA PELAJARAN {data.assignment.subjectName} — KELAS {data.assignment.className}
          </p>
          <p className="mt-1 text-xs">
            Tahun Pelajaran: {data.period.tahunPelajaran} · Semester: {data.period.semester} · Guru Pengampu:{' '}
            {data.assignment.teacherName || 'Belum Ditetapkan'} · KKTP: {data.kktp.batasTuntas}
          </p>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="select-assignment" className="mb-1 block text-xs font-medium text-slate-500">
                Mata Pelajaran & Kelas
              </label>
              <select
                id="select-assignment"
                value={selectedKey}
                onChange={(e) => setSelectedKey(e.target.value)}
                className="min-w-[260px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#0F2547] focus:outline-none"
              >
                {editableAssignments.map((a) => (
                  <option key={a.id} value={`${a.subjectId}|${a.classId}`}>
                    {a.className} — {a.subjectName}
                    {user.role === 'ADMIN' ? ` (${a.teacherName || 'Belum Ditetapkan'})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="search-student-grade" className="mb-1 block text-xs font-medium text-slate-500">
                Cari Siswa
              </label>
              <input
                id="search-student-grade"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik nama siswa..."
                className="w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0F2547] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 select-none">
                <input
                  type="checkbox"
                  checked={roundFinal}
                  onChange={(e) => setRoundFinal(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F2547] focus:ring-[#0F2547]"
                />
                Pembulatan Rapor
              </label>
              {data?.canEdit && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 select-none">
                  <input
                    type="checkbox"
                    checked={autoSaveEnabled}
                    onChange={(e) => setAutoSaveEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0F2547] focus:ring-[#0F2547]"
                  />
                  Simpan Otomatis
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <button
                type="button"
                onClick={() => openAuditDrawer('ALL')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <History className="h-4 w-4 text-[#0F2547]" />
                Riwayat Nilai
              </button>
            )}
            {data?.canEdit && (
              <button
                type="button"
                onClick={() => setConfirmSaveOpen(true)}
                disabled={saving || Object.keys(invalidCells).length > 0}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-semibold text-white hover:bg-[#183663] disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            )}
          </div>
        </div>

        {/* Sub-toolbar: Section Filter + Export Controls */}
        <div className="mt-4 flex flex-col justify-between gap-3 border-t border-slate-200 pt-4 md:flex-row md:items-center">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['ALL', 'Semua Kolom'],
                ['FORMATIF', 'Formatif (1–8)'],
                ['SUMATIF', 'Sumatif (1–6)'],
                ['SAS', 'SAS & Nilai Rapor'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSectionTab(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  sectionTab === key
                    ? 'bg-white text-[#0F2547] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Kategori dokumen ekspor"
              value={exportCategory}
              onChange={(e) => setExportCategory(e.target.value as GradeExportCategory)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="RAPOR">Nilai Rapor</option>
              <option value="FORMATIF">Nilai Formatif</option>
              <option value="SUMATIF">Nilai Sumatif</option>
              <option value="SAS">Nilai SAS</option>
            </select>
            <button
              type="button"
              onClick={() => handleExport('excel')}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5 text-red-700" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-slate-600" />
              Cetak
            </button>
          </div>
        </div>
      </div>

      {/* Status & Guidance Strip */}
      {data && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              KKTP: <strong className="font-mono text-slate-900">{data.kktp.batasTuntas}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Tuntas: <strong className="font-mono text-emerald-700">{stats.tuntas}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Belum Tuntas: <strong className="font-mono text-red-700">{stats.belumTuntas}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Belum Lengkap: <strong className="font-mono text-amber-700">{stats.belumLengkap}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Rata-rata Kelas:{' '}
              <strong className="font-mono text-[#0F2547]">
                {stats.avg !== null ? formatScoreDisplay(stats.avg, roundFinal) : '—'}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            {!data.canEdit ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <Lock className="h-3.5 w-3.5" />
                {data.period.statusPenginputan === 'DITUTUP'
                  ? 'Periode Penginputan Ditutup (Hanya Baca)'
                  : 'Mode Pantau (Hanya Baca)'}
              </span>
            ) : saving ? (
              <span className="font-medium text-[#0F2547]">Menyimpan otomatis...</span>
            ) : dirty ? (
              <span className="font-medium text-amber-700">Ada perubahan belum tersimpan</span>
            ) : lastSavedAt ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Tersimpan {formatWitDateTime(lastSavedAt)}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <ClipboardPaste className="h-3.5 w-3.5" />
                Mendukung Tab, Enter & Tempel dari Excel
              </span>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Spreadsheet Grade Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Memuat daftar nilai siswa...</div>
        ) : !data ? null : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#0F2547] text-white">
                  <th className="sticky left-0 z-20 w-10 border-r border-white/15 bg-[#0F2547] px-2.5 py-2.5 text-center font-semibold">
                    No
                  </th>
                  <th className="sticky left-10 z-20 min-w-[200px] border-r border-white/15 bg-[#0F2547] px-3 py-2.5 font-semibold">
                    Nama Siswa
                  </th>
                  {showFormatif && (
                    <>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <th key={`f${n}`} className="w-14 border-r border-white/15 px-1.5 py-2.5 text-center font-mono font-medium">
                          F{n}
                        </th>
                      ))}
                      <th className="w-16 border-r border-white/20 bg-[#183663] px-2 py-2.5 text-center font-semibold">
                        Rata F
                      </th>
                    </>
                  )}
                  {showSumatif && (
                    <>
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <th key={`s${n}`} className="w-14 border-r border-white/15 px-1.5 py-2.5 text-center font-mono font-medium">
                          S{n}
                        </th>
                      ))}
                      <th className="w-16 border-r border-white/20 bg-[#183663] px-2 py-2.5 text-center font-semibold">
                        Rata S
                      </th>
                    </>
                  )}
                  {showSasFinal && (
                    <>
                      <th className="w-16 border-r border-white/15 px-1.5 py-2.5 text-center font-mono font-semibold text-[#E7C873]">
                        SAS
                      </th>
                      <th className="w-20 border-r border-white/15 bg-[#183663] px-2 py-2.5 text-center font-semibold">
                        Nilai Akhir
                      </th>
                      <th className="min-w-[100px] border-r border-white/15 px-2.5 py-2.5 text-center font-semibold">
                        Predikat
                      </th>
                      <th className="min-w-[130px] px-2.5 py-2.5 text-center font-semibold">
                        Status Ketuntasan
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleRows.map((row, rIdx) => {
                  const computed = computeGrade(row.grade, data.kktp);
                  return (
                    <tr key={row.student.id} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2.5 py-1.5 text-center font-mono text-slate-500 tabular-nums">
                        {rIdx + 1}
                      </td>
                      <td className="sticky left-10 z-10 border-r border-slate-200 bg-white px-3 py-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">{row.student.name}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {row.student.nis} · {row.student.gender}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openAuditDrawer(row.student.id)}
                            title={`Lihat riwayat perubahan nilai ${row.student.name}`}
                            aria-label={`Lihat riwayat perubahan nilai ${row.student.name}`}
                            className="no-print shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0F2547]"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      {showFormatif && (
                        <>
                          {[0, 1, 2, 3, 4, 5, 6, 7].map((colIdx) => {
                            const cellKey = `${row.student.id}|${colIdx}`;
                            const val = getCellValue(row, colIdx);
                            const displayVal =
                              draftStrings[cellKey] !== undefined
                                ? draftStrings[cellKey]
                                : val === null
                                  ? ''
                                  : String(val);
                            const isBad = Boolean(invalidCells[cellKey]);
                            return (
                              <td key={colIdx} className="border-r border-slate-200 p-0">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  data-grid-cell={`${rIdx}-${colIdx}`}
                                  disabled={!data.canEdit}
                                  value={displayVal}
                                  onChange={(e) => applyCellChange(row.student.id, colIdx, e.target.value)}
                                  onPaste={(e) => handleCellPaste(e, rIdx, colIdx)}
                                  onKeyDown={(e) => handleCellKeyDown(e, rIdx, colIdx)}
                                  placeholder="—"
                                  className={`h-9 w-full px-1 text-center font-mono text-xs tabular-nums focus:bg-[#FBF5E2] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#0F2547] disabled:bg-slate-50 disabled:text-slate-600 ${
                                    isBad ? 'bg-red-50 text-red-700 ring-2 ring-inset ring-red-500' : 'bg-transparent text-slate-900'
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono font-semibold text-slate-800 tabular-nums">
                            {formatScoreDisplay(computed.rataFormatif)}
                          </td>
                        </>
                      )}

                      {showSumatif && (
                        <>
                          {[8, 9, 10, 11, 12, 13].map((colIdx) => {
                            const cellKey = `${row.student.id}|${colIdx}`;
                            const val = getCellValue(row, colIdx);
                            const displayVal =
                              draftStrings[cellKey] !== undefined
                                ? draftStrings[cellKey]
                                : val === null
                                  ? ''
                                  : String(val);
                            const isBad = Boolean(invalidCells[cellKey]);
                            return (
                              <td key={colIdx} className="border-r border-slate-200 p-0">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  data-grid-cell={`${rIdx}-${colIdx}`}
                                  disabled={!data.canEdit}
                                  value={displayVal}
                                  onChange={(e) => applyCellChange(row.student.id, colIdx, e.target.value)}
                                  onPaste={(e) => handleCellPaste(e, rIdx, colIdx)}
                                  onKeyDown={(e) => handleCellKeyDown(e, rIdx, colIdx)}
                                  placeholder="—"
                                  className={`h-9 w-full px-1 text-center font-mono text-xs tabular-nums focus:bg-[#FBF5E2] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#0F2547] disabled:bg-slate-50 disabled:text-slate-600 ${
                                    isBad ? 'bg-red-50 text-red-700 ring-2 ring-inset ring-red-500' : 'bg-transparent text-slate-900'
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono font-semibold text-slate-800 tabular-nums">
                            {formatScoreDisplay(computed.rataSumatif)}
                          </td>
                        </>
                      )}

                      {showSasFinal && (
                        <>
                          {(() => {
                            const colIdx = 14;
                            const cellKey = `${row.student.id}|${colIdx}`;
                            const val = row.grade.sas;
                            const displayVal =
                              draftStrings[cellKey] !== undefined
                                ? draftStrings[cellKey]
                                : val === null
                                  ? ''
                                  : String(val);
                            const isBad = Boolean(invalidCells[cellKey]);
                            return (
                              <td className="border-r border-slate-200 p-0">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  data-grid-cell={`${rIdx}-${colIdx}`}
                                  disabled={!data.canEdit}
                                  value={displayVal}
                                  onChange={(e) => applyCellChange(row.student.id, colIdx, e.target.value)}
                                  onPaste={(e) => handleCellPaste(e, rIdx, colIdx)}
                                  onKeyDown={(e) => handleCellKeyDown(e, rIdx, colIdx)}
                                  placeholder="—"
                                  className={`h-9 w-full px-1 text-center font-mono text-xs font-semibold tabular-nums focus:bg-[#FBF5E2] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#0F2547] disabled:bg-slate-50 disabled:text-slate-600 ${
                                    isBad ? 'bg-red-50 text-red-700 ring-2 ring-inset ring-red-500' : 'bg-amber-50/30 text-slate-900'
                                  }`}
                                />
                              </td>
                            );
                          })()}

                          <td className="border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono text-sm font-bold text-[#0F2547] tabular-nums">
                            {formatScoreDisplay(computed.nilaiAkhir, roundFinal)}
                          </td>

                          <td className="border-r border-slate-200 px-2.5 py-1.5 text-center font-medium text-slate-800">
                            {computed.predikat}
                          </td>

                          <td className="px-2.5 py-1.5 text-center">
                            {computed.ketuntasan === 'TUNTAS' ? (
                              <span className="font-semibold text-emerald-700">TUNTAS</span>
                            ) : computed.ketuntasan === 'BELUM TUNTAS' ? (
                              <span className="font-semibold text-red-700">BELUM TUNTAS</span>
                            ) : (
                              <div>
                                <span className="font-semibold text-amber-700">BELUM LENGKAP</span>
                                <div className="text-[10px] text-slate-500">
                                  Kurang: {computed.missingCategories.join(', ')}
                                </div>
                              </div>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Formula Legend & Print Signature */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Rumus Otomatis: Nilai Akhir = (Rata Formatif × 40%) + (Rata Sumatif × 40%) + (SAS × 20%). Nilai kosong tidak dihitung sebagai 0.
        </span>
        {data && (
          <span className="inline-flex items-center gap-1">
            <Download className="h-3.5 w-3.5" />
            Gunakan tombol Excel / PDF di atas untuk mengunduh daftar nilai resmi.
          </span>
        )}
      </div>

      {data && (
        <div className="hidden print-only mt-10 grid grid-cols-2 text-xs">
          <div />
          <div className="text-center">
            <p>Haruru, ............................................</p>
            <p className="mt-1">Guru Mata Pelajaran,</p>
            <p className="mt-14 font-bold underline">{data.assignment.teacherName || 'Belum Ditetapkan'}</p>
          </div>
        </div>
      )}

      {/* Slide-Over Grade Change Audit Log Drawer */}
      {auditOpen && data && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grade-audit-drawer-title"
        >
          <div className="flex-1" onClick={() => setAuditOpen(false)} />
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#0F2547] px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-[#E7C873]">
                  LOG AUDIT PERUBAHAN NILAI
                </p>
                <h3 id="grade-audit-drawer-title" className="mt-0.5 text-base font-bold truncate">
                  {data.assignment.subjectName} — {data.assignment.className}
                </h3>
                <p className="mt-0.5 text-xs text-slate-300">
                  {data.period.tahunPelajaran} · Semester {data.period.semester} · Zona Waktu WIT
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                aria-label="Tutup panel riwayat nilai"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Filter Bar */}
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="audit-student-filter" className="mb-1 block text-[11px] font-medium text-slate-500">
                    Filter Siswa
                  </label>
                  <select
                    id="audit-student-filter"
                    value={auditStudentFilter}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAuditStudentFilter(nextId);
                      loadAuditHistory(nextId);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0F2547] focus:outline-none"
                  >
                    <option value="ALL">Semua Siswa ({rows.length})</option>
                    {rows.map((r) => (
                      <option key={r.student.id} value={r.student.id}>
                        {r.student.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="audit-cat-filter" className="mb-1 block text-[11px] font-medium text-slate-500">
                    Filter Komponen Nilai
                  </label>
                  <select
                    id="audit-cat-filter"
                    value={auditCategoryFilter}
                    onChange={(e) =>
                      setAuditCategoryFilter(e.target.value as 'ALL' | 'FORMATIF' | 'SUMATIF' | 'SAS')
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0F2547] focus:outline-none"
                  >
                    <option value="ALL">Semua Komponen (F1–F8, S1–S6, SAS)</option>
                    <option value="FORMATIF">Formatif (F1–F8)</option>
                    <option value="SUMATIF">Sumatif (S1–S6)</option>
                    <option value="SAS">SAS</option>
                  </select>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                {data.canEdit
                  ? 'Gunakan tombol "Pulihkan" untuk mengembalikan sel nilai ke angka sebelumnya jika terjadi salah ketik.'
                  : 'Mode hanya baca — Anda dapat meninjau riwayat lengkap setiap perubahan nilai.'}
              </p>
            </div>

            {/* Audit Entries List */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {auditLoading ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Memuat riwayat perubahan nilai...
                </div>
              ) : filteredAuditEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center">
                  <History className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    Belum Ada Riwayat Perubahan Nilai
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Setiap perubahan nilai yang disimpan pada tabel ini akan tercatat otomatis di sini lengkap dengan nilai sebelumnya.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredAuditEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-slate-300"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#0F2547]">
                              {entry.fieldKey}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {entry.studentName}
                            </span>
                            {entry.actionType === 'RESTORE' && (
                              <span className="text-[10px] font-bold tracking-wide text-[#9A7214]">
                                PEMULIHAN
                              </span>
                            )}
                          </div>

                          <div className="mt-1.5 flex items-center gap-2 font-mono text-xs tabular-nums">
                            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                              {entry.oldValue === null ? 'Kosong' : entry.oldValue}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span className="rounded border border-[#0F2547]/20 bg-[#0F2547]/5 px-2 py-0.5 font-semibold text-[#0F2547]">
                              {entry.newValue === null ? 'Kosong' : entry.newValue}
                            </span>
                          </div>

                          <p className="mt-1.5 text-[11px] text-slate-500">
                            Oleh <span className="font-medium text-slate-700">{entry.changedByName}</span> ·{' '}
                            {formatWitDateTime(entry.createdAt)}
                          </p>
                        </div>

                        {data.canEdit && (
                          <button
                            type="button"
                            onClick={() => setRestoreTarget(entry)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] hover:bg-slate-50 whitespace-nowrap"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Pulihkan
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSaveOpen}
        title="Konfirmasi Penyimpanan Nilai"
        description={
          data
            ? `Simpan seluruh perubahan nilai ${data.assignment.subjectName} untuk kelas ${data.assignment.className} (${rows.length} siswa) pada Tahun Pelajaran ${data.period.tahunPelajaran} Semester ${data.period.semester}?`
            : 'Simpan perubahan nilai?'
        }
        confirmLabel="Ya, Simpan Nilai"
        busy={saving}
        onCancel={() => setConfirmSaveOpen(false)}
        onConfirm={async () => {
          setConfirmSaveOpen(false);
          await saveAllGrades(rows, false);
        }}
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title="Pulihkan Nilai Sebelumnya"
        description={
          restoreTarget
            ? `Kembalikan nilai ${restoreTarget.fieldKey} milik ${restoreTarget.studentName} ke nilai sebelumnya (${restoreTarget.oldValue === null ? 'Kosong' : restoreTarget.oldValue})? Tindakan pemulihan ini juga akan dicatat dalam log audit.`
            : ''
        }
        confirmLabel="Ya, Pulihkan Nilai"
        busy={restoring}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={handleRestoreEntry}
      />
    </div>
  );
};
